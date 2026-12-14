-- =====================================================================
-- Pineapple Ops — core: locations, users/roles, helpers, audit log
-- =====================================================================
-- Design rules (enforced in the database, not just the UI):
--   * Every timestamp that matters is set by the database (now()/clock_timestamp()).
--     The phone never sends a timestamp that is trusted.
--   * Logged-in users can READ through RLS but cannot write tables directly.
--     All writes go through SECURITY DEFINER functions (RPCs) that check role.
--   * Every insert/update is written to an append-only audit log.
--   * Hard deletes are blocked on every business table.
-- =====================================================================

create extension if not exists pgcrypto;

create schema if not exists app;
grant usage on schema app to authenticated, service_role;

-- ---------- enums ----------
create type public.app_role as enum ('owner', 'mod');

-- ---------- locations ----------
create table public.locations (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,
  name              text not null,
  address           text,
  timezone          text not null default 'America/Chicago',
  active            boolean not null default true,
  -- Hours. "dst" = Daylight Saving Time (Mar–Nov), "std" = standard time (Nov–Mar).
  hours_dst_open    time not null default '08:30',
  hours_dst_close   time not null default '18:00',
  hours_std_open    time not null default '08:30',
  hours_std_close   time not null default '19:30',
  google_review_url text,
  created_at        timestamptz not null default now()
);

-- ---------- users ----------
create table public.profiles (
  id          uuid primary key references auth.users (id),
  full_name   text not null default '',
  email       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- A user's role at a location. location_id NULL = all locations.
-- Adding Tidwell or a new role later = new rows, not a rewrite.
create table public.user_roles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id),
  location_id uuid references public.locations (id),
  role        public.app_role not null,
  created_at  timestamptz not null default now(),
  unique nulls not distinct (user_id, location_id, role)
);

-- Create a profile row automatically when an auth user is created.
create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, app as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function app.handle_new_user();

-- ---------- role helpers ----------
create function app.uid() returns uuid language sql stable as $$
  select auth.uid()
$$;

create function app.is_owner(p_location uuid default null) returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (
    select 1 from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.user_id = auth.uid() and p.active and r.role = 'owner'
      and (r.location_id is null or p_location is null or r.location_id = p_location)
  )
$$;

create function app.has_location_access(p_location uuid) returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (
    select 1 from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.user_id = auth.uid() and p.active
      and (r.location_id is null or r.location_id = p_location)
  )
$$;

-- Raise unless the caller has one of the given roles at the location.
create function app.require_role(p_location uuid, p_roles public.app_role[])
returns void language plpgsql stable security definer set search_path = public, app as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.user_id = auth.uid() and p.active and r.role = any (p_roles)
      and (r.location_id is null or r.location_id = p_location)
  ) then
    raise exception 'You do not have permission to do that' using errcode = '42501';
  end if;
end $$;

create function app.require_staff(p_location uuid) returns void
language sql stable as $$
  select app.require_role(p_location, array['owner', 'mod']::public.app_role[])
$$;

create function app.require_owner(p_location uuid) returns void
language sql stable as $$
  select app.require_role(p_location, array['owner']::public.app_role[])
$$;

-- ---------- time helpers (America/Chicago business days) ----------
create function app.location_tz(p_location uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select timezone from public.locations where id = p_location), 'America/Chicago')
$$;

create function app.business_date(p_ts timestamptz, p_tz text default 'America/Chicago')
returns date language sql stable as $$
  select (p_ts at time zone p_tz)::date
$$;

create function app.today(p_location uuid) returns date
language sql stable as $$
  select app.business_date(now(), app.location_tz(p_location))
$$;

-- True when the given local date is on Daylight Saving Time in that zone.
create function app.is_dst(p_date date, p_tz text) returns boolean
language sql stable as $$
  with o as (
    select
      (p_date + time '12:00') - (((p_date + time '12:00') at time zone p_tz) at time zone 'UTC') as day_off,
      (make_date(extract(year from p_date)::int, 1, 15) + time '12:00')
        - (((make_date(extract(year from p_date)::int, 1, 15) + time '12:00') at time zone p_tz) at time zone 'UTC') as jan_off
  )
  select day_off <> jan_off from o
$$;

-- Local wall-clock (date + time) in the location's zone -> timestamptz
create function app.local_ts(p_date date, p_time time, p_tz text) returns timestamptz
language sql stable as $$
  select (p_date + p_time) at time zone p_tz
$$;

-- ---------- audit log (append-only) ----------
create table public.audit_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default clock_timestamp(),
  actor_user_id uuid,
  actor_label  text,
  location_id  uuid,
  table_name   text not null,
  row_id       text,
  action       text not null,          -- insert | update | delete_attempt
  old_data     jsonb,
  new_data     jsonb,
  changed      jsonb,                  -- {column: {old, new}} for updates
  reason       text
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_row_idx on public.audit_log (table_name, row_id);
create index audit_log_location_idx on public.audit_log (location_id, at desc);

create function app.actor_label() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('app.actor', true), ''),
    (select coalesce(nullif(p.full_name, ''), p.email) from public.profiles p where p.id = auth.uid()),
    case when auth.role() = 'service_role' then 'system' else current_user end
  )
$$;

create function app.audit() returns trigger
language plpgsql security definer set search_path = public, app as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_changed jsonb;
  v_loc uuid;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_object('old', v_old -> k, 'new', v_new -> k))
      into v_changed
    from jsonb_object_keys(v_new) k
    where (v_old -> k) is distinct from (v_new -> k);
    if v_changed is null then
      return new;  -- nothing actually changed
    end if;
  end if;

  begin
    v_loc := coalesce(v_new ->> 'location_id', v_old ->> 'location_id')::uuid;
  exception when others then v_loc := null;
  end;
  if tg_table_name = 'locations' then
    v_loc := coalesce(v_new ->> 'id', v_old ->> 'id')::uuid;
  end if;

  insert into public.audit_log (actor_user_id, actor_label, location_id, table_name, row_id,
                                action, old_data, new_data, changed, reason)
  values (auth.uid(), app.actor_label(), v_loc, tg_table_name,
          coalesce(v_new ->> 'id', v_old ->> 'id'),
          lower(tg_op), v_old, v_new, v_changed,
          nullif(current_setting('app.reason', true), ''));
  return coalesce(new, old);
end $$;

-- Hard deletes are never allowed on business tables.
create function app.block_delete() returns trigger language plpgsql as $$
begin
  raise exception 'Deleting % records is not allowed. Records are deactivated or voided instead.', tg_table_name
    using errcode = '42501';
end $$;

-- The audit log itself cannot be changed or deleted by anyone (including owner).
create function app.block_audit_change() returns trigger language plpgsql as $$
begin
  raise exception 'The audit log cannot be changed or deleted' using errcode = '42501';
end $$;

create trigger audit_log_immutable before update or delete on public.audit_log
for each row execute function app.block_audit_change();
create trigger audit_log_no_truncate before truncate on public.audit_log
for each statement execute function app.block_audit_change();

-- Attach audit + delete protection to a table.
create function app.protect_table(p_table regclass) returns void language plpgsql as $$
begin
  execute format('create trigger zz_audit after insert or update on %s for each row execute function app.audit()', p_table);
  execute format('create trigger zz_block_delete before delete on %s for each row execute function app.block_delete()', p_table);
  execute format('alter table %s enable row level security', p_table);
end $$;

-- Set the reason recorded on audit rows for the rest of this transaction.
create function app.set_reason(p_reason text) returns void language sql as $$
  select set_config('app.reason', coalesce(p_reason, ''), true);
$$;

select app.protect_table('public.locations');
select app.protect_table('public.profiles');
select app.protect_table('public.user_roles');
alter table public.audit_log enable row level security;

-- ---------- RLS: read policies ----------
create policy locations_read on public.locations for select to authenticated
  using (app.has_location_access(id));
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or app.is_owner());
create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = auth.uid() or app.is_owner());
create policy audit_read on public.audit_log for select to authenticated
  using (app.is_owner(location_id));

-- ---------- context RPC ----------
create function public.me() returns jsonb
language sql stable security definer set search_path = public, app as $$
  select jsonb_build_object(
    'user_id', p.id,
    'full_name', p.full_name,
    'email', p.email,
    'active', p.active,
    'roles', coalesce((select jsonb_agg(jsonb_build_object('role', r.role, 'location_id', r.location_id))
                       from public.user_roles r where r.user_id = p.id), '[]'::jsonb),
    'locations', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'name', l.name,
                                                               'timezone', l.timezone, 'active', l.active)
                                            order by l.active desc, l.name)
                           from public.locations l where app.has_location_access(l.id)), '[]'::jsonb)
  )
  from public.profiles p where p.id = auth.uid()
$$;

-- Owner: location settings (hours, review link)
create function public.update_location_settings(
  p_location uuid,
  p_dst_open time, p_dst_close time, p_std_open time, p_std_close time,
  p_google_review_url text
) returns void language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_owner(p_location);
  update public.locations set
    hours_dst_open = p_dst_open, hours_dst_close = p_dst_close,
    hours_std_open = p_std_open, hours_std_close = p_std_close,
    google_review_url = nullif(trim(p_google_review_url), '')
  where id = p_location;
end $$;

create function public.set_location_active(p_location uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_owner(p_location);
  update public.locations set active = p_active where id = p_location;
end $$;
