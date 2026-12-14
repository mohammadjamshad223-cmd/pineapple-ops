-- =====================================================================
-- Checklist engine: templates -> daily/ticket runs -> timestamped items
-- =====================================================================

create type public.checklist_kind as enum ('opening', 'mid', 'closing', 'ticket');
create type public.checklist_item_type as enum ('check', 'choice', 'upsell_pitch');
create type public.due_anchor as enum ('open', 'close', 'fixed');
create type public.ticket_stage as enum ('package', 'service', 'closing');

create table public.checklist_templates (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  kind        public.checklist_kind not null,
  name        text not null,
  -- ticket templates: NULL = applies to every car; otherwise only that package
  package_id  uuid references public.catalog_items (id),
  active      boolean not null default true,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.checklist_template_items (
  id              uuid primary key default gen_random_uuid(),
  location_id     uuid not null references public.locations (id),
  template_id     uuid not null references public.checklist_templates (id),
  label           text not null,
  item_type       public.checklist_item_type not null default 'check',
  options         jsonb,                       -- choice: ["Asked - will review", "Asked - declined"]
  photo_required  boolean not null default false,
  -- shift items: when it is due
  due_anchor      public.due_anchor,
  due_offset_min  int,
  due_time        time,
  -- ticket items: which step of the ticket it belongs to
  ticket_stage    public.ticket_stage,
  sort            int not null default 0,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);
create index checklist_template_items_tpl_idx on public.checklist_template_items (template_id, sort);

create table public.checklist_runs (
  id            uuid primary key default gen_random_uuid(),
  location_id   uuid not null references public.locations (id),
  business_date date not null,
  kind          public.checklist_kind not null,
  template_id   uuid not null references public.checklist_templates (id),
  name          text not null,
  ticket_id     uuid,                           -- FK added in tickets migration
  created_at    timestamptz not null default now()
);
create unique index checklist_runs_daily_unique on public.checklist_runs (location_id, business_date, template_id)
  where ticket_id is null;
create index checklist_runs_day_idx on public.checklist_runs (location_id, business_date);
create index checklist_runs_ticket_idx on public.checklist_runs (ticket_id);

-- Snapshot of each template item, with its completion stamped by the server.
create table public.checklist_run_items (
  id                uuid primary key default gen_random_uuid(),
  location_id       uuid not null references public.locations (id),
  run_id            uuid not null references public.checklist_runs (id),
  ticket_id         uuid,
  template_item_id  uuid references public.checklist_template_items (id),
  label             text not null,
  item_type         public.checklist_item_type not null,
  options           jsonb,
  photo_required    boolean not null default false,
  ticket_stage      public.ticket_stage,
  due_at            timestamptz,
  sort              int not null default 0,
  completed_at      timestamptz,
  completed_by      uuid references public.profiles (id),
  value             text,
  note              text,
  photo_path        text,
  photo_received_at timestamptz,
  photo_sha256      text,
  photo_dhash       text,
  photo_client_captured_at timestamptz,
  photo_file_deleted_at timestamptz,
  removed_at        timestamptz,                -- e.g. package changed before item was done
  created_at        timestamptz not null default now()
);
create index checklist_run_items_run_idx on public.checklist_run_items (run_id, sort);
create index checklist_run_items_ticket_idx on public.checklist_run_items (ticket_id);
create index checklist_run_items_completed_idx on public.checklist_run_items (location_id, completed_at);

select app.protect_table('public.checklist_templates');
select app.protect_table('public.checklist_template_items');
select app.protect_table('public.checklist_runs');
select app.protect_table('public.checklist_run_items');

create policy checklist_templates_read on public.checklist_templates for select to authenticated using (app.has_location_access(location_id));
create policy checklist_template_items_read on public.checklist_template_items for select to authenticated using (app.has_location_access(location_id));
create policy checklist_runs_read on public.checklist_runs for select to authenticated using (app.has_location_access(location_id));
create policy checklist_run_items_read on public.checklist_run_items for select to authenticated using (app.has_location_access(location_id));

-- Status is derived, never stored, so it can't be faked:
--   done    = completed on time
--   late    = completed after its due time
--   missed  = not completed and due time has passed
--   excused = location was closed that day
--   pending = not done, not yet due
create view public.checklist_items_v with (security_invoker = true) as
select i.*,
  r.business_date, r.kind, r.name as run_name,
  case
    when i.removed_at is not null then 'removed'
    when i.completed_at is not null and i.due_at is not null and i.completed_at > i.due_at then 'late'
    when i.completed_at is not null then 'done'
    when d.is_closed then 'excused'
    when i.due_at is not null and i.due_at < now() then 'missed'
    else 'pending'
  end as status,
  p.full_name as completed_by_name
from public.checklist_run_items i
join public.checklist_runs r on r.id = i.run_id
left join public.location_days d on d.location_id = r.location_id and d.business_date = r.business_date
left join public.profiles p on p.id = i.completed_by;

-- ---------- business day ----------
create function app.compute_due(p_anchor public.due_anchor, p_offset int, p_time time,
                                p_date date, p_opens timestamptz, p_closes timestamptz, p_tz text)
returns timestamptz language sql stable as $$
  select case p_anchor
    when 'open'  then p_opens + make_interval(mins => coalesce(p_offset, 0))
    when 'close' then p_closes + make_interval(mins => coalesce(p_offset, 0))
    when 'fixed' then app.local_ts(p_date, p_time, p_tz)
  end
$$;

-- Creates today's day row and today's shift checklists (idempotent).
-- Called whenever the app opens, plus by the nightly job.
create function app.ensure_day_internal(p_location uuid, p_date date) returns public.location_days
language plpgsql security definer set search_path = public, app as $$
declare
  l public.locations;
  d public.location_days;
  v_dst boolean;
  t record;
  v_run uuid;
begin
  select * into l from public.locations where id = p_location;
  if l.id is null then raise exception 'Location not found'; end if;

  select * into d from public.location_days where location_id = p_location and business_date = p_date;
  if d.id is null then
    v_dst := app.is_dst(p_date, l.timezone);
    insert into public.location_days (location_id, business_date, opens_at, closes_at)
    values (p_location, p_date,
            app.local_ts(p_date, case when v_dst then l.hours_dst_open else l.hours_std_open end, l.timezone),
            app.local_ts(p_date, case when v_dst then l.hours_dst_close else l.hours_std_close end, l.timezone))
    on conflict (location_id, business_date) do nothing;
    select * into d from public.location_days where location_id = p_location and business_date = p_date;
  end if;

  for t in
    select * from public.checklist_templates
    where location_id = p_location and active and kind in ('opening', 'mid', 'closing')
    order by sort
  loop
    insert into public.checklist_runs (location_id, business_date, kind, template_id, name)
    values (p_location, p_date, t.kind, t.id, t.name)
    on conflict (location_id, business_date, template_id) where ticket_id is null do nothing
    returning id into v_run;

    if v_run is not null then
      insert into public.checklist_run_items (location_id, run_id, template_item_id, label, item_type, options,
                                              photo_required, due_at, sort)
      select p_location, v_run, ti.id, ti.label, ti.item_type, ti.options, ti.photo_required,
             app.compute_due(ti.due_anchor, ti.due_offset_min, ti.due_time, p_date, d.opens_at, d.closes_at, l.timezone),
             ti.sort
      from public.checklist_template_items ti
      where ti.template_id = t.id and ti.active
      order by ti.sort;
    end if;
  end loop;
  return d;
end $$;

create function public.ensure_today(p_location uuid) returns public.location_days
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_staff(p_location);
  return app.ensure_day_internal(p_location, app.today(p_location));
end $$;

-- Rainy day etc. MOD or owner can close; reason required. Shows in the owner's nightly review.
create function public.set_day_closed(p_location uuid, p_closed boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, app as $$
declare d public.location_days;
begin
  perform app.require_staff(p_location);
  d := app.ensure_day_internal(p_location, app.today(p_location));
  if p_closed then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason for closing'; end if;
    perform app.set_reason(trim(p_reason));
    update public.location_days set is_closed = true, closed_reason = trim(p_reason),
      closed_at = now(), closed_by = auth.uid()
    where id = d.id;
  else
    perform app.require_owner(p_location);  -- only the owner can reopen
    perform app.set_reason(coalesce(nullif(trim(p_reason), ''), 'Reopened'));
    update public.location_days set is_closed = false where id = d.id;
  end if;
end $$;

-- ---------- completing items ----------
-- p_photo: {"path","sha256","dhash","client_captured_at"} — set by the server upload route
create function public.complete_checklist_item(p_item uuid, p_value text default null, p_photo jsonb default null)
returns timestamptz language plpgsql security definer set search_path = public, app as $$
declare
  i public.checklist_run_items;
  r public.checklist_runs;
  v_ticket_status text;
  v_now timestamptz := now();
begin
  select * into i from public.checklist_run_items where id = p_item for update;
  if i.id is null then raise exception 'Checklist item not found'; end if;
  perform app.require_staff(i.location_id);
  if i.removed_at is not null then raise exception 'This item is no longer on the checklist'; end if;
  if i.completed_at is not null then raise exception 'Already checked off'; end if;
  if i.item_type = 'upsell_pitch' then raise exception 'Record the upsell pitch on the package screen'; end if;

  select * into r from public.checklist_runs where id = i.run_id;
  if r.ticket_id is not null then
    execute 'select status::text from public.car_tickets where id = $1' into v_ticket_status using r.ticket_id;
    if v_ticket_status is distinct from i.ticket_stage::text then
      raise exception 'This item can only be checked during the % step', i.ticket_stage;
    end if;
  elsif r.business_date <> app.today(r.location_id) then
    raise exception 'You can only check off today''s checklist';
  end if;

  if i.item_type = 'choice' then
    if p_value is null or not (i.options ? p_value) then raise exception 'Pick one of the options'; end if;
  end if;
  if i.photo_required and (p_photo is null or coalesce(p_photo ->> 'path', '') = '') then
    raise exception 'A photo is required for this item';
  end if;

  update public.checklist_run_items set
    completed_at = v_now,
    completed_by = auth.uid(),
    value = coalesce(p_value, value),
    photo_path = coalesce(p_photo ->> 'path', photo_path),
    photo_received_at = case when p_photo is not null then v_now else photo_received_at end,
    photo_sha256 = coalesce(p_photo ->> 'sha256', photo_sha256),
    photo_dhash = coalesce(p_photo ->> 'dhash', photo_dhash),
    photo_client_captured_at = coalesce((p_photo ->> 'client_captured_at')::timestamptz, photo_client_captured_at)
  where id = p_item;
  return v_now;
end $$;

-- ---------- owner: templates ----------
create function public.save_checklist_template(
  p_location uuid, p_id uuid, p_kind public.checklist_kind, p_name text, p_package_id uuid,
  p_active boolean, p_sort int
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare v_id uuid := p_id;
begin
  perform app.require_owner(p_location);
  if v_id is null then
    insert into public.checklist_templates (location_id, kind, name, package_id, active, sort)
    values (p_location, p_kind, trim(p_name), p_package_id, coalesce(p_active, true), coalesce(p_sort, 0))
    returning id into v_id;
  else
    update public.checklist_templates set name = trim(p_name), package_id = p_package_id,
      active = coalesce(p_active, active), sort = coalesce(p_sort, sort)
    where id = v_id and location_id = p_location;
  end if;
  return v_id;
end $$;

create function public.save_checklist_template_item(
  p_location uuid, p_id uuid, p_template_id uuid, p_label text, p_item_type public.checklist_item_type,
  p_options jsonb, p_photo_required boolean, p_due_anchor public.due_anchor, p_due_offset_min int,
  p_due_time time, p_ticket_stage public.ticket_stage, p_sort int, p_active boolean
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare v_id uuid := p_id; t public.checklist_templates;
begin
  perform app.require_owner(p_location);
  select * into t from public.checklist_templates where id = p_template_id and location_id = p_location;
  if t.id is null then raise exception 'Template not found'; end if;
  if coalesce(trim(p_label), '') = '' then raise exception 'Label is required'; end if;
  if p_item_type = 'choice' and (p_options is null or jsonb_array_length(p_options) < 2) then
    raise exception 'A choice item needs at least two options';
  end if;
  if t.kind <> 'ticket' and p_due_anchor is null then raise exception 'Shift items need a due time'; end if;
  if t.kind = 'ticket' and p_ticket_stage is null then raise exception 'Car items need a step'; end if;

  if v_id is null then
    insert into public.checklist_template_items (location_id, template_id, label, item_type, options, photo_required,
      due_anchor, due_offset_min, due_time, ticket_stage, sort, active)
    values (p_location, p_template_id, trim(p_label), coalesce(p_item_type, 'check'), p_options,
      coalesce(p_photo_required, false), p_due_anchor, p_due_offset_min, p_due_time, p_ticket_stage,
      coalesce(p_sort, 0), coalesce(p_active, true))
    returning id into v_id;
  else
    update public.checklist_template_items set label = trim(p_label), item_type = coalesce(p_item_type, item_type),
      options = p_options, photo_required = coalesce(p_photo_required, photo_required), due_anchor = p_due_anchor,
      due_offset_min = p_due_offset_min, due_time = p_due_time, ticket_stage = p_ticket_stage,
      sort = coalesce(p_sort, sort), active = coalesce(p_active, active)
    where id = v_id and template_id = p_template_id;
  end if;
  return v_id;
end $$;
