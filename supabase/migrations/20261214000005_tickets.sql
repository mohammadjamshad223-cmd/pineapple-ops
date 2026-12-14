-- =====================================================================
-- Car tickets: vehicle -> BEFORE photos -> package/upsell -> quality
-- checklist -> AFTER photos -> review request / payment -> closed
-- The server enforces the order; no step can be skipped.
-- =====================================================================

create type public.ticket_status as enum ('before_photos', 'package', 'service', 'after_photos', 'closing', 'closed', 'void');
create type public.photo_phase as enum ('before', 'after');
create type public.line_kind as enum ('package', 'addon', 'membership', 'discount');
create type public.payment_method as enum ('cash', 'card', 'none');

create table public.car_tickets (
  id               uuid primary key default gen_random_uuid(),
  location_id      uuid not null references public.locations (id),
  business_date    date not null,
  ticket_no        int not null,
  status           public.ticket_status not null default 'before_photos',
  status_changed_at timestamptz not null default now(),
  vehicle_class    public.vehicle_class not null,
  heavy            boolean not null default false,   -- wrecker / dually / sprinter
  make             text not null,
  model            text not null,
  color            text not null,
  plate            text,
  customer_name    text,
  customer_phone   text,
  member_id        uuid references public.members (id),
  subtotal         numeric(10, 2) not null default 0,
  discount_total   numeric(10, 2) not null default 0,
  total            numeric(10, 2) not null default 0,
  payment_method   public.payment_method,
  opened_at        timestamptz not null default now(),
  opened_by        uuid references public.profiles (id),
  closed_at        timestamptz,
  closed_by        uuid references public.profiles (id),
  duration_seconds int generated always as (extract(epoch from (closed_at - opened_at))::int) stored,
  voided_at        timestamptz,
  voided_by        uuid references public.profiles (id),
  void_reason      text,
  void_from_status public.ticket_status,
  created_at       timestamptz not null default now(),
  unique (location_id, business_date, ticket_no)
);
create index car_tickets_day_idx on public.car_tickets (location_id, business_date);
create index car_tickets_open_idx on public.car_tickets (location_id, status) where status not in ('closed', 'void');

alter table public.checklist_runs add constraint checklist_runs_ticket_fk
  foreign key (ticket_id) references public.car_tickets (id);
alter table public.checklist_run_items add constraint checklist_run_items_ticket_fk
  foreign key (ticket_id) references public.car_tickets (id);

create table public.ticket_line_items (
  id               uuid primary key default gen_random_uuid(),
  location_id      uuid not null references public.locations (id),
  ticket_id        uuid not null references public.car_tickets (id),
  kind             public.line_kind not null,
  catalog_item_id  uuid references public.catalog_items (id),
  discount_id      uuid references public.discounts (id),
  name             text not null,
  list_price       numeric(10, 2) not null default 0,
  member_discount_pct numeric(5, 2) not null default 0,
  amount           numeric(10, 2) not null default 0,  -- what the customer pays for this line (discount lines: amount taken off)
  is_upsell        boolean not null default false,
  reason           text,                                -- required for discounts
  added_at         timestamptz not null default now(),
  added_by         uuid references public.profiles (id),
  added_at_status  public.ticket_status,
  removed_at       timestamptz,
  removed_by       uuid references public.profiles (id),
  removed_reason   text
);
create index ticket_line_items_ticket_idx on public.ticket_line_items (ticket_id);

create table public.ticket_upsell_pitches (
  id               uuid primary key default gen_random_uuid(),
  location_id      uuid not null references public.locations (id),
  ticket_id        uuid not null references public.car_tickets (id),
  catalog_item_id  uuid references public.catalog_items (id),
  item_name        text not null,
  accepted         boolean not null,
  line_item_id     uuid references public.ticket_line_items (id),
  recorded_at      timestamptz not null default now(),
  recorded_by      uuid references public.profiles (id)
);
create index ticket_upsell_pitches_ticket_idx on public.ticket_upsell_pitches (ticket_id);

-- Everyone clocked in when the ticket opened and when it closed.
create table public.ticket_crew (
  id           uuid primary key default gen_random_uuid(),
  location_id  uuid not null references public.locations (id),
  ticket_id    uuid not null references public.car_tickets (id),
  employee_id  uuid not null references public.employees (id),
  event        text not null check (event in ('open', 'close')),
  recorded_at  timestamptz not null default now(),
  unique (ticket_id, employee_id, event)
);

create table public.ticket_photos (
  id                 uuid primary key default gen_random_uuid(),
  location_id        uuid not null references public.locations (id),
  ticket_id          uuid not null references public.car_tickets (id),
  phase              public.photo_phase not null,
  slot_id            uuid not null references public.photo_slots (id),
  storage_path       text not null,
  received_at        timestamptz not null default now(),   -- SERVER time the photo arrived
  client_captured_at timestamptz,                          -- phone clock, for comparison only
  bytes              int,
  width              int,
  height             int,
  sha256             text,
  dhash              text,                                  -- perceptual fingerprint (reused-photo detection)
  taken_by           uuid references public.profiles (id),
  superseded_at      timestamptz,                           -- set when retaken
  file_deleted_at    timestamptz                            -- photo file removed after 7 days; this record stays
);
create unique index ticket_photos_current on public.ticket_photos (ticket_id, phase, slot_id) where superseded_at is null;
create index ticket_photos_received_idx on public.ticket_photos (location_id, received_at);
create index ticket_photos_dhash_idx on public.ticket_photos (dhash);

select app.protect_table('public.car_tickets');
select app.protect_table('public.ticket_line_items');
select app.protect_table('public.ticket_upsell_pitches');
select app.protect_table('public.ticket_crew');
select app.protect_table('public.ticket_photos');

create policy car_tickets_read on public.car_tickets for select to authenticated using (app.has_location_access(location_id));
create policy ticket_line_items_read on public.ticket_line_items for select to authenticated using (app.has_location_access(location_id));
create policy ticket_upsell_pitches_read on public.ticket_upsell_pitches for select to authenticated using (app.has_location_access(location_id));
create policy ticket_crew_read on public.ticket_crew for select to authenticated using (app.has_location_access(location_id));
create policy ticket_photos_read on public.ticket_photos for select to authenticated using (app.has_location_access(location_id));

-- ---------- helpers ----------
create function app.ticket_for_update(p_ticket uuid) returns public.car_tickets
language plpgsql security definer set search_path = public, app as $$
declare t public.car_tickets;
begin
  select * into t from public.car_tickets where id = p_ticket for update;
  if t.id is null then raise exception 'Ticket not found'; end if;
  perform app.require_staff(t.location_id);
  return t;
end $$;

create function app.require_status(t public.car_tickets, p_allowed public.ticket_status[]) returns void
language plpgsql as $$
begin
  if not (t.status = any (p_allowed)) then
    raise exception 'Ticket #% is at the "%" step; that action is not allowed now', t.ticket_no, t.status;
  end if;
end $$;

create function app.record_crew(t public.car_tickets, p_event text) returns void
language sql security definer set search_path = public as $$
  insert into public.ticket_crew (location_id, ticket_id, employee_id, event)
  select t.location_id, t.id, te.employee_id, p_event
  from public.time_entries te
  where te.location_id = t.location_id and te.clock_out_at is null and te.voided_at is null
  on conflict do nothing;
$$;

create function app.item_price(p_item uuid, p_class public.vehicle_class) returns numeric
language sql stable security definer set search_path = public as $$
  select price from public.catalog_prices where catalog_item_id = p_item and vehicle_class = p_class
$$;

-- Recalculate every line + totals. Never touches closed/void tickets.
create function app.reprice_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare
  t public.car_tickets;
  v_member boolean;
  v_subtotal numeric;
  v_disc numeric := 0;
  d record;
begin
  select * into t from public.car_tickets where id = p_ticket;
  if t.status in ('closed', 'void') then return; end if;

  v_member := t.member_id is not null or exists (
    select 1 from public.ticket_line_items where ticket_id = p_ticket and kind = 'membership' and removed_at is null);

  update public.ticket_line_items li set
    list_price = coalesce(app.item_price(ci.id, t.vehicle_class), 0)
                 + case when t.heavy and li.kind <> 'membership' then ci.heavy_surcharge else 0 end,
    member_discount_pct = case
      when li.kind = 'membership' or not v_member then 0
      -- "FREE Deluxe wash on signup"
      when ci.code = 'deluxe' and exists (select 1 from public.ticket_line_items m where m.ticket_id = p_ticket
                                          and m.kind = 'membership' and m.removed_at is null) then 100
      else ci.member_discount_pct end
  from public.catalog_items ci
  where li.ticket_id = p_ticket and li.catalog_item_id = ci.id and li.removed_at is null and li.kind <> 'discount';

  update public.ticket_line_items set amount = round(list_price * (1 - member_discount_pct / 100), 2)
  where ticket_id = p_ticket and removed_at is null and kind <> 'discount';

  select coalesce(sum(amount), 0) into v_subtotal from public.ticket_line_items
  where ticket_id = p_ticket and removed_at is null and kind <> 'discount';

  for d in select li.id, li.list_price, li.discount_id, dc.kind as dkind, dc.value
           from public.ticket_line_items li left join public.discounts dc on dc.id = li.discount_id
           where li.ticket_id = p_ticket and li.removed_at is null and li.kind = 'discount'
  loop
    update public.ticket_line_items set amount = least(v_subtotal - v_disc,
      case when d.dkind = 'percent' then round(v_subtotal * d.value / 100, 2)
           when d.dkind = 'amount' then d.value
           else d.list_price end)
    where id = d.id;
    v_disc := v_disc + (select amount from public.ticket_line_items where id = d.id);
  end loop;

  update public.car_tickets set subtotal = v_subtotal, discount_total = v_disc, total = v_subtotal - v_disc
  where id = p_ticket and (subtotal, discount_total, total) is distinct from (v_subtotal, v_disc, v_subtotal - v_disc);
end $$;

-- Add a template's items to the ticket's checklist run.
create function app.add_ticket_template_items(p_run uuid, p_ticket uuid, p_location uuid, p_template uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.checklist_run_items (location_id, run_id, ticket_id, template_item_id, label, item_type,
                                          options, photo_required, ticket_stage, sort)
  select p_location, p_run, p_ticket, ti.id, ti.label, ti.item_type, ti.options, ti.photo_required,
         ti.ticket_stage, ti.sort + coalesce((select sort from public.checklist_templates where id = p_template), 0) * 1000
  from public.checklist_template_items ti
  where ti.template_id = p_template and ti.active;
$$;

create function app.ticket_run(p_ticket uuid) returns uuid language sql stable as $$
  select id from public.checklist_runs where ticket_id = p_ticket limit 1
$$;

-- ---------- open ----------
create function public.open_ticket(
  p_location uuid, p_vehicle_class public.vehicle_class, p_heavy boolean,
  p_make text, p_model text, p_color text, p_plate text,
  p_customer_name text, p_customer_phone text, p_member_id uuid
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare
  d public.location_days;
  t public.car_tickets;
  v_no int;
  v_run uuid;
  tpl record;
begin
  perform app.require_staff(p_location);
  if coalesce(trim(p_make), '') = '' or coalesce(trim(p_model), '') = '' or coalesce(trim(p_color), '') = '' then
    raise exception 'Make, model and color are required';
  end if;
  d := app.ensure_day_internal(p_location, app.today(p_location));
  if d.is_closed then raise exception 'The location is marked CLOSED today. Ask the owner to reopen it.'; end if;
  if p_member_id is not null and not exists (select 1 from public.members where id = p_member_id
                                              and location_id = p_location and active) then
    raise exception 'Member not found or inactive';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_location::text || d.business_date::text));
  select coalesce(max(ticket_no), 0) + 1 into v_no from public.car_tickets
  where location_id = p_location and business_date = d.business_date;

  insert into public.car_tickets (location_id, business_date, ticket_no, vehicle_class, heavy, make, model, color,
                                  plate, customer_name, customer_phone, member_id, opened_by)
  values (p_location, d.business_date, v_no, p_vehicle_class, coalesce(p_heavy, false), trim(p_make), trim(p_model),
          trim(p_color), nullif(upper(trim(p_plate)), ''), nullif(trim(p_customer_name), ''),
          nullif(trim(p_customer_phone), ''), p_member_id, auth.uid())
  returning * into t;

  perform app.record_crew(t, 'open');

  -- Every-car checklist (upsell pitch, review request, walkaround...)
  insert into public.checklist_runs (location_id, business_date, kind, template_id, name, ticket_id)
  select p_location, d.business_date, 'ticket', ct.id, 'Car #' || v_no, t.id
  from public.checklist_templates ct
  where ct.location_id = p_location and ct.kind = 'ticket' and ct.package_id is null and ct.active
  order by ct.sort limit 1
  returning id into v_run;
  if v_run is null then
    raise exception 'No "every car" checklist template is set up. Owner: add one in Settings > Checklists.';
  end if;
  for tpl in select id from public.checklist_templates
             where location_id = p_location and kind = 'ticket' and package_id is null and active order by sort
  loop
    perform app.add_ticket_template_items(v_run, t.id, p_location, tpl.id);
  end loop;
  return t.id;
end $$;

-- Vehicle details can be corrected until the car is closed (logged).
create function public.update_ticket_vehicle(
  p_ticket uuid, p_vehicle_class public.vehicle_class, p_heavy boolean, p_make text, p_model text, p_color text,
  p_plate text, p_customer_name text, p_customer_phone text
) returns void language plpgsql security definer set search_path = public, app as $$
declare t public.car_tickets;
begin
  t := app.ticket_for_update(p_ticket);
  perform app.require_status(t, array['before_photos', 'package', 'service', 'after_photos', 'closing']::public.ticket_status[]);
  update public.car_tickets set vehicle_class = p_vehicle_class, heavy = coalesce(p_heavy, false),
    make = trim(p_make), model = trim(p_model), color = trim(p_color), plate = nullif(upper(trim(p_plate)), ''),
    customer_name = nullif(trim(p_customer_name), ''), customer_phone = nullif(trim(p_customer_phone), '')
  where id = p_ticket;
  perform app.reprice_ticket(p_ticket);
end $$;

-- ---------- photos ----------
-- Called by the server upload route after the image is stored.
-- p_photo: {"path","bytes","width","height","sha256","dhash","client_captured_at"}
create function public.record_ticket_photo(p_ticket uuid, p_phase public.photo_phase, p_slot uuid, p_photo jsonb)
returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  t public.car_tickets;
  v_id uuid;
  v_now timestamptz := now();
begin
  t := app.ticket_for_update(p_ticket);
  if p_phase = 'before' then
    perform app.require_status(t, array['before_photos']::public.ticket_status[]);
  else
    perform app.require_status(t, array['after_photos']::public.ticket_status[]);
  end if;
  if not exists (select 1 from public.photo_slots where id = p_slot and location_id = t.location_id and active) then
    raise exception 'Unknown photo angle';
  end if;
  if coalesce(p_photo ->> 'path', '') = '' then raise exception 'Photo is missing'; end if;

  update public.ticket_photos set superseded_at = v_now
  where ticket_id = p_ticket and phase = p_phase and slot_id = p_slot and superseded_at is null;

  insert into public.ticket_photos (location_id, ticket_id, phase, slot_id, storage_path, received_at,
    client_captured_at, bytes, width, height, sha256, dhash, taken_by)
  values (t.location_id, p_ticket, p_phase, p_slot, p_photo ->> 'path', v_now,
    (p_photo ->> 'client_captured_at')::timestamptz, (p_photo ->> 'bytes')::int, (p_photo ->> 'width')::int,
    (p_photo ->> 'height')::int, p_photo ->> 'sha256', p_photo ->> 'dhash', auth.uid())
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'received_at', v_now);
end $$;

create function app.missing_photos(t public.car_tickets, p_phase public.photo_phase) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.photo_slots s
  where s.location_id = t.location_id and s.active
    and not exists (select 1 from public.ticket_photos p where p.ticket_id = t.id and p.phase = p_phase
                    and p.slot_id = s.id and p.superseded_at is null)
$$;

create function app.open_stage_items(t public.car_tickets, p_stage public.ticket_stage) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.checklist_run_items
  where ticket_id = t.id and ticket_stage = p_stage and removed_at is null and completed_at is null
$$;

-- ---------- package / add-ons / member ----------
create function public.set_ticket_package(p_ticket uuid, p_package uuid, p_is_upsell boolean default false)
returns void language plpgsql security definer set search_path = public, app as $$
declare
  t public.car_tickets;
  ci public.catalog_items;
  v_old record;
  v_run uuid;
  tpl record;
begin
  t := app.ticket_for_update(p_ticket);
  perform app.require_status(t, array['package', 'service']::public.ticket_status[]);
  select * into ci from public.catalog_items where id = p_package and location_id = t.location_id and kind = 'package' and active;
  if ci.id is null then raise exception 'Package not found'; end if;

  select * into v_old from public.ticket_line_items where ticket_id = p_ticket and kind = 'package' and removed_at is null;
  if v_old.id is not null and v_old.catalog_item_id = p_package then return; end if;

  v_run := app.ticket_run(p_ticket);
  if v_old.id is not null then
    update public.ticket_line_items set removed_at = now(), removed_by = auth.uid(), removed_reason = 'Package changed'
    where id = v_old.id;
    -- Drop unfinished items that came from the old package's checklist (finished ones stay on record)
    update public.checklist_run_items ri set removed_at = now()
    from public.checklist_template_items ti join public.checklist_templates ct on ct.id = ti.template_id
    where ri.ticket_id = p_ticket and ri.template_item_id = ti.id and ct.package_id = v_old.catalog_item_id
      and ri.completed_at is null and ri.removed_at is null;
  end if;

  insert into public.ticket_line_items (location_id, ticket_id, kind, catalog_item_id, name, is_upsell, added_by, added_at_status)
  values (t.location_id, p_ticket, 'package', p_package, ci.name,
          coalesce(p_is_upsell, false) or t.status = 'service', auth.uid(), t.status);

  for tpl in select id from public.checklist_templates
             where location_id = t.location_id and kind = 'ticket' and package_id = p_package and active order by sort
  loop
    perform app.add_ticket_template_items(v_run, p_ticket, t.location_id, tpl.id);
  end loop;
  perform app.reprice_ticket(p_ticket);
end $$;

create function public.add_ticket_item(p_ticket uuid, p_item uuid, p_is_upsell boolean default false)
returns uuid language plpgsql security definer set search_path = public, app as $$
declare t public.car_tickets; ci public.catalog_items; v_id uuid;
begin
  t := app.ticket_for_update(p_ticket);
  perform app.require_status(t, array['package', 'service', 'after_photos', 'closing']::public.ticket_status[]);
  select * into ci from public.catalog_items where id = p_item and location_id = t.location_id
    and kind in ('addon', 'membership') and active;
  if ci.id is null then raise exception 'Item not found'; end if;
  if ci.kind = 'membership' then
    if t.member_id is not null then raise exception 'This customer is already a member'; end if;
    if exists (select 1 from public.ticket_line_items where ticket_id = p_ticket and kind = 'membership' and removed_at is null) then
      raise exception 'A membership is already on this ticket';
    end if;
  end if;
  insert into public.ticket_line_items (location_id, ticket_id, kind, catalog_item_id, name, is_upsell, added_by, added_at_status)
  values (t.location_id, p_ticket, ci.kind::text::public.line_kind, p_item, ci.name, coalesce(p_is_upsell, false), auth.uid(), t.status)
  returning id into v_id;
  perform app.reprice_ticket(p_ticket);
  return v_id;
end $$;

create function public.remove_ticket_item(p_line uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, app as $$
declare li public.ticket_line_items; t public.car_tickets;
begin
  select * into li from public.ticket_line_items where id = p_line;
  if li.id is null then raise exception 'Line not found'; end if;
  t := app.ticket_for_update(li.ticket_id);
  perform app.require_status(t, array['package', 'service', 'after_photos', 'closing']::public.ticket_status[]);
  if li.kind = 'package' then raise exception 'Pick a different package instead of removing it'; end if;
  if li.removed_at is not null then return; end if;
  perform app.set_reason(coalesce(nullif(trim(p_reason), ''), 'Removed'));
  update public.ticket_line_items set removed_at = now(), removed_by = auth.uid(),
    removed_reason = coalesce(nullif(trim(p_reason), ''), 'Removed')
  where id = p_line;
  perform app.reprice_ticket(li.ticket_id);
end $$;

create function public.set_ticket_member(p_ticket uuid, p_member uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare t public.car_tickets;
begin
  t := app.ticket_for_update(p_ticket);
  perform app.require_status(t, array['before_photos', 'package', 'service', 'after_photos', 'closing']::public.ticket_status[]);
  if p_member is not null and not exists (select 1 from public.members where id = p_member
                                          and location_id = t.location_id and active) then
    raise exception 'Member not found or inactive';
  end if;
  update public.car_tickets set member_id = p_member where id = p_ticket;
  perform app.reprice_ticket(p_ticket);
end $$;

-- ---------- upsell pitches ----------
create function app.complete_pitch_item(p_ticket uuid, p_value text) returns void
language sql security definer set search_path = public as $$
  update public.checklist_run_items set completed_at = now(), completed_by = auth.uid(), value = p_value
  where ticket_id = p_ticket and item_type = 'upsell_pitch' and completed_at is null and removed_at is null;
$$;

create function public.record_upsell_pitch(p_ticket uuid, p_item uuid, p_accepted boolean)
returns uuid language plpgsql security definer set search_path = public, app as $$
declare
  t public.car_tickets;
  ci public.catalog_items;
  v_line uuid;
  v_id uuid;
begin
  t := app.ticket_for_update(p_ticket);
  perform app.require_status(t, array['package', 'service', 'after_photos', 'closing']::public.ticket_status[]);
  select * into ci from public.catalog_items where id = p_item and location_id = t.location_id and active;
  if ci.id is null then raise exception 'Item not found'; end if;

  if p_accepted then
    if ci.kind = 'package' then
      perform public.set_ticket_package(p_ticket, p_item, true);
      select id into v_line from public.ticket_line_items where ticket_id = p_ticket and kind = 'package' and removed_at is null;
    else
      v_line := public.add_ticket_item(p_ticket, p_item, true);
    end if;
  end if;

  insert into public.ticket_upsell_pitches (location_id, ticket_id, catalog_item_id, item_name, accepted, line_item_id, recorded_by)
  values (t.location_id, p_ticket, p_item, ci.name, p_accepted, v_line, auth.uid())
  returning id into v_id;

  perform app.complete_pitch_item(p_ticket, case when p_accepted then 'Pitched: ' || ci.name || ' (SOLD)'
                                                 else 'Pitched: ' || ci.name || ' (declined)' end);
  return v_id;
end $$;

create function public.record_no_pitch(p_ticket uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, app as $$
declare t public.car_tickets;
begin
  t := app.ticket_for_update(p_ticket);
  perform app.require_status(t, array['package', 'service', 'after_photos', 'closing']::public.ticket_status[]);
  if coalesce(trim(p_reason), '') = '' then raise exception 'Say why no upsell was pitched'; end if;
  perform app.complete_pitch_item(p_ticket, 'No pitch: ' || trim(p_reason));
end $$;

-- ---------- discounts ----------
-- One discount per ticket (a new one replaces the old). Reason always required.
create function public.apply_ticket_discount(p_ticket uuid, p_discount uuid, p_custom_amount numeric, p_reason text)
returns void language plpgsql security definer set search_path = public, app as $$
declare t public.car_tickets; dc public.discounts;
begin
  t := app.ticket_for_update(p_ticket);
  perform app.require_status(t, array['package', 'service', 'after_photos', 'closing']::public.ticket_status[]);
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required for every discount'; end if;
  if p_discount is null and coalesce(p_custom_amount, 0) <= 0 then raise exception 'Pick a discount or enter an amount'; end if;
  if p_discount is not null then
    select * into dc from public.discounts where id = p_discount and location_id = t.location_id and active;
    if dc.id is null then raise exception 'Discount not found'; end if;
  end if;

  perform app.set_reason(trim(p_reason));
  update public.ticket_line_items set removed_at = now(), removed_by = auth.uid(), removed_reason = 'Replaced'
  where ticket_id = p_ticket and kind = 'discount' and removed_at is null;

  insert into public.ticket_line_items (location_id, ticket_id, kind, discount_id, name, list_price, reason, added_by, added_at_status)
  values (t.location_id, p_ticket, 'discount', p_discount,
          coalesce(dc.name, 'Custom discount'), coalesce(p_custom_amount, 0), trim(p_reason), auth.uid(), t.status);
  perform app.reprice_ticket(p_ticket);
end $$;

-- ---------- step changes ----------
create function public.advance_ticket(p_ticket uuid) returns public.ticket_status
language plpgsql security definer set search_path = public, app as $$
declare
  t public.car_tickets;
  v_missing int;
  v_next public.ticket_status;
begin
  t := app.ticket_for_update(p_ticket);
  case t.status
    when 'before_photos' then
      v_missing := app.missing_photos(t, 'before');
      if v_missing > 0 then raise exception '% BEFORE photo(s) still needed', v_missing; end if;
      v_next := 'package';
    when 'package' then
      if not exists (select 1 from public.ticket_line_items where ticket_id = p_ticket and kind = 'package' and removed_at is null) then
        raise exception 'Pick a package first';
      end if;
      v_missing := app.open_stage_items(t, 'package');
      if v_missing > 0 then raise exception 'Record the upsell pitch first'; end if;
      v_next := 'service';
    when 'service' then
      v_missing := app.open_stage_items(t, 'service');
      if v_missing > 0 then raise exception '% quality checklist item(s) not checked', v_missing; end if;
      v_next := 'after_photos';
    when 'after_photos' then
      v_missing := app.missing_photos(t, 'after');
      if v_missing > 0 then raise exception '% AFTER photo(s) still needed', v_missing; end if;
      v_next := 'closing';
    else
      raise exception 'Ticket #% cannot move forward from "%"', t.ticket_no, t.status;
  end case;
  update public.car_tickets set status = v_next, status_changed_at = now() where id = p_ticket;
  return v_next;
end $$;

create function public.close_ticket(p_ticket uuid, p_payment public.payment_method) returns void
language plpgsql security definer set search_path = public, app as $$
declare
  t public.car_tickets;
  v_missing int;
  v_member uuid;
  v_tier public.vehicle_class;
begin
  t := app.ticket_for_update(p_ticket);
  perform app.require_status(t, array['closing']::public.ticket_status[]);
  v_missing := app.open_stage_items(t, 'closing');
  if v_missing > 0 then raise exception '% closing item(s) not done (review request, walkaround...)', v_missing; end if;
  perform app.reprice_ticket(p_ticket);
  select * into t from public.car_tickets where id = p_ticket;

  if t.total > 0 and p_payment not in ('cash', 'card') then raise exception 'Choose Cash or Card'; end if;
  if t.total = 0 and p_payment is null then p_payment := 'none'; end if;

  -- New membership sold on this ticket -> create the member record
  if t.member_id is null and exists (select 1 from public.ticket_line_items where ticket_id = p_ticket
                                     and kind = 'membership' and removed_at is null) then
    if t.customer_name is null then raise exception 'Enter the customer name for the new membership'; end if;
    v_tier := case t.vehicle_class when 'minivan' then 'truck_large_suv' else t.vehicle_class end;
    insert into public.members (location_id, full_name, phone, plate, vehicle, tier, joined_on, created_by)
    values (t.location_id, t.customer_name, t.customer_phone, t.plate, t.color || ' ' || t.make || ' ' || t.model,
            v_tier, t.business_date, auth.uid())
    returning id into v_member;
    update public.car_tickets set member_id = v_member where id = p_ticket;
  end if;

  perform app.record_crew(t, 'close');
  update public.car_tickets set status = 'closed', status_changed_at = now(), closed_at = now(),
    closed_by = auth.uid(), payment_method = p_payment
  where id = p_ticket;
end $$;

-- MOD can void an open ticket; only the owner can void a closed one. Reason required.
create function public.void_ticket(p_ticket uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, app as $$
declare t public.car_tickets;
begin
  t := app.ticket_for_update(p_ticket);
  if t.status = 'void' then return; end if;
  if t.status = 'closed' then perform app.require_owner(t.location_id); end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required to void a ticket'; end if;
  perform app.set_reason(trim(p_reason));
  update public.car_tickets set void_from_status = status, status = 'void', status_changed_at = now(),
    voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
  where id = p_ticket;
end $$;
