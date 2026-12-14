-- =====================================================================
-- Live labor % tracker + MOD alert when projected labor/sales > target
-- =====================================================================

alter table public.locations
  add column labor_target_pct numeric(5, 2) not null default 37,
  add column labor_alert_grace_min int not null default 60;   -- no alerts in the first hour after opening

create table public.labor_alerts (
  id               uuid primary key default gen_random_uuid(),
  location_id      uuid not null references public.locations (id),
  business_date    date not null,
  created_at       timestamptz not null default now(),
  target_pct       numeric(5, 2) not null,
  current_pct      numeric(7, 2),
  projected_pct    numeric(7, 2),
  sales            numeric(10, 2) not null,
  labor_cost       numeric(10, 2) not null,
  clocked_in       int not null,
  acknowledged_at  timestamptz,
  acknowledged_by  uuid references public.profiles (id)
);
create index labor_alerts_day_idx on public.labor_alerts (location_id, business_date, created_at desc);
select app.protect_table('public.labor_alerts');
create policy labor_alerts_read on public.labor_alerts for select to authenticated using (app.has_location_access(location_id));

-- Labor numbers for a location right now (dollar amounts included; callers decide what to show).
create function app.labor_snapshot(p_location uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare
  l public.locations;
  d public.location_days;
  v_date date := app.today(p_location);
  v_now timestamptz := now();
  v_sales numeric;
  v_labor numeric;
  v_rate_now numeric;   -- $/hour of everyone clocked in right now
  v_people int;
  v_hours numeric;
  v_elapsed numeric;    -- minutes open so far
  v_total numeric;      -- minutes open today
  v_proj_sales numeric;
  v_proj_labor numeric;
begin
  select * into l from public.locations where id = p_location;
  select * into d from public.location_days where location_id = p_location and business_date = v_date;

  select coalesce(sum(total), 0) into v_sales from public.car_tickets
  where location_id = p_location and business_date = v_date and status = 'closed';

  select coalesce(sum(extract(epoch from (coalesce(te.clock_out_at, v_now) - te.clock_in_at)) / 3600
                      * coalesce(app.hourly_rate_on(te.employee_id, v_date), 0)), 0),
         coalesce(sum(extract(epoch from (coalesce(te.clock_out_at, v_now) - te.clock_in_at)) / 3600), 0),
         coalesce(sum(coalesce(app.hourly_rate_on(te.employee_id, v_date), 0)) filter (where te.clock_out_at is null), 0),
         count(*) filter (where te.clock_out_at is null)
    into v_labor, v_hours, v_rate_now, v_people
  from public.time_entries te
  where te.location_id = p_location and te.business_date = v_date and te.voided_at is null;

  if d.id is not null then
    v_total := extract(epoch from (d.closes_at - d.opens_at)) / 60;
    v_elapsed := greatest(0, least(v_total, extract(epoch from (v_now - d.opens_at)) / 60));
    -- sales: keep today's pace for the rest of the day
    v_proj_sales := case when v_elapsed >= 30 then v_sales * v_total / v_elapsed end;
    -- labor: everyone clocked in now stays until closing time
    v_proj_labor := v_labor + v_rate_now * greatest(0, extract(epoch from (d.closes_at - v_now)) / 3600);
  end if;

  return jsonb_build_object(
    'business_date', v_date,
    'is_closed', coalesce(d.is_closed, false),
    'target_pct', l.labor_target_pct,
    'grace_min', l.labor_alert_grace_min,
    'minutes_open', round(coalesce(v_elapsed, 0)),
    'sales', round(v_sales, 2),
    'labor_cost', round(v_labor, 2),
    'labor_hours', round(v_hours, 2),
    'clocked_in', v_people,
    'current_pct', case when v_sales > 0 then round(v_labor / v_sales * 100, 1) end,
    'projected_sales', round(v_proj_sales, 2),
    'projected_labor', round(v_proj_labor, 2),
    'projected_pct', case when v_proj_sales > 0 then round(v_proj_labor / v_proj_sales * 100, 1) end
  );
end $$;

-- Called by the app every couple of minutes. Returns the labor status (MOD: percentages only)
-- and creates an alert when the projection is over target. An alert the MOD acknowledged
-- comes back after 30 minutes if labor is still over.
create function public.labor_check(p_location uuid) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  s jsonb;
  v_over boolean;
  a public.labor_alerts;
  v_owner boolean := app.is_owner(p_location);
begin
  perform app.require_staff(p_location);
  s := app.labor_snapshot(p_location);

  v_over := not (s ->> 'is_closed')::boolean
    and (s ->> 'minutes_open')::numeric >= (s ->> 'grace_min')::numeric
    and (s ->> 'clocked_in')::int > 0
    and (
      ((s ->> 'projected_pct') is not null and (s ->> 'projected_pct')::numeric > (s ->> 'target_pct')::numeric)
      or ((s ->> 'sales')::numeric = 0 and (s ->> 'labor_cost')::numeric > 0)
    );

  select * into a from public.labor_alerts
  where location_id = p_location and business_date = (s ->> 'business_date')::date
  order by created_at desc limit 1;

  if v_over and (a.id is null or (a.acknowledged_at is not null and a.acknowledged_at < now() - interval '30 minutes')) then
    insert into public.labor_alerts (location_id, business_date, target_pct, current_pct, projected_pct, sales, labor_cost, clocked_in)
    values (p_location, (s ->> 'business_date')::date, (s ->> 'target_pct')::numeric, (s ->> 'current_pct')::numeric,
            (s ->> 'projected_pct')::numeric, (s ->> 'sales')::numeric, (s ->> 'labor_cost')::numeric, (s ->> 'clocked_in')::int)
    returning * into a;
  end if;

  if not v_owner then
    s := s - 'labor_cost' - 'projected_labor' - 'labor_hours';   -- MOD never sees wage dollars
  end if;
  return s || jsonb_build_object(
    'over', v_over,
    'alert', case when a.id is not null and a.acknowledged_at is null then
               jsonb_build_object('id', a.id, 'created_at', a.created_at, 'projected_pct', a.projected_pct) end
  );
end $$;

create function public.acknowledge_labor_alert(p_alert uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare a public.labor_alerts;
begin
  select * into a from public.labor_alerts where id = p_alert;
  if a.id is null then raise exception 'Alert not found'; end if;
  perform app.require_staff(a.location_id);
  update public.labor_alerts set acknowledged_at = now(), acknowledged_by = auth.uid()
  where id = p_alert and acknowledged_at is null;
end $$;

create function public.update_labor_settings(p_location uuid, p_target_pct numeric, p_grace_min int) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_owner(p_location);
  if p_target_pct <= 0 or p_target_pct > 100 then raise exception 'Target must be between 1 and 100'; end if;
  update public.locations set labor_target_pct = p_target_pct, labor_alert_grace_min = coalesce(p_grace_min, 60)
  where id = p_location;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.photos_to_purge(int, int) from authenticated;
revoke execute on function public.mark_photos_purged(uuid[], uuid[]) from authenticated;
revoke execute on function public.ensure_today_all() from authenticated;
revoke execute on function public.seed_setup(uuid, uuid, boolean) from authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;
