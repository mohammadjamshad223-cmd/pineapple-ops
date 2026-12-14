-- =====================================================================
-- Catalog (packages, add-ons, memberships), discounts, members, photo slots
-- =====================================================================

create type public.vehicle_class as enum ('sedan', 'mid_suv', 'minivan', 'truck_large_suv');
create type public.catalog_kind as enum ('package', 'addon', 'membership');

create table public.catalog_items (
  id                  uuid primary key default gen_random_uuid(),
  location_id         uuid not null references public.locations (id),
  kind                public.catalog_kind not null,
  code                text not null,
  name                text not null,
  description         text,
  sort                int not null default 0,
  active              boolean not null default true,
  -- Wreckers / Dualies / Sprinters surcharge (packages: $4.99)
  heavy_surcharge     numeric(10, 2) not null default 0,
  -- Member discount on this item, % (Starter/Exterior = 100, upgrades = 30)
  member_discount_pct numeric(5, 2) not null default 0 check (member_discount_pct between 0 and 100),
  -- Minimum believable minutes on a car for this package (used by Phase 2 flags)
  min_minutes         int,
  created_at          timestamptz not null default now(),
  unique (location_id, code)
);

create table public.catalog_prices (
  id              uuid primary key default gen_random_uuid(),
  location_id     uuid not null references public.locations (id),
  catalog_item_id uuid not null references public.catalog_items (id),
  vehicle_class   public.vehicle_class not null,
  price           numeric(10, 2) not null check (price >= 0),
  unique (catalog_item_id, vehicle_class)
);

create type public.discount_kind as enum ('amount', 'percent');
create table public.discounts (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  name        text not null,
  kind        public.discount_kind not null,
  value       numeric(10, 2) not null check (value > 0),
  active      boolean not null default true,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.members (
  id            uuid primary key default gen_random_uuid(),
  location_id   uuid not null references public.locations (id),
  full_name     text not null,
  phone         text,
  plate         text,
  vehicle       text,
  tier          public.vehicle_class not null,
  active        boolean not null default true,
  joined_on     date not null,
  created_at    timestamptz not null default now(),
  created_by    uuid references public.profiles (id)
);
create index members_plate_idx on public.members (location_id, upper(plate));

-- Required photo angles (same set used for BEFORE and AFTER).
create table public.photo_slots (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  code        text not null,
  label       text not null,
  hint        text,
  grp         text not null,            -- Exterior | Interior | Trunk | ...
  sort        int not null default 0,
  active      boolean not null default true,
  unique (location_id, code)
);

select app.protect_table('public.catalog_items');
select app.protect_table('public.catalog_prices');
select app.protect_table('public.discounts');
select app.protect_table('public.members');
select app.protect_table('public.photo_slots');

create policy catalog_items_read on public.catalog_items for select to authenticated using (app.has_location_access(location_id));
create policy catalog_prices_read on public.catalog_prices for select to authenticated using (app.has_location_access(location_id));
create policy discounts_read on public.discounts for select to authenticated using (app.has_location_access(location_id));
create policy members_read on public.members for select to authenticated using (app.has_location_access(location_id));
create policy photo_slots_read on public.photo_slots for select to authenticated using (app.has_location_access(location_id));

-- ---------- owner: catalog ----------
-- p_prices: {"sedan": 34.99, "mid_suv": 44.99, "minivan": 54.99, "truck_large_suv": 54.99}
create function public.save_catalog_item(
  p_location uuid, p_id uuid, p_kind public.catalog_kind, p_name text, p_description text,
  p_sort int, p_active boolean, p_heavy_surcharge numeric, p_member_discount_pct numeric,
  p_min_minutes int, p_prices jsonb
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare
  v_id uuid := p_id;
  v_code text;
  k text;
begin
  perform app.require_owner(p_location);
  if coalesce(trim(p_name), '') = '' then raise exception 'Name is required'; end if;
  if v_id is null then
    v_code := lower(regexp_replace(trim(p_name), '[^a-zA-Z0-9]+', '_', 'g'));
    if exists (select 1 from public.catalog_items where location_id = p_location and code = v_code) then
      v_code := v_code || '_' || substr(gen_random_uuid()::text, 1, 4);
    end if;
    insert into public.catalog_items (location_id, kind, code, name, description, sort, active,
                                      heavy_surcharge, member_discount_pct, min_minutes)
    values (p_location, p_kind, v_code, trim(p_name), nullif(trim(p_description), ''), coalesce(p_sort, 0),
            coalesce(p_active, true), coalesce(p_heavy_surcharge, 0), coalesce(p_member_discount_pct, 0), p_min_minutes)
    returning id into v_id;
  else
    update public.catalog_items set name = trim(p_name), description = nullif(trim(p_description), ''),
      sort = coalesce(p_sort, sort), active = coalesce(p_active, active),
      heavy_surcharge = coalesce(p_heavy_surcharge, heavy_surcharge),
      member_discount_pct = coalesce(p_member_discount_pct, member_discount_pct),
      min_minutes = p_min_minutes
    where id = v_id and location_id = p_location;
    if not found then raise exception 'Item not found'; end if;
  end if;

  for k in select jsonb_object_keys(coalesce(p_prices, '{}'::jsonb)) loop
    if p_prices ->> k is null or p_prices ->> k = '' then continue; end if;
    insert into public.catalog_prices (location_id, catalog_item_id, vehicle_class, price)
    values (p_location, v_id, k::public.vehicle_class, (p_prices ->> k)::numeric)
    on conflict (catalog_item_id, vehicle_class) do update set price = excluded.price;
  end loop;
  return v_id;
end $$;

create function public.save_discount(
  p_location uuid, p_id uuid, p_name text, p_kind public.discount_kind, p_value numeric, p_active boolean
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare v_id uuid := p_id;
begin
  perform app.require_owner(p_location);
  if v_id is null then
    insert into public.discounts (location_id, name, kind, value, active)
    values (p_location, trim(p_name), p_kind, p_value, coalesce(p_active, true)) returning id into v_id;
  else
    update public.discounts set name = trim(p_name), kind = p_kind, value = p_value, active = coalesce(p_active, active)
    where id = v_id and location_id = p_location;
  end if;
  return v_id;
end $$;

create function public.save_photo_slot(
  p_location uuid, p_id uuid, p_label text, p_hint text, p_grp text, p_sort int, p_active boolean
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare v_id uuid := p_id;
begin
  perform app.require_owner(p_location);
  if v_id is null then
    insert into public.photo_slots (location_id, code, label, hint, grp, sort, active)
    values (p_location, lower(regexp_replace(trim(p_label), '[^a-zA-Z0-9]+', '_', 'g')) || '_' || substr(gen_random_uuid()::text, 1, 4),
            trim(p_label), nullif(trim(p_hint), ''), trim(p_grp), coalesce(p_sort, 0), coalesce(p_active, true))
    returning id into v_id;
  else
    update public.photo_slots set label = trim(p_label), hint = nullif(trim(p_hint), ''), grp = trim(p_grp),
      sort = coalesce(p_sort, sort), active = coalesce(p_active, active)
    where id = v_id and location_id = p_location;
  end if;
  return v_id;
end $$;

-- ---------- members (MOD + owner) ----------
create function public.save_member(
  p_location uuid, p_id uuid, p_full_name text, p_phone text, p_plate text, p_vehicle text,
  p_tier public.vehicle_class, p_active boolean
) returns uuid language plpgsql security definer set search_path = public, app as $$
declare v_id uuid := p_id;
begin
  perform app.require_staff(p_location);
  if coalesce(trim(p_full_name), '') = '' then raise exception 'Member name is required'; end if;
  if v_id is null then
    insert into public.members (location_id, full_name, phone, plate, vehicle, tier, active, joined_on, created_by)
    values (p_location, trim(p_full_name), nullif(trim(p_phone), ''), nullif(upper(trim(p_plate)), ''),
            nullif(trim(p_vehicle), ''), p_tier, coalesce(p_active, true), app.today(p_location), auth.uid())
    returning id into v_id;
  else
    update public.members set full_name = trim(p_full_name), phone = nullif(trim(p_phone), ''),
      plate = nullif(upper(trim(p_plate)), ''), vehicle = nullif(trim(p_vehicle), ''), tier = p_tier,
      active = coalesce(p_active, active)
    where id = v_id and location_id = p_location;
  end if;
  return v_id;
end $$;
