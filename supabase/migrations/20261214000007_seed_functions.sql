-- =====================================================================
-- Setup + sample data generators (service role only; run by `npm run seed`)
-- =====================================================================

-- Base configuration for a location: menu, photo angles, discounts, checklists.
-- Idempotent: does nothing if the location already has a catalog.
create function app.seed_base(p_location uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare
  v_pkg record;
  v_id uuid;
  v_tpl uuid;
  v_sort int;
  v_item text;
begin
  if exists (select 1 from public.catalog_items where location_id = p_location) then return; end if;
  perform set_config('app.actor', 'setup', true);

  -- ---------- photo angles (2 exterior, 2 interior, 1 trunk) ----------
  insert into public.photo_slots (location_id, code, label, hint, grp, sort) values
    (p_location, 'ext_front_driver', 'Front + driver side', 'Stand at the front driver-side corner. Get the whole front and driver side in frame.', 'Exterior', 1),
    (p_location, 'ext_rear_passenger', 'Rear + passenger side', 'Stand at the rear passenger-side corner. Get the whole back and passenger side in frame.', 'Exterior', 2),
    (p_location, 'int_front', 'Front seats + dash', 'Open the driver door. Show both front seats, dash and console.', 'Interior', 3),
    (p_location, 'int_rear', 'Rear seats', 'Open a rear door. Show the full back seat and floor.', 'Interior', 4),
    (p_location, 'trunk', 'Trunk / bed', 'Open the trunk or show the truck bed.', 'Trunk', 5);

  -- ---------- packages (menu) ----------
  -- prices: sedan, mid_suv, minivan, truck_large_suv. Minivans are priced with trucks/large SUVs.
  for v_pkg in select * from (values
      ('exterior_only', 'Exterior Only', 'Hand wash & dry exterior', 1, 14.99, 24.99, 34.99, 34.99, 100, 10,
        array['Hand wash & dry exterior']),
      ('starter', 'The Starter', 'Hand wash & dry, windows in/out, vacuum, wipe down, tire dressing', 2, 34.99, 44.99, 54.99, 54.99, 100, 20,
        array['Hand wash & dry exterior', 'Clean exterior & interior windows', 'Vacuum interior (seats and carpets)',
              'Wipe down & disinfect dashboard, console, and door panels', 'Apply tire dressing']),
      ('deluxe', 'Deluxe', 'Starter + deep wipe-down, steam clean, trim dressing, pedals', 3, 59.99, 69.99, 79.99, 79.99, 30, 30,
        array['Hand wash & dry exterior', 'Clean exterior & interior windows', 'Vacuum interior (seats and carpets)',
              'Deep wipe down of dashboard, console, doors, and seats', 'Apply tire dressing', 'Light interior steam clean',
              'Plastic dressing on exterior trim', 'Leather/plastic dressing on interior trim', 'Wipe down gas/brake pedals']),
      ('executive', 'The Executive', 'Deluxe + floor mats, wheels, sealant wax, leather protectant', 4, 79.99, 89.99, 99.99, 99.99, 30, 45,
        array['Hand wash & dry exterior', 'Clean exterior & interior windows', 'Vacuum interior (seats and carpets)',
              'Deep wipe-down of dashboard, console, doors, and seats', 'Clean rubber floor mats', 'Wash wheels',
              'Apply tire dressing', 'Sealant wax (exterior)', 'Interior dressing (plastic & vinyl surfaces)',
              'Clean gas and brake pedals', 'Leather protectant & conditioner']),
      ('detail_clean', 'Detail Clean', 'Full detail: sealant, interior detail, engine, clay bar, headliner, shampoo', 5, 249.99, 279.99, 309.99, 309.99, 30, 150,
        array['Hand wash & dry exterior', 'Sealant wax', 'Complete interior detail', 'Engine clean', 'Clay bar treatment',
              'Headliner clean', 'Interior shampoo & conditioning'])
    ) as v(code, name, descr, sort, p_sedan, p_mid, p_van, p_truck, member_pct, min_minutes, items)
  loop
    insert into public.catalog_items (location_id, kind, code, name, description, sort, heavy_surcharge, member_discount_pct, min_minutes)
    values (p_location, 'package', v_pkg.code, v_pkg.name, v_pkg.descr, v_pkg.sort, 4.99, v_pkg.member_pct, v_pkg.min_minutes)
    returning id into v_id;
    insert into public.catalog_prices (location_id, catalog_item_id, vehicle_class, price) values
      (p_location, v_id, 'sedan', v_pkg.p_sedan), (p_location, v_id, 'mid_suv', v_pkg.p_mid),
      (p_location, v_id, 'minivan', v_pkg.p_van), (p_location, v_id, 'truck_large_suv', v_pkg.p_truck);

    -- quality checklist for this package, from the menu
    insert into public.checklist_templates (location_id, kind, name, package_id, sort)
    values (p_location, 'ticket', v_pkg.name || ' quality checklist', v_id, 10 + v_pkg.sort)
    returning id into v_tpl;
    v_sort := 0;
    foreach v_item in array v_pkg.items loop
      v_sort := v_sort + 1;
      insert into public.checklist_template_items (location_id, template_id, label, ticket_stage, sort)
      values (p_location, v_tpl, v_item, 'service', v_sort);
    end loop;
  end loop;

  -- ---------- add-ons ----------
  for v_pkg in select * from (values
      ('full_wheel_detail', 'Full Wheel Detail', 20.00, 20.00, 20.00, 20.00, 30, 10),
      ('engine_bay_wash', 'Engine Bay Wash', 25.00, 25.00, 25.00, 25.00, 30, 11),
      ('pet_hair_removal', 'Pet Hair Removal', 40.00, 40.00, 40.00, 40.00, 30, 12),
      ('tire_shine', 'Tire Shine', 4.99, 4.99, 4.99, 4.99, 30, 13),
      ('leather_conditioning', 'Interior Leather Conditioning', 35.00, 35.00, 35.00, 35.00, 30, 14),
      ('headlight_restoration', 'Headlight Restoration', 80.00, 80.00, 80.00, 80.00, 30, 15),
      ('vacuum_carpet_floors', 'Vacuum Carpet Floors', 7.99, 7.99, 7.99, 7.99, 30, 16),
      ('interior_detail', 'Interior Detail (extraction, shampoo, conditioning)', 100.00, 100.00, 100.00, 100.00, 30, 17),
      ('clay_bar', 'Clay Bar Treatment', 60.00, 80.00, 80.00, 100.00, 30, 18),
      ('tint_carbon', 'Window Tint – Carbon', 199.99, 199.99, 199.99, 199.99, 0, 20),
      ('tint_nano_ceramic', 'Window Tint – Nano Ceramic', 299.99, 299.99, 299.99, 299.99, 0, 21),
      ('ceramic_coating', 'Ceramic Coating Special (includes polish)', 399.99, 399.99, 399.99, 399.99, 0, 22)
    ) as v(code, name, p_sedan, p_mid, p_van, p_truck, member_pct, sort)
  loop
    insert into public.catalog_items (location_id, kind, code, name, sort, member_discount_pct)
    values (p_location, 'addon', v_pkg.code, v_pkg.name, v_pkg.sort, v_pkg.member_pct)
    returning id into v_id;
    insert into public.catalog_prices (location_id, catalog_item_id, vehicle_class, price) values
      (p_location, v_id, 'sedan', v_pkg.p_sedan), (p_location, v_id, 'mid_suv', v_pkg.p_mid),
      (p_location, v_id, 'minivan', v_pkg.p_van), (p_location, v_id, 'truck_large_suv', v_pkg.p_truck);
  end loop;

  -- ---------- membership (monthly; first month sold on the ticket) ----------
  insert into public.catalog_items (location_id, kind, code, name, description, sort)
  values (p_location, 'membership', 'membership', 'Monthly Membership',
          'Unlimited Starter washes, 30% off upgrades, FREE Deluxe on signup', 30)
  returning id into v_id;
  insert into public.catalog_prices (location_id, catalog_item_id, vehicle_class, price) values
    (p_location, v_id, 'sedan', 69.99), (p_location, v_id, 'mid_suv', 79.99),
    (p_location, v_id, 'minivan', 89.99), (p_location, v_id, 'truck_large_suv', 89.99);

  -- ---------- discounts ----------
  insert into public.discounts (location_id, name, kind, value, sort) values
    (p_location, '$5 off', 'amount', 5, 1),
    (p_location, '$10 off', 'amount', 10, 2),
    (p_location, '10% off', 'percent', 10, 3);

  -- ---------- every-car checklist ----------
  insert into public.checklist_templates (location_id, kind, name, sort)
  values (p_location, 'ticket', 'Every car', 0) returning id into v_tpl;
  insert into public.checklist_template_items (location_id, template_id, label, item_type, options, ticket_stage, sort) values
    (p_location, v_tpl, 'Upsell pitch', 'upsell_pitch', null, 'package', 1),
    (p_location, v_tpl, 'Wheel wells rinsed', 'check', null, 'service', 90),
    (p_location, v_tpl, 'Door jambs wiped', 'check', null, 'service', 91),
    (p_location, v_tpl, 'Final inspection: no water spots, streaks or missed areas', 'check', null, 'service', 99),
    (p_location, v_tpl, 'Final walkaround with the customer', 'check', null, 'closing', 1),
    (p_location, v_tpl, 'Asked for a Google review (showed QR code)', 'choice',
       '["Asked - customer will leave a review", "Asked - customer declined"]'::jsonb, 'closing', 2),
    (p_location, v_tpl, 'Gave the customer a loyalty card', 'choice',
       '["Gave a loyalty card", "Customer already has one", "Customer did not want one"]'::jsonb, 'closing', 3);

  -- ---------- shift checklists ----------
  insert into public.checklist_templates (location_id, kind, name, sort) values (p_location, 'opening', 'Opening', 1) returning id into v_tpl;
  insert into public.checklist_template_items (location_id, template_id, label, photo_required, due_anchor, due_offset_min, sort) values
    (p_location, v_tpl, 'Lights on, doors unlocked, gate open', false, 'open', 0, 1),
    (p_location, v_tpl, 'Signage and flags out', true, 'open', 10, 2),
    (p_location, v_tpl, 'Register / starting cash counted', false, 'open', 10, 3),
    (p_location, v_tpl, 'Pressure washers, vacuums and blowers tested', false, 'open', 15, 4),
    (p_location, v_tpl, 'Chemical levels checked and topped off', true, 'open', 15, 5),
    (p_location, v_tpl, 'Clean towels stocked at every station', false, 'open', 20, 6),
    (p_location, v_tpl, 'Bays clean and ready', true, 'open', 20, 7);

  insert into public.checklist_templates (location_id, kind, name, sort) values (p_location, 'mid', 'Mid-shift', 2) returning id into v_tpl;
  insert into public.checklist_template_items (location_id, template_id, label, photo_required, due_anchor, due_time, sort) values
    (p_location, v_tpl, 'Trash cans emptied', false, 'fixed', '13:30', 1),
    (p_location, v_tpl, 'Dirty towels in the washer', false, 'fixed', '13:30', 2),
    (p_location, v_tpl, 'Chemical levels re-checked', false, 'fixed', '13:30', 3),
    (p_location, v_tpl, 'Bay walkthrough: no standing water or debris', true, 'fixed', '13:30', 4),
    (p_location, v_tpl, 'Restroom checked', false, 'fixed', '13:30', 5);

  insert into public.checklist_templates (location_id, kind, name, sort) values (p_location, 'closing', 'Closing', 3) returning id into v_tpl;
  insert into public.checklist_template_items (location_id, template_id, label, photo_required, due_anchor, due_offset_min, sort) values
    (p_location, v_tpl, 'Bays washed down and squeegeed', true, 'close', 30, 1),
    (p_location, v_tpl, 'Towels washed, dried and folded', false, 'close', 30, 2),
    (p_location, v_tpl, 'Vacuums emptied', false, 'close', 30, 3),
    (p_location, v_tpl, 'Trash taken out', false, 'close', 30, 4),
    (p_location, v_tpl, 'Equipment off and put away', false, 'close', 30, 5),
    (p_location, v_tpl, 'Signage brought in', false, 'close', 30, 6),
    (p_location, v_tpl, 'Cash counted and dropped', false, 'close', 30, 7),
    (p_location, v_tpl, 'Lights off, doors and gate locked', true, 'close', 45, 8);
end $$;

-- ---------- sample history ----------
-- Generates realistic history for a location: employees + wages, members,
-- p_days of time clock, shift checklists (with some misses / rushed ones),
-- and car tickets with photos, packages, upsells and review requests.
create function app.seed_demo(p_location uuid, p_days int default 14) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  l public.locations;
  v_tz text;
  v_date date;
  v_today date;
  d public.location_days;
  v_emp uuid[];
  v_e uuid;
  v_i int;
  v_n int;
  v_cars int;
  v_t timestamptz;
  v_open timestamptz;
  v_close timestamptz;
  v_end timestamptz;
  v_ticket uuid;
  v_run uuid;
  v_pkg public.catalog_items;
  v_class public.vehicle_class;
  v_r float;
  v_member uuid;
  v_photo_at timestamptz;
  v_slot record;
  v_addon public.catalog_items;
  v_pitch_ok boolean;
  v_ticket_count int := 0;
  v_status public.ticket_status;
  v_makes text[] := array['Toyota Camry','Honda Accord','Honda Civic','Ford F-150','Chevrolet Silverado','Nissan Altima',
    'Toyota RAV4','Honda CR-V','Tesla Model 3','Jeep Grand Cherokee','Chevrolet Tahoe','Ram 1500','Hyundai Elantra',
    'Kia Sorento','BMW 3 Series','Mercedes-Benz C-Class','Lexus RX','Ford Explorer','GMC Yukon','Toyota Tacoma',
    'Honda Odyssey','Toyota Sienna','Nissan Rogue','Chevrolet Equinox','Dodge Charger'];
  v_colors text[] := array['Black','White','Silver','Gray','Red','Blue','Dark Blue','Pearl White','Charcoal','Maroon'];
  v_mk text;
  v_due timestamptz;
  ri record;
  v_rushed boolean;
  v_closed_now boolean;
begin
  select * into l from public.locations where id = p_location;
  v_tz := l.timezone;
  v_today := app.today(p_location);
  if exists (select 1 from public.car_tickets where location_id = p_location) then
    return jsonb_build_object('skipped', true, 'reason', 'location already has tickets');
  end if;
  perform set_config('app.actor', 'sample data', true);
  perform setseed(0.42);

  -- employees + wages
  insert into public.employees (location_id, full_name, phone, hire_date) values
    (p_location, 'Carlos Mendoza', '(713) 555-0142', v_today - 410),
    (p_location, 'DeShawn Williams', '(713) 555-0178', v_today - 260),
    (p_location, 'Luis Hernandez', '(832) 555-0109', v_today - 190),
    (p_location, 'Marcus Johnson', '(281) 555-0133', v_today - 120),
    (p_location, 'Jose Ramirez', '(832) 555-0165', v_today - 75),
    (p_location, 'Tyler Nguyen', '(713) 555-0191', v_today - 30);
  insert into public.employee_pay_rates (location_id, employee_id, hourly_rate, effective_from)
  select p_location, e.id, r.rate, v_today - 400
  from public.employees e
  join (values ('Carlos Mendoza', 16.00), ('DeShawn Williams', 14.50), ('Luis Hernandez', 14.00),
               ('Marcus Johnson', 13.00), ('Jose Ramirez', 12.50), ('Tyler Nguyen', 12.00)) r(name, rate)
    on r.name = e.full_name
  where e.location_id = p_location;
  select array_agg(id order by hire_date) into v_emp from public.employees where location_id = p_location;

  -- members
  insert into public.members (location_id, full_name, phone, plate, vehicle, tier, joined_on)
  select p_location, fn || ' ' || ln, '(713) 555-' || lpad((1000 + g * 37)::text, 4, '0'),
         upper(substr(md5(g::text), 1, 3)) || '-' || (1000 + g * 71 % 9000)::text,
         v_colors[1 + g % 10] || ' ' || v_makes[1 + g % 25],
         (array['sedan','sedan','mid_suv','truck_large_suv'])[1 + g % 4]::public.vehicle_class,
         v_today - (20 + g * 9)
  from generate_series(1, 24) g,
       lateral (select (array['Maria','James','Aisha','Robert','Linda','Omar','Patricia','Kevin','Fatima','Daniel',
                               'Angela','Hassan','Jennifer','Brian','Sofia','Ahmed'])[1 + g % 16] as fn,
                       (array['Garcia','Smith','Khan','Brown','Davis','Ali','Wilson','Lopez','Patel','Moore',
                              'Taylor','Hussain','Martinez','Lee'])[1 + (g * 7) % 14] as ln) n;

  for v_date in select generate_series(v_today - p_days, v_today, interval '1 day')::date loop
    d := app.ensure_day_internal(p_location, v_date);
    v_open := d.opens_at;
    v_close := d.closes_at;
    v_end := least(case when v_date = v_today then now() else v_close end, v_close);

    -- one rainy day: closed early in the morning
    if v_date = v_today - 9 then
      update public.location_days set is_closed = true, closed_reason = 'Heavy rain all day - no customers',
        closed_at = v_open - interval '20 minutes'
      where id = d.id;
      continue;
    end if;
    if v_date = v_today and now() < v_open then continue; end if;

    -- ---- time clock: 4-6 people ----
    v_n := case when extract(isodow from v_date) in (6, 7) then 6 else 4 + (random() * 1.4)::int end;
    for v_i in 1 .. v_n loop
      v_e := v_emp[v_i];
      v_t := v_open - make_interval(mins => (5 + random() * 15)::int);
      if v_i = 3 and random() < 0.3 then v_t := v_open + make_interval(mins => (10 + random() * 25)::int); end if; -- late arrival
      insert into public.time_entries (location_id, employee_id, business_date, clock_in_at, clock_out_at)
      values (p_location, v_e, v_date, least(v_t, v_end),
              case when v_date = v_today then null
                   else v_close + make_interval(mins => (15 + random() * 30)::int) end);
    end loop;

    -- ---- shift checklists ----
    v_rushed := (v_date = v_today - 3);   -- closing list tapped through in seconds
    for ri in
      select i.id, i.due_at, r.kind from public.checklist_run_items i join public.checklist_runs r on r.id = i.run_id
      where r.location_id = p_location and r.business_date = v_date and r.ticket_id is null
      order by r.kind, i.sort
    loop
      continue when ri.due_at > now();
      v_r := random();
      if v_r < 0.07 then continue; end if;                                          -- missed
      if ri.kind = 'closing' and v_rushed then
        v_t := v_close + interval '52 minutes' + make_interval(secs => (random() * 18)::int);
      elsif v_r < 0.13 then
        v_t := ri.due_at + make_interval(mins => (5 + random() * 40)::int);        -- late
      else
        v_t := ri.due_at - make_interval(mins => (1 + random() * 14)::int, secs => (random() * 59)::int);
      end if;
      continue when v_t > now();
      update public.checklist_run_items set completed_at = v_t,
        completed_by = (select user_id from public.user_roles where role = 'mod' order by created_at limit 1),
        photo_path = case when photo_required then 'demo/checklist.jpg' end,
        photo_received_at = case when photo_required then v_t end,
        photo_file_deleted_at = case when photo_required and v_t < now() - interval '7 days' then now() end
      where id = ri.id;
    end loop;

    -- ---- car tickets ----
    v_cars := case extract(isodow from v_date)
                when 6 then 52 when 7 then 44 when 5 then 36 else 26 end;
    -- business slipping: this week is ~12% down on last week
    if v_date > v_today - 7 then v_cars := (v_cars * 0.88)::int; end if;
    v_cars := v_cars + (random() * 6)::int - 3;

    for v_i in 1 .. v_cars loop
      -- spread across the day, busier late morning and after 3pm
      v_r := random();
      v_t := v_open + (v_close - v_open - interval '50 minutes') *
             (case when v_r < 0.5 then 0.15 + random() * 0.35 else 0.55 + random() * 0.45 end);
      continue when v_t > v_end - interval '5 minutes';

      v_r := random();
      v_class := case when v_r < 0.45 then 'sedan' when v_r < 0.75 then 'mid_suv'
                      when v_r < 0.80 then 'minivan' else 'truck_large_suv' end;
      v_r := random();
      select * into v_pkg from public.catalog_items where location_id = p_location and kind = 'package'
        and code = case when v_r < 0.14 then 'exterior_only' when v_r < 0.55 then 'starter'
                        when v_r < 0.80 then 'deluxe' when v_r < 0.96 then 'executive' else 'detail_clean' end;
      v_member := case when random() < 0.15 then
                    (select id from public.members where location_id = p_location order by random() limit 1) end;
      v_mk := v_makes[1 + floor(random() * 25)::int];

      insert into public.car_tickets (location_id, business_date, ticket_no, status, vehicle_class, heavy, make, model,
                                      color, plate, customer_name, customer_phone, member_id, opened_at, opened_by, created_at)
      values (p_location, v_date, v_i, 'before_photos', v_class, random() < 0.03, split_part(v_mk, ' ', 1),
              substr(v_mk, length(split_part(v_mk, ' ', 1)) + 2), v_colors[1 + floor(random() * 10)::int],
              case when random() < 0.6 then upper(substr(md5(random()::text), 1, 3)) || '-' || (1000 + floor(random() * 8999))::text end,
              case when random() < 0.35 then (array['Sam','Alex','Jordan','Chris','Pat','Morgan','Taylor','Jamie'])[1 + floor(random() * 8)::int] end,
              null, v_member, v_t,
              (select user_id from public.user_roles where role = 'mod' order by created_at limit 1), v_t)
      returning id into v_ticket;
      v_ticket_count := v_ticket_count + 1;

      insert into public.ticket_crew (location_id, ticket_id, employee_id, event, recorded_at)
      select p_location, v_ticket, te.employee_id, 'open', v_t from public.time_entries te
      where te.location_id = p_location and te.clock_in_at <= v_t and coalesce(te.clock_out_at, 'infinity') > v_t;

      -- checklist run for the car
      insert into public.checklist_runs (location_id, business_date, kind, template_id, name, ticket_id, created_at)
      select p_location, v_date, 'ticket', id, 'Car #' || v_i, v_ticket, v_t from public.checklist_templates
      where location_id = p_location and kind = 'ticket' and package_id is null order by sort limit 1
      returning id into v_run;
      perform app.add_ticket_template_items(v_run, v_ticket, p_location, ct.id)
      from public.checklist_templates ct where ct.location_id = p_location and ct.kind = 'ticket'
        and (ct.package_id is null or ct.package_id = v_pkg.id);

      -- 2% walk away before photos are done -> void
      if random() < 0.02 then
        update public.car_tickets set status = 'void', void_from_status = 'before_photos', voided_at = v_t + interval '3 minutes',
          void_reason = 'Customer left before we started', status_changed_at = v_t + interval '3 minutes',
          voided_by = opened_by
        where id = v_ticket;
        continue;
      end if;

      -- BEFORE photos: one every 20-45s (a fast/suspicious set ~4% of the time)
      v_photo_at := v_t + interval '20 seconds';
      for v_slot in select * from public.photo_slots where location_id = p_location and active order by sort loop
        v_photo_at := v_photo_at + make_interval(secs => case when random() < 0.04 then 2 else 20 + (random() * 25)::int end);
        insert into public.ticket_photos (location_id, ticket_id, phase, slot_id, storage_path, received_at,
                                          client_captured_at, bytes, width, height, taken_by, file_deleted_at)
        values (p_location, v_ticket, 'before', v_slot.id, 'demo/before_' || v_slot.code || '.jpg', v_photo_at,
                v_photo_at - interval '2 seconds', 180000, 1600, 1200,
                (select opened_by from public.car_tickets where id = v_ticket),
                case when v_photo_at < now() - interval '7 days' then now() end);
      end loop;

      -- package + add-on + upsell pitch
      v_t := v_photo_at + make_interval(secs => (30 + random() * 90)::int);
      insert into public.ticket_line_items (location_id, ticket_id, kind, catalog_item_id, name, added_at, added_by, added_at_status)
      values (p_location, v_ticket, 'package', v_pkg.id, v_pkg.name, v_t, (select opened_by from public.car_tickets where id = v_ticket), 'package');
      if random() < 0.12 then
        select * into v_addon from public.catalog_items where location_id = p_location and kind = 'addon'
          and code in ('tire_shine', 'pet_hair_removal', 'full_wheel_detail', 'vacuum_carpet_floors') order by random() limit 1;
        insert into public.ticket_line_items (location_id, ticket_id, kind, catalog_item_id, name, added_at, added_at_status)
        values (p_location, v_ticket, 'addon', v_addon.id, v_addon.name, v_t, 'package');
      end if;

      if random() < 0.82 then
        select * into v_addon from public.catalog_items where location_id = p_location and kind = 'addon'
          and code in ('tire_shine', 'full_wheel_detail', 'engine_bay_wash', 'leather_conditioning', 'headlight_restoration',
                       'clay_bar', 'tint_carbon', 'ceramic_coating') order by random() limit 1;
        v_pitch_ok := random() < (case when v_addon.code in ('tint_carbon', 'ceramic_coating', 'headlight_restoration') then 0.08 else 0.3 end);
        insert into public.ticket_upsell_pitches (location_id, ticket_id, catalog_item_id, item_name, accepted, recorded_at)
        values (p_location, v_ticket, v_addon.id, v_addon.name, v_pitch_ok, v_t + interval '20 seconds');
        if v_pitch_ok then
          insert into public.ticket_line_items (location_id, ticket_id, kind, catalog_item_id, name, is_upsell, added_at, added_at_status)
          values (p_location, v_ticket, 'addon', v_addon.id, v_addon.name, true, v_t + interval '20 seconds', 'package');
          update public.ticket_upsell_pitches set line_item_id = (select id from public.ticket_line_items where ticket_id = v_ticket
            and is_upsell order by added_at desc limit 1) where ticket_id = v_ticket;
        end if;
        update public.checklist_run_items set completed_at = v_t + interval '20 seconds',
          value = 'Pitched: ' || v_addon.name || case when v_pitch_ok then ' (SOLD)' else ' (declined)' end
        where ticket_id = v_ticket and item_type = 'upsell_pitch';
      else
        update public.checklist_run_items set completed_at = v_t + interval '25 seconds',
          value = 'No pitch: ' || (array['Customer in a hurry','Line was backed up','Customer said no before I asked'])[1 + floor(random() * 3)::int]
        where ticket_id = v_ticket and item_type = 'upsell_pitch';
      end if;

      if random() < 0.05 then
        insert into public.ticket_line_items (location_id, ticket_id, kind, discount_id, name, list_price, reason, added_at, added_at_status)
        select p_location, v_ticket, 'discount', id, name, 0, 'Customer waited over 30 minutes', v_t, 'package'
        from public.discounts where location_id = p_location and name = '$5 off';
      end if;

      -- price it while it is still open
      update public.car_tickets set status = 'package' where id = v_ticket;
      perform app.reprice_ticket(v_ticket);

      -- service: quality items spread across the work time (sometimes rushed = all at the end)
      v_t := v_t + interval '1 minute';
      v_due := v_t + make_interval(mins => (v_pkg.min_minutes * (case when random() < 0.05 then 0.4 else 1.0 + random() * 0.7 end))::int);
      v_rushed := random() < 0.06;
      v_n := 0;
      for ri in select id from public.checklist_run_items where ticket_id = v_ticket and ticket_stage = 'service' order by sort loop
        v_n := v_n + 1;
        update public.checklist_run_items set completed_at = case
            when v_rushed then v_due - make_interval(secs => (40 - v_n * 3))
            else v_t + (v_due - v_t) * (v_n::float / (select count(*) from public.checklist_run_items where ticket_id = v_ticket and ticket_stage = 'service')) end
        where id = ri.id;
      end loop;

      -- AFTER photos
      v_photo_at := v_due + interval '30 seconds';
      v_status := 'closed';
      if v_photo_at > v_end then v_status := 'service'; end if;  -- still being worked on right now
      if v_status = 'closed' then
        for v_slot in select * from public.photo_slots where location_id = p_location and active order by sort loop
          v_photo_at := v_photo_at + make_interval(secs => case when random() < 0.04 then 2 else 18 + (random() * 25)::int end);
          insert into public.ticket_photos (location_id, ticket_id, phase, slot_id, storage_path, received_at,
                                            client_captured_at, bytes, width, height, taken_by, file_deleted_at)
          values (p_location, v_ticket, 'after', v_slot.id, 'demo/after_' || v_slot.code || '.jpg', v_photo_at,
                  v_photo_at - interval '2 seconds', 190000, 1600, 1200,
                  (select opened_by from public.car_tickets where id = v_ticket),
                  case when v_photo_at < now() - interval '7 days' then now() end);
        end loop;
        v_t := v_photo_at + make_interval(secs => (45 + random() * 120)::int);
        if v_t > now() then v_status := 'after_photos'; end if;
      end if;

      update public.checklist_run_items set completed_at = null where ticket_id = v_ticket and completed_at > now();

      if v_status = 'closed' then
        update public.checklist_run_items set completed_at = v_t - interval '40 seconds'
        where ticket_id = v_ticket and ticket_stage = 'closing' and item_type = 'check';
        update public.checklist_run_items set completed_at = v_t - interval '15 seconds',
          value = case when random() < 0.45 then 'Asked - customer will leave a review' else 'Asked - customer declined' end
        where ticket_id = v_ticket and ticket_stage = 'closing' and item_type = 'choice'
          and random() < 0.93;  -- ~7% skipped would block close; mark those as asked/declined anyway below
        update public.checklist_run_items set completed_at = v_t - interval '10 seconds', value = 'Asked - customer declined'
        where ticket_id = v_ticket and ticket_stage = 'closing' and completed_at is null;
        update public.car_tickets set status = 'closed', closed_at = v_t, closed_by = opened_by, status_changed_at = v_t,
          payment_method = case when total = 0 then 'none'::public.payment_method
                                when random() < 0.62 then 'card'::public.payment_method else 'cash'::public.payment_method end
        where id = v_ticket;
        insert into public.ticket_crew (location_id, ticket_id, employee_id, event, recorded_at)
        select p_location, v_ticket, te.employee_id, 'close', v_t from public.time_entries te
        where te.location_id = p_location and te.clock_in_at <= v_t and coalesce(te.clock_out_at, 'infinity') > v_t;
      else
        update public.car_tickets set status = v_status, status_changed_at = least(v_due, now()) where id = v_ticket;
      end if;
    end loop;
  end loop;

  -- stamp who completed checklist items in the sample (the MOD)
  update public.checklist_run_items set completed_by = (select user_id from public.user_roles where role = 'mod' order by created_at limit 1)
  where location_id = p_location and completed_at is not null and completed_by is null;
  update public.ticket_photos set taken_by = (select user_id from public.user_roles where role = 'mod' order by created_at limit 1)
  where location_id = p_location and taken_by is null;
  update public.ticket_line_items set added_by = (select user_id from public.user_roles where role = 'mod' order by created_at limit 1)
  where location_id = p_location and added_by is null;
  update public.ticket_upsell_pitches set recorded_by = (select user_id from public.user_roles where role = 'mod' order by created_at limit 1)
  where location_id = p_location and recorded_by is null;

  return jsonb_build_object('tickets', v_ticket_count, 'days', p_days + 1);
end $$;

-- Entry point used by scripts/seed.mjs (service role only).
-- Creates Shepherd (real, starts empty), a "Sample Data" copy of Shepherd with history,
-- and Tidwell (inactive). Grants the owner all locations and the MOD Shepherd + sample.
create function public.seed_setup(p_owner uuid, p_mod uuid, p_with_demo boolean default true)
returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  v_shepherd uuid;
  v_demo uuid;
  v_result jsonb := '{}'::jsonb;
begin
  perform set_config('app.actor', 'setup', true);
  insert into public.locations (code, name, address, google_review_url)
  values ('shepherd', 'Shepherd', '3603 S Shepherd Dr, Houston, TX', null)
  on conflict (code) do nothing;
  insert into public.locations (code, name, address, active)
  values ('tidwell', 'Tidwell', null, false)
  on conflict (code) do nothing;
  select id into v_shepherd from public.locations where code = 'shepherd';
  perform app.seed_base(v_shepherd);

  update public.profiles set full_name = 'Mohammad' where id = p_owner and full_name = '';
  update public.profiles set full_name = 'Muhammad Rashid' where id = p_mod and full_name = '';
  insert into public.user_roles (user_id, location_id, role) values (p_owner, null, 'owner') on conflict do nothing;
  insert into public.user_roles (user_id, location_id, role) values (p_mod, v_shepherd, 'mod') on conflict do nothing;

  if p_with_demo then
    insert into public.locations (code, name, address)
    values ('shepherd-sample', 'Shepherd (Sample Data)', 'Practice copy with made-up history')
    on conflict (code) do nothing;
    select id into v_demo from public.locations where code = 'shepherd-sample';
    perform app.seed_base(v_demo);
    insert into public.user_roles (user_id, location_id, role) values (p_mod, v_demo, 'mod') on conflict do nothing;
    v_result := app.seed_demo(v_demo, 14);
  end if;
  return v_result || jsonb_build_object('shepherd', v_shepherd, 'sample', v_demo);
end $$;
