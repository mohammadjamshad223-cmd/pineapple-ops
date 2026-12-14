-- =====================================================================
-- Employees, wages (owner-only), time clock, business days (open/closed)
-- =====================================================================

create table public.employees (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  full_name   text not null,
  phone       text,
  hire_date   date,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id)
);
create index employees_location_idx on public.employees (location_id, active);

-- Pay history. A raise adds a row; past labor cost keeps the old rate.
-- Only the owner can read this table (RLS).
create table public.employee_pay_rates (
  id             uuid primary key default gen_random_uuid(),
  location_id    uuid not null references public.locations (id),
  employee_id    uuid not null references public.employees (id),
  hourly_rate    numeric(8, 2) not null check (hourly_rate >= 0),
  effective_from date not null,
  created_at     timestamptz not null default now(),
  created_by     uuid references public.profiles (id),
  unique (employee_id, effective_from)
);

create table public.time_entries (
  id            uuid primary key default gen_random_uuid(),
  location_id   uuid not null references public.locations (id),
  employee_id   uuid not null references public.employees (id),
  business_date date not null,
  clock_in_at   timestamptz not null,
  clock_out_at  timestamptz,
  clock_in_by   uuid references public.profiles (id),
  clock_out_by  uuid references public.profiles (id),
  edited        boolean not null default false,  -- true once the owner has changed it
  voided_at     timestamptz,
  voided_by     uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  check (clock_out_at is null or clock_out_at > clock_in_at)
);
-- One open shift per employee at a time.
create unique index time_entries_one_open on public.time_entries (employee_id)
  where clock_out_at is null and voided_at is null;
create index time_entries_day_idx on public.time_entries (location_id, business_date);

-- One row per location per business day: hours for that day and open/closed status.
create table public.location_days (
  id             uuid primary key default gen_random_uuid(),
  location_id    uuid not null references public.locations (id),
  business_date  date not null,
  opens_at       timestamptz not null,
  closes_at      timestamptz not null,
  is_closed      boolean not null default false,
  closed_reason  text,
  closed_at      timestamptz,
  closed_by      uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  unique (location_id, business_date)
);

select app.protect_table('public.employees');
select app.protect_table('public.employee_pay_rates');
select app.protect_table('public.time_entries');
select app.protect_table('public.location_days');

create policy employees_read on public.employees for select to authenticated
  using (app.has_location_access(location_id));
create policy pay_rates_read on public.employee_pay_rates for select to authenticated
  using (app.is_owner(location_id));
create policy time_entries_read on public.time_entries for select to authenticated
  using (app.has_location_access(location_id));
create policy location_days_read on public.location_days for select to authenticated
  using (app.has_location_access(location_id));

-- Rate in effect on a date
create function app.hourly_rate_on(p_employee uuid, p_date date) returns numeric
language sql stable security definer set search_path = public as $$
  select hourly_rate from public.employee_pay_rates
  where employee_id = p_employee and effective_from <= p_date
  order by effective_from desc limit 1
$$;

-- ---------- employees (owner) ----------
create function public.save_employee(
  p_location uuid, p_id uuid, p_full_name text, p_phone text, p_hire_date date,
  p_active boolean, p_hourly_rate numeric
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare
  v_id uuid := p_id;
  v_loc uuid;
  v_current numeric;
begin
  perform app.require_owner(p_location);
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

-- ---------- time clock (MOD + owner) ----------
create function public.clock_in(p_employee uuid) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  e public.employees;
  v_id uuid;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null then raise exception 'Employee not found'; end if;
  perform app.require_staff(e.location_id);
  if not e.active then raise exception '% is inactive', e.full_name; end if;
  if exists (select 1 from public.time_entries where employee_id = p_employee
             and clock_out_at is null and voided_at is null) then
    raise exception '% is already clocked in', e.full_name;
  end if;
  insert into public.time_entries (location_id, employee_id, business_date, clock_in_at, clock_in_by)
  values (e.location_id, p_employee, app.today(e.location_id), now(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.clock_out(p_employee uuid) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  e public.employees;
  v_id uuid;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null then raise exception 'Employee not found'; end if;
  perform app.require_staff(e.location_id);
  update public.time_entries set clock_out_at = now(), clock_out_by = auth.uid()
  where employee_id = p_employee and clock_out_at is null and voided_at is null
  returning id into v_id;
  if v_id is null then raise exception '% is not clocked in', e.full_name; end if;
  return v_id;
end $$;

-- Owner-only edit of clock times. Reason is required and lands in the audit log
-- together with the old and new values.
create function public.edit_time_entry(
  p_id uuid, p_clock_in_at timestamptz, p_clock_out_at timestamptz, p_reason text
) returns void language plpgsql security definer set search_path = public, app as $$
declare t public.time_entries;
begin
  select * into t from public.time_entries where id = p_id;
  if t.id is null then raise exception 'Time entry not found'; end if;
  perform app.require_owner(t.location_id);
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required to edit clock times'; end if;
  if p_clock_out_at is not null and p_clock_out_at <= p_clock_in_at then
    raise exception 'Clock out must be after clock in';
  end if;
  perform app.set_reason(trim(p_reason));
  update public.time_entries set
    clock_in_at = p_clock_in_at,
    clock_out_at = p_clock_out_at,
    clock_out_by = case when t.clock_out_at is null and p_clock_out_at is not null then auth.uid() else clock_out_by end,
    business_date = app.business_date(p_clock_in_at, app.location_tz(t.location_id)),
    edited = true
  where id = p_id;
end $$;

-- Owner-only: add a shift someone forgot to clock.
create function public.add_time_entry(
  p_employee uuid, p_clock_in_at timestamptz, p_clock_out_at timestamptz, p_reason text
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare e public.employees; v_id uuid;
begin
  select * into e from public.employees where id = p_employee;
  if e.id is null then raise exception 'Employee not found'; end if;
  perform app.require_owner(e.location_id);
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  if p_clock_in_at > now() or p_clock_out_at > now() then raise exception 'Times cannot be in the future'; end if;
  perform app.set_reason(trim(p_reason));
  insert into public.time_entries (location_id, employee_id, business_date, clock_in_at, clock_out_at,
                                   clock_in_by, clock_out_by, edited)
  values (e.location_id, p_employee, app.business_date(p_clock_in_at, app.location_tz(e.location_id)),
          p_clock_in_at, p_clock_out_at, auth.uid(), auth.uid(), true)
  returning id into v_id;
  return v_id;
end $$;

create function public.void_time_entry(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, app as $$
declare t public.time_entries;
begin
  select * into t from public.time_entries where id = p_id;
  if t.id is null then raise exception 'Time entry not found'; end if;
  perform app.require_owner(t.location_id);
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  perform app.set_reason(trim(p_reason));
  update public.time_entries set voided_at = now(), voided_by = auth.uid(), edited = true where id = p_id;
end $$;
