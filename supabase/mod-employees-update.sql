-- =============================================================
-- UPDATE: the MOD can add employees and see/set pay (owner request, Dec 2026)
-- For a database that already ran phase3-update.sql.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Run it ONCE.
-- =============================================================

-- =====================================================================
-- Owner decision (2026-12-14): the MOD can add and edit employees and can
-- see and set pay rates. Every change is still in the audit log.
-- Clock-time fixes (edit/add/void shifts) stay owner-only.
-- =====================================================================
create or replace function public.save_employee(
  p_location uuid, p_id uuid, p_full_name text, p_phone text, p_hire_date date,
  p_active boolean, p_hourly_rate numeric
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare
  v_id uuid := p_id;
  v_loc uuid;
  v_current numeric;
begin
  perform app.require_staff(p_location);  -- owner or MOD (owner decision 2026-12-14)
  if coalesce(trim(p_full_name), '') = '' then
    raise exception 'Name is required';
  end if;

  if v_id is null then
    insert into public.employees (location_id, full_name, phone, hire_date, active, created_by)
    values (p_location, trim(p_full_name), nullif(trim(p_phone), ''), p_hire_date, coalesce(p_active, true), auth.uid())
    returning id into v_id;
  else
    select location_id into v_loc from public.employees where id = v_id;
    if v_loc is distinct from p_location then raise exception 'Employee not found'; end if;
    update public.employees set full_name = trim(p_full_name), phone = nullif(trim(p_phone), ''),
      hire_date = p_hire_date, active = coalesce(p_active, active)
    where id = v_id;
  end if;

  if p_hourly_rate is not null then
    v_current := app.hourly_rate_on(v_id, app.today(p_location));
    if v_current is distinct from p_hourly_rate then
      insert into public.employee_pay_rates (location_id, employee_id, hourly_rate, effective_from, created_by)
      values (p_location, v_id, p_hourly_rate, app.today(p_location), auth.uid())
      on conflict (employee_id, effective_from)
      do update set hourly_rate = excluded.hourly_rate, created_by = excluded.created_by;
    end if;
  end if;

  -- Deactivating someone who is still clocked in clocks them out now.
  if p_active = false then
    update public.time_entries set clock_out_at = now(), clock_out_by = auth.uid()
    where employee_id = v_id and clock_out_at is null and voided_at is null;
  end if;
  return v_id;
end $$;

drop policy pay_rates_read on public.employee_pay_rates;
create policy pay_rates_read on public.employee_pay_rates for select to authenticated
  using (app.has_location_access(location_id));
