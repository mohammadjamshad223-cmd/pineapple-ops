-- =============================================================
-- PHASE 3 UPDATE: inventory, labor reports, API keys for Grok, loyalty card step
-- For a database that already ran Phase 2 (phase2-update.sql or a newer setup).
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Run it ONCE.
-- (A brand-new project should run setup-all-in-one.sql instead; it already includes this.)
-- =============================================================

-- =====================================================================
-- Phase 3: inventory counts, labor reports, read API for Grok (API keys)
-- =====================================================================
-- Inventory: MOD counts every item at opening and at closing. No delivery
-- tracking: a count that goes UP since the last count is shown as a restock.
-- Usage = opening - closing. Product that disappears overnight, unusually high
-- use and missing counts become flags.
--
-- API: owner creates revocable keys. Only a SHA-256 hash of each key is stored.
-- Every API call goes through a service-only function that re-checks the key,
-- its location and its permissions. Wages are left out unless the key allows them.
-- The only writes a key can make: mark a flag reviewed, add a flag comment.

-- ---------- new flag kinds ----------
alter type public.flag_kind add value if not exists 'inventory_count_missing';
alter type public.flag_kind add value if not exists 'inventory_unusual';

-- ---------- inventory ----------
create table public.inventory_items (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  name        text not null,
  category    text not null default 'Supplies',
  unit        text not null default 'units',
  low_level   numeric(10, 2) check (low_level is null or low_level >= 0),
  sort        int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id)
);
create unique index inventory_items_name_uq on public.inventory_items (location_id, lower(name)) where active;

create table public.inventory_counts (
  id            uuid primary key default gen_random_uuid(),
  location_id   uuid not null references public.locations (id),
  business_date date not null,
  kind          text not null check (kind in ('opening', 'closing')),
  item_id       uuid not null references public.inventory_items (id),
  quantity      numeric(10, 2) not null check (quantity >= 0 and quantity <= 100000),
  counted_at    timestamptz not null default now(),
  counted_by    uuid references public.profiles (id),
  unique (location_id, business_date, kind, item_id)
);
create index inventory_counts_item_idx on public.inventory_counts (item_id, business_date);

select app.protect_table('public.inventory_items');
select app.protect_table('public.inventory_counts');
create policy inventory_items_read on public.inventory_items for select to authenticated
  using (app.has_location_access(location_id));
create policy inventory_counts_read on public.inventory_counts for select to authenticated
  using (app.has_location_access(location_id));

-- Starting list (the owner can rename, add, hide and reorder in the app)
create function app.default_inventory(p_location uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.inventory_items (location_id, name, category, unit, sort)
  select p_location, x.name, x.category, x.unit, x.sort
  from (values
    ('Wash and Wax', 'Wash chemicals', 'gallons', 10),
    ('Blue Brite', 'Wash chemicals', 'gallons', 20),
    ('Engine Degreaser', 'Wash chemicals', 'gallons', 30),
    ('Miracle Mist SiO2', 'Wash chemicals', 'gallons', 40),
    ('Leather Pro Conditioner', 'Wash chemicals', 'gallons', 50),
    ('APC-59', 'Wash chemicals', 'gallons', 60),
    ('Liquid Gloss', 'Wash chemicals', 'gallons', 70),
    ('Iron Remover', 'Detail products', 'bottles', 110),
    ('Prime Cut', 'Detail products', 'bottles', 120),
    ('Ceramic Coating', 'Detail products', 'bottles', 130),
    ('Plastic Covers', 'Supplies', 'packs', 210),
    ('Paper Mats', 'Supplies', 'packs', 220)
  ) as x (name, category, unit, sort)
  where not exists (select 1 from public.inventory_items i where i.location_id = p_location)
$$;

create function app.locations_default_inventory() returns trigger
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.default_inventory(new.id);
  return new;
end $$;
create trigger zz_default_inventory after insert on public.locations
for each row execute function app.locations_default_inventory();

select app.default_inventory(id) from public.locations;

-- Owner: add or change an item
create function public.save_inventory_item(
  p_location uuid, p_id uuid, p_name text, p_category text, p_unit text,
  p_low_level numeric, p_sort int, p_active boolean
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare v_id uuid := p_id; v_loc uuid;
begin
  perform app.require_owner(p_location);
  if coalesce(trim(p_name), '') = '' then raise exception 'Name is required'; end if;
  if p_low_level is not null and p_low_level < 0 then raise exception 'Low level cannot be negative'; end if;
  if v_id is null then
    insert into public.inventory_items (location_id, name, category, unit, low_level, sort, active, created_by)
    values (p_location, trim(p_name), coalesce(nullif(trim(p_category), ''), 'Supplies'),
            coalesce(nullif(trim(p_unit), ''), 'units'), p_low_level,
            coalesce(p_sort, (select coalesce(max(sort), 0) + 10 from public.inventory_items where location_id = p_location)),
            coalesce(p_active, true), auth.uid())
    returning id into v_id;
  else
    select location_id into v_loc from public.inventory_items where id = v_id;
    if v_loc is distinct from p_location then raise exception 'Item not found'; end if;
    update public.inventory_items set name = trim(p_name),
      category = coalesce(nullif(trim(p_category), ''), category),
      unit = coalesce(nullif(trim(p_unit), ''), unit),
      low_level = p_low_level, sort = coalesce(p_sort, sort), active = coalesce(p_active, active)
    where id = v_id;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'There is already an item called "%"', trim(p_name);
end $$;

-- MOD/owner: save a whole opening or closing count. p_counts = [{"item_id": "...", "quantity": 2.5}, ...]
-- MOD can only count today. The owner can fix any past day (audited).
create function public.save_inventory_count(p_location uuid, p_kind text, p_counts jsonb, p_date date default null)
returns int language plpgsql security definer set search_path = public, app as $$
declare
  v_date date := coalesce(p_date, app.today(p_location));
  v_n int := 0;
  c record;
begin
  perform app.require_staff(p_location);
  if p_kind not in ('opening', 'closing') then raise exception 'Count must be opening or closing'; end if;
  if v_date > app.today(p_location) then raise exception 'Cannot count a future day'; end if;
  if v_date <> app.today(p_location) and not app.is_owner(p_location) then
    raise exception 'Only the owner can change a past day''s count' using errcode = '42501';
  end if;
  if jsonb_typeof(p_counts) <> 'array' or jsonb_array_length(p_counts) = 0 then
    raise exception 'Nothing to save';
  end if;
  for c in select (x ->> 'item_id')::uuid as item_id, (x ->> 'quantity')::numeric as qty
           from jsonb_array_elements(p_counts) x loop
    if c.qty is null then continue; end if;
    if c.qty < 0 then raise exception 'Counts cannot be negative'; end if;
    if not exists (select 1 from public.inventory_items where id = c.item_id and location_id = p_location) then
      raise exception 'Item not found';
    end if;
    insert into public.inventory_counts (location_id, business_date, kind, item_id, quantity, counted_by)
    values (p_location, v_date, p_kind, c.item_id, round(c.qty, 2), auth.uid())
    on conflict (location_id, business_date, kind, item_id) do update
      set quantity = excluded.quantity, counted_at = now(), counted_by = excluded.counted_by
      where public.inventory_counts.quantity is distinct from excluded.quantity;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Enter at least one count'; end if;
  return v_n;
end $$;

-- One day's inventory picture (no wages here, so MOD may read it too)
create function app.inventory_day(p_location uuid, p_date date) returns jsonb
language sql stable security definer set search_path = public, app as $$
  with items as (
    select * from public.inventory_items i
    where i.location_id = p_location
      and (i.active or exists (select 1 from public.inventory_counts c where c.item_id = i.id and c.business_date = p_date))
  ), x as (
    select i.id, i.name, i.category, i.unit, i.low_level, i.sort,
      (select quantity from public.inventory_counts c where c.item_id = i.id and c.business_date = p_date and c.kind = 'opening') as opening,
      (select quantity from public.inventory_counts c where c.item_id = i.id and c.business_date = p_date and c.kind = 'closing') as closing,
      (select quantity from public.inventory_counts c where c.item_id = i.id and c.business_date < p_date and c.kind = 'closing'
        order by c.business_date desc limit 1) as prev_closing,
      (select round(avg(o.quantity - cl.quantity), 2)
         from public.inventory_counts o
         join public.inventory_counts cl on cl.item_id = o.item_id and cl.business_date = o.business_date and cl.kind = 'closing'
        where o.item_id = i.id and o.kind = 'opening' and o.business_date between p_date - 14 and p_date - 1
          and o.quantity >= cl.quantity) as avg_used,
      (select count(*)
         from public.inventory_counts o
         join public.inventory_counts cl on cl.item_id = o.item_id and cl.business_date = o.business_date and cl.kind = 'closing'
        where o.item_id = i.id and o.kind = 'opening' and o.business_date between p_date - 14 and p_date - 1
          and o.quantity >= cl.quantity) as avg_days
    from items i
  ), who as (
    select c.kind, max(c.counted_at) as at,
           (array_agg(coalesce(nullif(p.full_name, ''), p.email) order by c.counted_at desc))[1] as by
    from public.inventory_counts c left join public.profiles p on p.id = c.counted_by
    where c.location_id = p_location and c.business_date = p_date
    group by c.kind
  )
  select jsonb_build_object(
    'date', p_date,
    'opening_counted_at', (select at from who where kind = 'opening'),
    'opening_by', (select by from who where kind = 'opening'),
    'closing_counted_at', (select at from who where kind = 'closing'),
    'closing_by', (select by from who where kind = 'closing'),
    'items_total', (select count(*) from x),
    'opening_counted', (select count(*) from x where opening is not null),
    'closing_counted', (select count(*) from x where closing is not null),
    'low', coalesce((select jsonb_agg(name order by sort) from x
                     where low_level is not null and coalesce(closing, opening) <= low_level), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'category', category, 'unit', unit, 'low_level', trim_scale(low_level),
        'opening', trim_scale(opening), 'closing', trim_scale(closing),
        'used', case when opening is not null and closing is not null and opening >= closing then trim_scale(opening - closing) end,
        'restocked_during_day', case when opening is not null and closing is not null and closing > opening then trim_scale(closing - opening) end,
        'restocked_overnight', case when prev_closing is not null and opening > prev_closing then trim_scale(opening - prev_closing) end,
        'missing_overnight', case when prev_closing is not null and opening < prev_closing then trim_scale(prev_closing - opening) end,
        'previous_closing', trim_scale(prev_closing),
        'avg_used_14d', trim_scale(avg_used), 'avg_days', avg_days,
        'is_low', low_level is not null and coalesce(closing, opening) <= low_level
      ) order by sort, name) from x), '[]'::jsonb)
  )
$$;

create function public.inventory_day(p_location uuid, p_date date default null) returns jsonb
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_staff(p_location);
  return app.inventory_day(p_location, coalesce(p_date, app.today(p_location)));
end $$;

-- ---------- loyalty card step on every car ----------
insert into public.checklist_template_items (location_id, template_id, label, item_type, options, ticket_stage, sort)
select t.location_id, t.id, 'Gave the customer a loyalty card', 'choice',
       '["Gave a loyalty card", "Customer already has one", "Customer did not want one"]'::jsonb, 'closing', 3
from public.checklist_templates t
where t.kind = 'ticket' and t.package_id is null and t.active
  and not exists (select 1 from public.checklist_template_items i
                  where i.template_id = t.id and i.label = 'Gave the customer a loyalty card');

-- ---------- inventory + count flags (added to the Phase 2 check) ----------
alter function app.detect_flags(uuid, date) rename to detect_flags_core;

create function app.detect_inventory_flags(p_location uuid, p_date date) returns void
language plpgsql security definer set search_path = public, app as $$
declare
  d public.location_days;
  inv jsonb;
  it jsonb;
  v_counting boolean;
begin
  select * into d from public.location_days where location_id = p_location and business_date = p_date;
  if d.id is null or d.is_closed then return; end if;
  if not exists (select 1 from public.inventory_items where location_id = p_location and active) then return; end if;
  inv := app.inventory_day(p_location, p_date);
  -- Counting starts the day after the inventory list was created: no missing-count flags for older days.
  v_counting := p_date > (select min(app.business_date(created_at, app.location_tz(p_location)))
                          from public.inventory_items where location_id = p_location);

  -- Opening count not done 2 hours after opening
  if v_counting and now() > d.opens_at + interval '2 hours' and (inv ->> 'opening_counted')::int = 0 then
    insert into public.flags (location_id, business_date, kind, severity, dedupe_key, title, details)
    values (p_location, p_date, 'inventory_count_missing', 'medium',
            'inventory_count_missing:opening:' || p_location || ':' || p_date,
            'The opening inventory count was not done.', jsonb_build_object('count', 'opening'))
    on conflict (dedupe_key) do nothing;
  end if;
  -- Closing count not done 1 hour after closing
  if v_counting and now() > d.closes_at + interval '1 hour' and (inv ->> 'closing_counted')::int = 0 then
    insert into public.flags (location_id, business_date, kind, severity, dedupe_key, title, details)
    values (p_location, p_date, 'inventory_count_missing', 'medium',
            'inventory_count_missing:closing:' || p_location || ':' || p_date,
            'The closing inventory count was not done.', jsonb_build_object('count', 'closing'))
    on conflict (dedupe_key) do nothing;
  end if;

  for it in select * from jsonb_array_elements(inv -> 'items') loop
    -- Product went missing overnight (at least 1 unit and 10% of what was there)
    if (it ->> 'missing_overnight') is not null
       and (it ->> 'missing_overnight')::numeric >= 1
       and (it ->> 'missing_overnight')::numeric >= 0.1 * (it ->> 'previous_closing')::numeric then
      insert into public.flags (location_id, business_date, kind, severity, dedupe_key, title, details)
      values (p_location, p_date, 'inventory_unusual', 'high',
              'inventory_overnight:' || (it ->> 'id') || ':' || p_date,
              format('%s: %s %s went missing overnight (closed at %s, opened at %s).',
                     it ->> 'name', it ->> 'missing_overnight', it ->> 'unit', it ->> 'previous_closing', it ->> 'opening'),
              jsonb_build_object('item', it ->> 'name', 'unit', it ->> 'unit', 'missing', (it ->> 'missing_overnight')::numeric,
                                 'previous_closing', (it ->> 'previous_closing')::numeric, 'opening', (it ->> 'opening')::numeric))
      on conflict (dedupe_key) do nothing;
    end if;
    -- Used more than twice the usual amount (needs 5+ days of history)
    if (it ->> 'used') is not null and (it ->> 'avg_days')::int >= 5
       and (it ->> 'used')::numeric >= 1
       and (it ->> 'used')::numeric > 2 * greatest((it ->> 'avg_used_14d')::numeric, 0.25) then
      insert into public.flags (location_id, business_date, kind, severity, dedupe_key, title, details)
      values (p_location, p_date, 'inventory_unusual', 'medium',
              'inventory_high_use:' || (it ->> 'id') || ':' || p_date,
              format('%s: used %s %s today, usually about %s.',
                     it ->> 'name', it ->> 'used', it ->> 'unit', it ->> 'avg_used_14d'),
              jsonb_build_object('item', it ->> 'name', 'unit', it ->> 'unit', 'used', (it ->> 'used')::numeric,
                                 'usual', (it ->> 'avg_used_14d')::numeric))
      on conflict (dedupe_key) do nothing;
    end if;
  end loop;
end $$;

create function app.detect_flags(p_location uuid, p_date date) returns int
language plpgsql security definer set search_path = public, app as $$
declare v_before int; v_after int;
begin
  select count(*) into v_before from public.flags where location_id = p_location and business_date = p_date;
  perform app.detect_flags_core(p_location, p_date);
  perform app.detect_inventory_flags(p_location, p_date);
  select count(*) into v_after from public.flags where location_id = p_location and business_date = p_date;
  return v_after - v_before;
end $$;

-- ---------- labor report (any date range) ----------
create function app.labor_range(p_location uuid, p_from date, p_to date, p_include_wages boolean) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare v jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Pick a valid date range'; end if;
  if p_to - p_from > 92 then raise exception 'Pick 93 days or fewer'; end if;

  with te as (
    select t.employee_id, t.business_date, t.edited,
           extract(epoch from (coalesce(t.clock_out_at, now()) - t.clock_in_at)) / 3600 as hrs,
           t.clock_out_at is null as open_shift,
           coalesce(app.hourly_rate_on(t.employee_id, t.business_date), 0) as rate
    from public.time_entries t
    where t.location_id = p_location and t.business_date between p_from and p_to and t.voided_at is null
  ), sales as (
    select business_date, count(*) as cars, sum(total) as sales
    from public.car_tickets
    where location_id = p_location and business_date between p_from and p_to and status = 'closed'
    group by business_date
  ), days as (
    select g::date as d from generate_series(p_from, p_to, interval '1 day') g
  ), per_day as (
    select days.d,
           coalesce(s.sales, 0) as sales, coalesce(s.cars, 0) as cars,
           coalesce((select sum(hrs) from te where te.business_date = days.d), 0) as hrs,
           coalesce((select sum(hrs * rate) from te where te.business_date = days.d), 0) as cost,
           (select count(distinct employee_id) from te where te.business_date = days.d) as people,
           coalesce((select is_closed from public.location_days ld where ld.location_id = p_location and ld.business_date = days.d), false) as closed
    from days left join sales s on s.business_date = days.d
  ), per_emp as (
    select e.id, e.full_name, sum(te.hrs) as hrs, sum(te.hrs * te.rate) as cost,
           count(distinct te.business_date) as days_worked, count(*) as shifts,
           count(*) filter (where te.edited) as edited_shifts,
           bool_or(te.open_shift) as still_clocked_in,
           max(te.rate) filter (where te.business_date = (select max(business_date) from te t2 where t2.employee_id = e.id)) as rate
    from te join public.employees e on e.id = te.employee_id
    group by e.id, e.full_name
  ), tot as (
    select sum(sales) as sales, sum(cars) as cars, sum(hrs) as hrs, sum(cost) as cost from per_day
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'includes_wages', p_include_wages,
    'target_pct', (select labor_target_pct from public.locations where id = p_location),
    'totals', (select jsonb_build_object(
        'sales', round(coalesce(sales, 0), 2), 'cars', coalesce(cars, 0),
        'labor_hours', round(coalesce(hrs, 0), 2),
        'labor_pct', case when sales > 0 then round(cost / sales * 100, 1) end,
        'cars_per_labor_hour', case when hrs > 0 then round(cars / hrs, 2) end,
        'sales_per_labor_hour', case when hrs > 0 then round(sales / hrs, 2) end)
        || case when p_include_wages then jsonb_build_object('labor_cost', round(coalesce(cost, 0), 2)) else '{}'::jsonb end
      from tot),
    'days', coalesce((select jsonb_agg(jsonb_build_object(
        'date', d, 'closed', closed, 'sales', round(sales, 2), 'cars', cars, 'people', people,
        'labor_hours', round(hrs, 2),
        'labor_pct', case when sales > 0 then round(cost / sales * 100, 1) end)
        || case when p_include_wages then jsonb_build_object('labor_cost', round(cost, 2)) else '{}'::jsonb end
        order by d) from per_day), '[]'::jsonb),
    'employees', coalesce((select jsonb_agg(jsonb_build_object(
        'employee_id', id, 'name', full_name, 'hours', round(hrs, 2), 'days_worked', days_worked,
        'shifts', shifts, 'edited_shifts', edited_shifts, 'still_clocked_in', still_clocked_in)
        || case when p_include_wages then jsonb_build_object('hourly_rate', rate, 'pay', round(cost, 2)) else '{}'::jsonb end
        order by full_name) from per_emp), '[]'::jsonb)
  ) into v;
  return v;
end $$;

create function public.labor_report(p_location uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_owner(p_location);
  return app.labor_range(p_location, p_from, p_to, true);
end $$;

-- ---------- nightly report: same as Phase 2 plus inventory ----------
create function app.nightly_report_data(p_location uuid, p_date date) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  v_date date := coalesce(p_date, app.today(p_location));
  l public.locations;
  d public.location_days;
  v jsonb;
begin
  select * into l from public.locations where id = p_location;
  if v_date <= app.today(p_location) then
    perform app.detect_flags(p_location, v_date);
  end if;
  select * into d from public.location_days where location_id = p_location and business_date = v_date;

  select jsonb_build_object(
    'location', jsonb_build_object('id', l.id, 'code', l.code, 'name', l.name, 'timezone', l.timezone),
    'date', v_date,
    'generated_at', now(),
    'day', jsonb_build_object('opens_at', d.opens_at, 'closes_at', d.closes_at, 'is_closed', coalesce(d.is_closed, false),
                              'closed_reason', d.closed_reason),
    'totals', app.day_numbers(p_location, v_date),
    'last_week', app.day_numbers(p_location, v_date - 7) || jsonb_build_object('date', v_date - 7),
    'payments', (select jsonb_build_object(
        'cash', coalesce(sum(total) filter (where payment_method = 'cash'), 0),
        'card', coalesce(sum(total) filter (where payment_method = 'card'), 0),
        'cash_cars', count(*) filter (where payment_method = 'cash'),
        'card_cars', count(*) filter (where payment_method = 'card'),
        'free_cars', count(*) filter (where payment_method = 'none'),
        'discounts', coalesce(sum(discount_total), 0))
      from public.car_tickets where location_id = p_location and business_date = v_date and status = 'closed'),
    'status_counts', (select jsonb_build_object(
        'closed', count(*) filter (where status = 'closed'),
        'void', count(*) filter (where status = 'void'),
        'open', count(*) filter (where status not in ('closed', 'void')))
      from public.car_tickets where location_id = p_location and business_date = v_date),
    'packages', coalesce((select jsonb_agg(x order by x.sort) from (
        select ci.name, ci.sort, count(*) as cars, sum(li.amount) as revenue,
               round(avg(t.duration_seconds) / 60.0) as avg_minutes, ci.min_minutes
        from public.car_tickets t
        join public.ticket_line_items li on li.ticket_id = t.id and li.kind = 'package' and li.removed_at is null
        join public.catalog_items ci on ci.id = li.catalog_item_id
        where t.location_id = p_location and t.business_date = v_date and t.status = 'closed'
        group by ci.name, ci.sort, ci.min_minutes) x), '[]'::jsonb),
    'addons', coalesce((select jsonb_agg(x order by x.revenue desc) from (
        select li.name, count(*) as count, count(*) filter (where li.is_upsell) as upsold, sum(li.amount) as revenue
        from public.car_tickets t
        join public.ticket_line_items li on li.ticket_id = t.id and li.kind in ('addon', 'membership') and li.removed_at is null
        where t.location_id = p_location and t.business_date = v_date and t.status = 'closed'
        group by li.name) x), '[]'::jsonb),
    'reviews', (select jsonb_build_object(
        'will_review', count(*) filter (where i.value = 'Asked - customer will leave a review'),
        'declined', count(*) filter (where i.value = 'Asked - customer declined'),
        'asked', count(*))
      from public.checklist_run_items i join public.car_tickets t on t.id = i.ticket_id
      where t.location_id = p_location and t.business_date = v_date and t.status = 'closed'
        and i.item_type = 'choice' and i.completed_at is not null and i.removed_at is null),
    'loyalty', (select jsonb_build_object(
        'gave', count(*) filter (where i.value = 'Gave a loyalty card'),
        'already_has', count(*) filter (where i.value = 'Customer already has one'),
        'declined', count(*) filter (where i.value = 'Customer did not want one'),
        'asked', count(*))
      from public.checklist_run_items i join public.car_tickets t on t.id = i.ticket_id
      where t.location_id = p_location and t.business_date = v_date and t.status = 'closed'
        and i.label = 'Gave the customer a loyalty card'
        and i.completed_at is not null and i.removed_at is null),
    'checklists', coalesce((select jsonb_agg(x order by x.kind) from (
        select v.run_id, v.run_name as name, v.kind,
               count(*) filter (where v.status <> 'removed') as total,
               count(*) filter (where v.status = 'done') as done,
               count(*) filter (where v.status = 'late') as late,
               count(*) filter (where v.status = 'missed') as missed,
               count(*) filter (where v.status = 'pending') as pending,
               count(*) filter (where v.status = 'excused') as excused
        from public.checklist_items_v v
        where v.location_id = p_location and v.business_date = v_date and v.ticket_id is null
        group by v.run_id, v.run_name, v.kind) x), '[]'::jsonb),
    'missed', coalesce((select jsonb_agg(jsonb_build_object('label', v.label, 'list', v.run_name, 'due_at', v.due_at,
                                                            'run_id', v.run_id) order by v.due_at)
        from public.checklist_items_v v
        where v.location_id = p_location and v.business_date = v_date and v.ticket_id is null and v.status = 'missed'), '[]'::jsonb),
    'late', coalesce((select jsonb_agg(jsonb_build_object('label', v.label, 'list', v.run_name, 'due_at', v.due_at,
                                                          'completed_at', v.completed_at) order by v.due_at)
        from public.checklist_items_v v
        where v.location_id = p_location and v.business_date = v_date and v.ticket_id is null and v.status = 'late'), '[]'::jsonb),
    'voids', coalesce((select jsonb_agg(jsonb_build_object('ticket_id', t.id, 'ticket_no', t.ticket_no, 'reason', t.void_reason,
                                                           'from_status', t.void_from_status, 'voided_at', t.voided_at,
                                                           'by', p.full_name) order by t.ticket_no)
        from public.car_tickets t left join public.profiles p on p.id = t.voided_by
        where t.location_id = p_location and t.business_date = v_date and t.status = 'void'), '[]'::jsonb),
    'discounts', coalesce((select jsonb_agg(jsonb_build_object('ticket_id', t.id, 'ticket_no', t.ticket_no, 'name', li.name,
                                                               'amount', li.amount, 'reason', li.reason, 'by', p.full_name)
                                            order by t.ticket_no)
        from public.ticket_line_items li join public.car_tickets t on t.id = li.ticket_id
        left join public.profiles p on p.id = li.added_by
        where t.location_id = p_location and t.business_date = v_date and t.status = 'closed'
          and li.kind = 'discount' and li.removed_at is null), '[]'::jsonb),
    'labor', app.labor_for_date(p_location, v_date),
    'inventory', app.inventory_day(p_location, v_date),
    'flags', coalesce((select jsonb_agg(jsonb_build_object(
          'id', f.id, 'kind', f.kind, 'severity', f.severity, 'title', f.title, 'details', f.details,
          'ticket_id', f.ticket_id, 'run_id', f.run_id, 'detected_at', f.detected_at,
          'reviewed_at', f.reviewed_at, 'reviewed_by', f.reviewed_by_label,
          'comments', coalesce((select jsonb_agg(jsonb_build_object('body', c.body, 'by', c.author_label, 'at', c.created_at)
                                                 order by c.created_at)
                                from public.flag_comments c where c.flag_id = f.id), '[]'::jsonb))
        order by f.reviewed_at nulls first, f.severity desc, f.detected_at)
        from public.flags f where f.location_id = p_location and f.business_date = v_date), '[]'::jsonb),
    'open_flags_all_days', (select count(*) from public.flags where location_id = p_location and reviewed_at is null)
  ) into v;
  return v;
end $$;
create or replace function public.nightly_report(p_location uuid, p_date date default null) returns jsonb
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_owner(p_location);
  return app.nightly_report_data(p_location, coalesce(p_date, app.today(p_location)));
end $$;

-- ---------- API keys ----------
create table public.api_keys (
  id            uuid primary key default gen_random_uuid(),
  location_id   uuid not null references public.locations (id),
  label         text not null,
  prefix        text not null,              -- first characters of the key, to recognise it
  key_hash      text not null unique,       -- SHA-256 of the key; the key itself is never stored
  include_wages boolean not null default false,
  can_write     boolean not null default true, -- only: mark flags reviewed + add flag comments
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles (id),
  revoked_at    timestamptz,
  revoked_by    uuid references public.profiles (id)
);
select app.protect_table('public.api_keys');
create policy api_keys_read on public.api_keys for select to authenticated using (app.is_owner(location_id));
-- Nobody signed in can read the hashes, not even the owner.
revoke select on public.api_keys from authenticated;
grant select (id, location_id, label, prefix, include_wages, can_write, created_at, created_by, revoked_at, revoked_by)
  on public.api_keys to authenticated;

-- Request log (append-only)
create table public.api_requests (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default clock_timestamp(),
  key_id      uuid not null references public.api_keys (id),
  location_id uuid not null references public.locations (id),
  method      text not null,
  path        text not null,
  status      int not null
);
create index api_requests_key_idx on public.api_requests (key_id, at desc);
alter table public.api_requests enable row level security;
create trigger api_requests_immutable before update or delete on public.api_requests
for each row execute function app.block_audit_change();
create policy api_requests_read on public.api_requests for select to authenticated using (app.is_owner(location_id));

create function public.create_api_key(
  p_location uuid, p_label text, p_key_hash text, p_prefix text, p_include_wages boolean, p_can_write boolean
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare v_id uuid;
begin
  perform app.require_owner(p_location);
  if coalesce(trim(p_label), '') = '' then raise exception 'Give the key a name (for example "Grok")'; end if;
  if p_key_hash !~ '^[0-9a-f]{64}$' then raise exception 'Bad key'; end if;
  if (select count(*) from public.api_keys where location_id = p_location and revoked_at is null) >= 10 then
    raise exception 'You already have 10 active keys. Turn one off first.';
  end if;
  insert into public.api_keys (location_id, label, prefix, key_hash, include_wages, can_write, created_by)
  values (p_location, trim(p_label), p_prefix, p_key_hash, coalesce(p_include_wages, false), coalesce(p_can_write, true), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.revoke_api_key(p_id uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys;
begin
  select * into k from public.api_keys where id = p_id;
  if k.id is null then raise exception 'Key not found'; end if;
  perform app.require_owner(k.location_id);
  update public.api_keys set revoked_at = now(), revoked_by = auth.uid() where id = p_id and revoked_at is null;
end $$;

-- ---------- service-only API functions (called by the app server with the key already hashed) ----------
-- Find an active key and enforce the rate limit (120 requests a minute).
create function public.api_key_check(p_key_hash text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys; l public.locations; n int;
begin
  select * into k from public.api_keys where key_hash = p_key_hash and revoked_at is null;
  if k.id is null then return null; end if;
  select * into l from public.locations where id = k.location_id;
  select count(*) into n from public.api_requests where key_id = k.id and at > clock_timestamp() - interval '1 minute';
  return jsonb_build_object('id', k.id, 'label', k.label, 'location_id', k.location_id, 'location_code', l.code,
                            'location_name', l.name, 'timezone', l.timezone,
                            'include_wages', k.include_wages, 'can_write', k.can_write, 'rate_limited', n >= 120);
end $$;

create function public.api_log(p_key uuid, p_method text, p_path text, p_status int) returns void
language sql security definer set search_path = public as $$
  insert into public.api_requests (key_id, location_id, method, path, status)
  select id, location_id, left(p_method, 10), left(p_path, 300), p_status from public.api_keys where id = p_key
$$;

-- Load the key again inside every call and tag changes with its name in the audit log.
create function app.api_key_use(p_key uuid, p_write boolean default false) returns public.api_keys
language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys;
begin
  select * into k from public.api_keys where id = p_key and revoked_at is null;
  if k.id is null then raise exception 'API key is not valid' using errcode = '28000'; end if;
  if p_write and not k.can_write then raise exception 'This API key is read-only' using errcode = '42501'; end if;
  perform set_config('app.actor', 'API: ' || k.label, true);
  return k;
end $$;

create function app.api_strip_wages(p jsonb, p_include boolean) returns jsonb
language sql immutable as $$
  select case when p_include or p is null then p else p #- '{labor,labor_cost}' end
$$;

create function public.api_report(p_key uuid, p_date date default null) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys;
begin
  k := app.api_key_use(p_key);
  return app.api_strip_wages(app.nightly_report_data(k.location_id, coalesce(p_date, app.today(k.location_id))), k.include_wages);
end $$;

create function public.api_flags(p_key uuid, p_status text default 'open', p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys;
begin
  k := app.api_key_use(p_key);
  if coalesce(p_status, 'open') not in ('open', 'reviewed', 'all') then raise exception 'status must be open, reviewed or all'; end if;
  perform app.detect_flags(k.location_id, app.today(k.location_id));
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', f.id, 'date', f.business_date, 'kind', f.kind, 'severity', f.severity, 'title', f.title,
      'details', f.details, 'ticket_id', f.ticket_id, 'ticket_no', t.ticket_no, 'detected_at', f.detected_at,
      'reviewed_at', f.reviewed_at, 'reviewed_by', f.reviewed_by_label,
      'comments', coalesce((select jsonb_agg(jsonb_build_object('body', c.body, 'by', c.author_label, 'at', c.created_at)
                                             order by c.created_at)
                            from public.flag_comments c where c.flag_id = f.id), '[]'::jsonb))
      order by f.business_date desc, f.severity desc, f.detected_at desc)
    from (select * from public.flags f0
          where f0.location_id = k.location_id
            and (coalesce(p_status, 'open') = 'all'
                 or (p_status = 'reviewed' and f0.reviewed_at is not null)
                 or (coalesce(p_status, 'open') = 'open' and f0.reviewed_at is null))
            and (p_from is null or f0.business_date >= p_from)
            and (p_to is null or f0.business_date <= p_to)
          order by f0.business_date desc, f0.detected_at desc
          limit 500) f
    left join public.car_tickets t on t.id = f.ticket_id), '[]'::jsonb);
end $$;

create function public.api_review_flag(p_key uuid, p_flag uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys; f public.flags;
begin
  k := app.api_key_use(p_key, true);
  select * into f from public.flags where id = p_flag and location_id = k.location_id for update;
  if f.id is null then raise exception 'Flag not found'; end if;
  if coalesce(trim(p_note), '') <> '' then perform app.flag_comment_internal(f, p_note); end if;
  if f.reviewed_at is null then
    update public.flags set reviewed_at = now(), reviewed_by = null, reviewed_by_label = app.actor_label() where id = p_flag;
  end if;
  return jsonb_build_object('id', f.id, 'reviewed', true);
end $$;

create function public.api_comment_flag(p_key uuid, p_flag uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys; f public.flags; v_id uuid;
begin
  k := app.api_key_use(p_key, true);
  select * into f from public.flags where id = p_flag and location_id = k.location_id;
  if f.id is null then raise exception 'Flag not found'; end if;
  v_id := app.flag_comment_internal(f, p_body);
  return jsonb_build_object('id', v_id, 'flag_id', f.id);
end $$;

create function public.api_labor(p_key uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys;
begin
  k := app.api_key_use(p_key);
  return app.labor_range(k.location_id, p_from, p_to, k.include_wages);
end $$;

create function public.api_inventory(p_key uuid, p_date date default null) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare k public.api_keys;
begin
  k := app.api_key_use(p_key);
  return app.inventory_day(k.location_id, coalesce(p_date, app.today(k.location_id)));
end $$;

-- ---------- permissions (same rules as the rest of the app) ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.photos_to_purge(int, int) from authenticated;
revoke execute on function public.mark_photos_purged(uuid[], uuid[]) from authenticated;
revoke execute on function public.ensure_today_all() from authenticated;
revoke execute on function public.seed_setup(uuid, uuid, boolean) from authenticated;
revoke execute on function public.detect_flags_all() from authenticated;
revoke execute on function public.api_key_check(text) from authenticated;
revoke execute on function public.api_log(uuid, text, text, int) from authenticated;
revoke execute on function public.api_report(uuid, date) from authenticated;
revoke execute on function public.api_flags(uuid, text, date, date) from authenticated;
revoke execute on function public.api_review_flag(uuid, uuid, text) from authenticated;
revoke execute on function public.api_comment_flag(uuid, uuid, text) from authenticated;
revoke execute on function public.api_labor(uuid, date, date) from authenticated;
revoke execute on function public.api_inventory(uuid, date) from authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;
-- app.* functions that skip the role checks must not be callable by signed-in users directly
revoke execute on function app.nightly_report_data(uuid, date) from authenticated;
revoke execute on function app.labor_range(uuid, date, date, boolean) from authenticated;
revoke execute on function app.api_key_use(uuid, boolean) from authenticated;
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;
