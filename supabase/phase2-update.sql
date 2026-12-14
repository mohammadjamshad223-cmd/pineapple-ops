-- =============================================================
-- PHASE 2 UPDATE: cheating flags + owner nightly report
-- For a database that already ran setup-all-in-one.sql BEFORE Phase 2.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Run it ONCE.
-- (A brand-new project should run setup-all-in-one.sql instead; it already includes this.)
-- =============================================================

-- =====================================================================
-- Phase 2: cheating flags + owner nightly report
-- =====================================================================
-- Flags are found by the database from server timestamps, never from the
-- phone's clock. Detection is idempotent: each problem has a dedupe key, so
-- running it again never creates duplicates. It runs when the owner opens
-- the nightly report and from the daily server job.
-- Flags and their comments are visible to the owner only.
-- =====================================================================

-- ---------- tunable thresholds (owner Settings) ----------
alter table public.locations
  add column flag_rapid_count      int not null default 5,   -- this many check-offs...
  add column flag_rapid_window_sec int not null default 30,  -- ...within this many seconds = rushed
  add column flag_photo_gap_sec    int not null default 3,   -- two car photos closer than this = suspicious
  add column flag_photo_span_sec   int not null default 20,  -- a full set of car photos faster than this = suspicious
  add column flag_reuse_bits       int not null default 4,   -- fingerprint difference (of 64) that counts as the same photo
  add column flag_labor_ack_min    int not null default 15;  -- labor alert not acknowledged within this many minutes

create type public.flag_kind as enum (
  'fast_ticket',           -- car closed faster than the package's minimum time
  'rushed_checklist',      -- many items checked off within seconds
  'photo_burst',           -- car photos taken impossibly close together
  'reused_photo',          -- same photo as another car / another day
  'labor_alert_ignored',   -- labor alert left unacknowledged
  'labor_over_after_alert',-- labor stayed over target after the alert was acknowledged
  'void_after_work',       -- car voided after work had started (wash done, no sale recorded)
  'unclosed_ticket'        -- car still open long after closing time
);
create type public.flag_severity as enum ('low', 'medium', 'high');

create table public.flags (
  id               uuid primary key default gen_random_uuid(),
  location_id      uuid not null references public.locations (id),
  business_date    date not null,
  kind             public.flag_kind not null,
  severity         public.flag_severity not null default 'medium',
  title            text not null,
  details          jsonb not null default '{}'::jsonb,
  ticket_id        uuid references public.car_tickets (id),
  run_id           uuid references public.checklist_runs (id),
  labor_alert_id   uuid references public.labor_alerts (id),
  dedupe_key       text not null unique,
  detected_at      timestamptz not null default now(),
  reviewed_at      timestamptz,
  reviewed_by      uuid references public.profiles (id),
  reviewed_by_label text
);
create index flags_day_idx on public.flags (location_id, business_date);
create index flags_open_idx on public.flags (location_id, detected_at desc) where reviewed_at is null;
create index flags_ticket_idx on public.flags (ticket_id);

create table public.flag_comments (
  id            uuid primary key default gen_random_uuid(),
  location_id   uuid not null references public.locations (id),
  flag_id       uuid not null references public.flags (id),
  body          text not null check (length(trim(body)) > 0),
  author_user_id uuid references public.profiles (id),
  author_label  text not null,
  created_at    timestamptz not null default now()
);
create index flag_comments_flag_idx on public.flag_comments (flag_id, created_at);

select app.protect_table('public.flags');
select app.protect_table('public.flag_comments');
create policy flags_read on public.flags for select to authenticated using (app.is_owner(location_id));
create policy flag_comments_read on public.flag_comments for select to authenticated using (app.is_owner(location_id));

-- Hamming distance between two 64-bit hex fingerprints.
create function app.dhash_distance(a text, b text) returns int
language sql immutable as $$
  select bit_count(('x' || a)::bit(64) # ('x' || b)::bit(64))::int
$$;

create function app.local_time_label(p_ts timestamptz, p_tz text) returns text
language sql stable as $$
  select ltrim(to_char(p_ts at time zone p_tz, 'HH12:MI AM'), '0')
$$;

-- ---------- detection ----------
create function app.detect_flags(p_location uuid, p_date date) returns int
language plpgsql security definer set search_path = public, app as $$
declare
  l public.locations;
  d public.location_days;
  v_before int;
  v_after int;
  v_window interval;
  r record;
begin
  select * into l from public.locations where id = p_location;
  if l.id is null then return 0; end if;
  select * into d from public.location_days where location_id = p_location and business_date = p_date;
  select count(*) into v_before from public.flags where location_id = p_location and business_date = p_date;
  perform set_config('app.actor', coalesce(nullif(current_setting('app.actor', true), ''), 'flag check'), true);
  v_window := make_interval(secs => l.flag_rapid_window_sec);

  -- 1. Car finished faster than its package's minimum believable time
  insert into public.flags (location_id, business_date, kind, severity, ticket_id, dedupe_key, title, details)
  select t.location_id, t.business_date, 'fast_ticket',
         case when t.duration_seconds < ci.min_minutes * 60 * 0.6 then 'high' else 'medium' end::public.flag_severity,
         t.id, 'fast_ticket:' || t.id,
         format('Car #%s (%s) took %s min. %s should take at least %s min.',
                t.ticket_no, ci.name, round(t.duration_seconds / 60.0), ci.name, ci.min_minutes),
         jsonb_build_object('ticket_no', t.ticket_no, 'package', ci.name,
                            'duration_min', round(t.duration_seconds / 60.0, 1), 'min_minutes', ci.min_minutes)
  from public.car_tickets t
  join public.ticket_line_items li on li.ticket_id = t.id and li.kind = 'package' and li.removed_at is null
  join public.catalog_items ci on ci.id = li.catalog_item_id
  where t.location_id = p_location and t.business_date = p_date and t.status = 'closed'
    and ci.min_minutes is not null and t.duration_seconds < ci.min_minutes * 60
  on conflict (dedupe_key) do nothing;

  -- 2. Checklist items tapped through in seconds (shift lists and car quality lists)
  for r in
    with c as (
      select i.run_id, i.completed_at,
             count(*) over (partition by i.run_id order by i.completed_at
                            range between v_window preceding and current row) as n
      from public.checklist_run_items i
      join public.checklist_runs ru on ru.id = i.run_id
      where ru.location_id = p_location and ru.business_date = p_date
        and i.completed_at is not null and i.removed_at is null and i.item_type <> 'upsell_pitch'
    ), worst as (
      select distinct on (run_id) run_id, n, completed_at as burst_end
      from c order by run_id, n desc, completed_at
    )
    select w.run_id, w.n, w.burst_end, ru.name, ru.kind, ru.ticket_id, t.ticket_no,
           (select count(*) from public.checklist_run_items x
            where x.run_id = w.run_id and x.completed_at is not null and x.removed_at is null
              and x.item_type <> 'upsell_pitch') as done_count
    from worst w
    join public.checklist_runs ru on ru.id = w.run_id
    left join public.car_tickets t on t.id = ru.ticket_id
    where w.n >= l.flag_rapid_count and coalesce(t.status::text, '') <> 'void'
  loop
    insert into public.flags (location_id, business_date, kind, severity, ticket_id, run_id, dedupe_key, title, details)
    values (p_location, p_date, 'rushed_checklist',
            case when r.n >= r.done_count then 'high' else 'medium' end::public.flag_severity,
            r.ticket_id, r.run_id, 'rushed_checklist:' || r.run_id,
            case when r.ticket_id is not null
              then format('Car #%s quality checklist: %s items checked off within %s seconds (%s).',
                          r.ticket_no, r.n, l.flag_rapid_window_sec, app.local_time_label(r.burst_end, l.timezone))
              else format('%s: %s items checked off within %s seconds (%s).',
                          r.name, r.n, l.flag_rapid_window_sec, app.local_time_label(r.burst_end, l.timezone)) end,
            jsonb_build_object('items_in_burst', r.n, 'items_done', r.done_count, 'window_sec', l.flag_rapid_window_sec,
                               'burst_end', r.burst_end, 'list', r.name, 'ticket_no', r.ticket_no))
    on conflict (dedupe_key) do nothing;
  end loop;

  -- 3. Car photos taken impossibly close together (you can't walk around a car in 2 seconds)
  for r in
    with p as (
      select ph.ticket_id, ph.phase, ph.received_at,
             extract(epoch from ph.received_at - lag(ph.received_at) over (partition by ph.ticket_id, ph.phase
                                                                          order by ph.received_at)) as gap
      from public.ticket_photos ph
      join public.car_tickets t on t.id = ph.ticket_id
      where t.location_id = p_location and t.business_date = p_date and t.status <> 'void'
        and ph.superseded_at is null
    )
    select p.ticket_id, p.phase, t.ticket_no, count(*) as n, min(p.gap) as min_gap,
           count(*) filter (where p.gap < l.flag_photo_gap_sec) as fast_pairs,
           extract(epoch from max(p.received_at) - min(p.received_at)) as span
    from p join public.car_tickets t on t.id = p.ticket_id
    group by p.ticket_id, p.phase, t.ticket_no
    having count(*) filter (where p.gap < l.flag_photo_gap_sec) >= 2
        or (count(*) >= 5 and extract(epoch from max(p.received_at) - min(p.received_at)) < l.flag_photo_span_sec)
  loop
    insert into public.flags (location_id, business_date, kind, severity, ticket_id, dedupe_key, title, details)
    values (p_location, p_date, 'photo_burst',
            case when r.n >= 5 and r.span < l.flag_photo_span_sec then 'high' else 'medium' end::public.flag_severity,
            r.ticket_id, 'photo_burst:' || r.ticket_id || ':' || r.phase,
            case when r.n >= 5 and r.span < l.flag_photo_span_sec
              then format('Car #%s %s photos: all %s angles taken in %s seconds.', r.ticket_no, r.phase, r.n, round(r.span))
              else format('Car #%s %s photos: %s angles taken less than %s seconds after the one before.',
                          r.ticket_no, r.phase, r.fast_pairs, l.flag_photo_gap_sec) end,
            jsonb_build_object('ticket_no', r.ticket_no, 'phase', r.phase, 'photos', r.n,
                               'min_gap_sec', round(r.min_gap, 1), 'fast_pairs', r.fast_pairs, 'span_sec', round(r.span)))
    on conflict (dedupe_key) do nothing;
  end loop;

  -- 4. Reused car photos: same picture (exact or near-identical) as a different car
  for r in
    select distinct on (a.ticket_id) a.ticket_id, ta.ticket_no, a.phase,
           b.ticket_id as other_ticket, tb.ticket_no as other_no, tb.business_date as other_date,
           app.dhash_distance(a.dhash, b.dhash) as dist, (a.sha256 = b.sha256) as exact,
           count(*) over (partition by a.ticket_id) as matches
    from public.ticket_photos a
    join public.car_tickets ta on ta.id = a.ticket_id
    join public.ticket_photos b on b.location_id = a.location_id and b.ticket_id <> a.ticket_id
      and b.received_at between a.received_at - interval '30 days' and a.received_at + interval '1 day'
      and b.dhash is not null
    join public.car_tickets tb on tb.id = b.ticket_id
    where ta.location_id = p_location and ta.business_date = p_date and ta.status <> 'void'
      and a.superseded_at is null and a.dhash is not null
      and (a.sha256 = b.sha256 or app.dhash_distance(a.dhash, b.dhash) <= l.flag_reuse_bits)
    order by a.ticket_id, (a.sha256 = b.sha256) desc, app.dhash_distance(a.dhash, b.dhash)
  loop
    insert into public.flags (location_id, business_date, kind, severity, ticket_id, dedupe_key, title, details)
    values (p_location, p_date, 'reused_photo', 'high', r.ticket_id, 'reused_photo:' || r.ticket_id,
            format('Car #%s: a %s photo matches car #%s from %s%s.', r.ticket_no, r.phase, r.other_no,
                   to_char(r.other_date, 'Mon FMDD'), case when r.exact then ' (identical file)' else '' end),
            jsonb_build_object('ticket_no', r.ticket_no, 'phase', r.phase, 'other_ticket_id', r.other_ticket,
                               'other_ticket_no', r.other_no, 'other_date', r.other_date, 'distance', r.dist,
                               'exact', r.exact, 'matching_photos', r.matches))
    on conflict (dedupe_key) do nothing;
  end loop;

  -- 4b. Reused checklist photos (e.g. same "bathroom clean" picture as another day)
  insert into public.flags (location_id, business_date, kind, severity, run_id, dedupe_key, title, details)
  select distinct on (a.id) p_location, p_date, 'reused_photo', 'high', a.run_id, 'reused_checklist_photo:' || a.id,
         format('%s: photo for "%s" matches the photo from %s.', ra.name, a.label, to_char(rb.business_date, 'Mon FMDD')),
         jsonb_build_object('item', a.label, 'list', ra.name, 'other_date', rb.business_date,
                            'distance', app.dhash_distance(a.photo_dhash, b.photo_dhash))
  from public.checklist_run_items a
  join public.checklist_runs ra on ra.id = a.run_id
  join public.checklist_run_items b on b.location_id = a.location_id and b.id <> a.id and b.photo_dhash is not null
    and b.photo_received_at between a.photo_received_at - interval '30 days' and a.photo_received_at
  join public.checklist_runs rb on rb.id = b.run_id
  where ra.location_id = p_location and ra.business_date = p_date and a.photo_dhash is not null
    and (a.photo_sha256 = b.photo_sha256 or app.dhash_distance(a.photo_dhash, b.photo_dhash) <= l.flag_reuse_bits)
  order by a.id, app.dhash_distance(a.photo_dhash, b.photo_dhash)
  on conflict (dedupe_key) do nothing;

  -- 5. Labor alerts left unacknowledged
  insert into public.flags (location_id, business_date, kind, severity, labor_alert_id, dedupe_key, title, details)
  select a.location_id, a.business_date, 'labor_alert_ignored', 'medium', a.id, 'labor_alert_ignored:' || a.id,
         format('Labor alert at %s (projected %s%%) was not acknowledged for %s min.',
                app.local_time_label(a.created_at, l.timezone), a.projected_pct,
                round(extract(epoch from coalesce(a.acknowledged_at, now()) - a.created_at) / 60)),
         jsonb_build_object('alert_at', a.created_at, 'acknowledged_at', a.acknowledged_at, 'projected_pct', a.projected_pct)
  from public.labor_alerts a
  where a.location_id = p_location and a.business_date = p_date
    and coalesce(a.acknowledged_at, now()) - a.created_at > make_interval(mins => l.flag_labor_ack_min)
  on conflict (dedupe_key) do nothing;

  -- 6. Labor still over target 30+ minutes after the MOD acknowledged (alert fired again)
  insert into public.flags (location_id, business_date, kind, severity, dedupe_key, title, details)
  select p_location, p_date, 'labor_over_after_alert', 'medium', 'labor_over_after_alert:' || p_location || ':' || p_date,
         format('Labor stayed over the %s%% target after the alert was acknowledged (%s alerts today).',
                l.labor_target_pct, count(*)),
         jsonb_build_object('alerts', count(*), 'max_projected_pct', max(a.projected_pct))
  from public.labor_alerts a
  where a.location_id = p_location and a.business_date = p_date
  having count(*) >= 2
  on conflict (dedupe_key) do nothing;

  -- 7. Car voided after the work started (washed, but no sale recorded)
  insert into public.flags (location_id, business_date, kind, severity, ticket_id, dedupe_key, title, details)
  select t.location_id, t.business_date, 'void_after_work', 'high', t.id, 'void_after_work:' || t.id,
         format('Car #%s was voided at the "%s" step: "%s".', t.ticket_no,
                replace(t.void_from_status::text, '_', ' '), t.void_reason),
         jsonb_build_object('ticket_no', t.ticket_no, 'from_status', t.void_from_status, 'reason', t.void_reason,
                            'voided_at', t.voided_at)
  from public.car_tickets t
  where t.location_id = p_location and t.business_date = p_date and t.status = 'void'
    and t.void_from_status in ('service', 'after_photos', 'closing')
  on conflict (dedupe_key) do nothing;

  -- 8. Car still open an hour after closing time
  if d.id is not null and now() > d.closes_at + interval '1 hour' then
    insert into public.flags (location_id, business_date, kind, severity, ticket_id, dedupe_key, title, details)
    select t.location_id, t.business_date, 'unclosed_ticket', 'medium', t.id, 'unclosed_ticket:' || t.id,
           format('Car #%s was never closed (left at the "%s" step).', t.ticket_no, replace(t.status::text, '_', ' ')),
           jsonb_build_object('ticket_no', t.ticket_no, 'status', t.status, 'opened_at', t.opened_at)
    from public.car_tickets t
    where t.location_id = p_location and t.business_date = p_date and t.status not in ('closed', 'void')
    on conflict (dedupe_key) do nothing;
  end if;

  select count(*) into v_after from public.flags where location_id = p_location and business_date = p_date;
  return v_after - v_before;
end $$;

-- Owner: re-check a day now.
create function public.refresh_flags(p_location uuid, p_date date) returns int
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_owner(p_location);
  return app.detect_flags(p_location, p_date);
end $$;

-- Server job: check today and yesterday for every active location.
create function public.detect_flags_all() returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare l record; v jsonb := '{}'::jsonb; v_today date;
begin
  perform set_config('app.actor', 'nightly job', true);
  for l in select id, code from public.locations where active loop
    v_today := app.today(l.id);
    v := v || jsonb_build_object(l.code, app.detect_flags(l.id, v_today - 1) + app.detect_flags(l.id, v_today));
  end loop;
  return v;
end $$;

-- ---------- review ----------
create function app.flag_comment_internal(f public.flags, p_body text) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare v_id uuid;
begin
  if coalesce(trim(p_body), '') = '' then raise exception 'Comment is empty'; end if;
  if length(p_body) > 2000 then raise exception 'Comment is too long (2000 characters max)'; end if;
  insert into public.flag_comments (location_id, flag_id, body, author_user_id, author_label)
  values (f.location_id, f.id, trim(p_body), auth.uid(), app.actor_label())
  returning id into v_id;
  return v_id;
end $$;

create function public.review_flag(p_flag uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public, app as $$
declare f public.flags;
begin
  select * into f from public.flags where id = p_flag for update;
  if f.id is null then raise exception 'Flag not found'; end if;
  perform app.require_owner(f.location_id);
  if coalesce(trim(p_note), '') <> '' then perform app.flag_comment_internal(f, p_note); end if;
  if f.reviewed_at is null then
    update public.flags set reviewed_at = now(), reviewed_by = auth.uid(), reviewed_by_label = app.actor_label()
    where id = p_flag;
  end if;
end $$;

create function public.reopen_flag(p_flag uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare f public.flags;
begin
  select * into f from public.flags where id = p_flag for update;
  if f.id is null then raise exception 'Flag not found'; end if;
  perform app.require_owner(f.location_id);
  update public.flags set reviewed_at = null, reviewed_by = null, reviewed_by_label = null where id = p_flag;
end $$;

create function public.add_flag_comment(p_flag uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare f public.flags;
begin
  select * into f from public.flags where id = p_flag;
  if f.id is null then raise exception 'Flag not found'; end if;
  perform app.require_owner(f.location_id);
  return app.flag_comment_internal(f, p_body);
end $$;

create function public.update_flag_settings(
  p_location uuid, p_rapid_count int, p_rapid_window_sec int, p_photo_gap_sec int,
  p_photo_span_sec int, p_reuse_bits int, p_labor_ack_min int
) returns void language plpgsql security definer set search_path = public, app as $$
begin
  perform app.require_owner(p_location);
  if p_rapid_count < 2 or p_rapid_window_sec < 1 or p_photo_gap_sec < 0 or p_photo_span_sec < 0
     or p_reuse_bits not between 0 and 16 or p_labor_ack_min < 1 then
    raise exception 'One of the numbers is out of range';
  end if;
  update public.locations set flag_rapid_count = p_rapid_count, flag_rapid_window_sec = p_rapid_window_sec,
    flag_photo_gap_sec = p_photo_gap_sec, flag_photo_span_sec = p_photo_span_sec, flag_reuse_bits = p_reuse_bits,
    flag_labor_ack_min = p_labor_ack_min
  where id = p_location;
end $$;

-- ---------- nightly report ----------
create function app.day_numbers(p_location uuid, p_date date) returns jsonb
language sql stable security definer set search_path = public, app as $$
  with t as (
    select * from public.car_tickets where location_id = p_location and business_date = p_date
  ), closed as (select * from t where status = 'closed'),
  up as (
    select count(distinct li.ticket_id) as sold_tickets, coalesce(sum(li.amount), 0) as revenue
    from public.ticket_line_items li join closed c on c.id = li.ticket_id
    where li.is_upsell and li.removed_at is null
  ), pitched as (
    select count(distinct p.ticket_id) as n from public.ticket_upsell_pitches p join closed c on c.id = p.ticket_id
  )
  select jsonb_build_object(
    'cars', (select count(*) from closed),
    'revenue', (select coalesce(sum(total), 0) from closed),
    'avg_ticket', (select round(avg(total), 2) from closed),
    'upsell_sold_cars', (select sold_tickets from up),
    'upsell_revenue', (select revenue from up),
    'pitched_cars', (select n from pitched),
    'upsell_rate_pct', (select case when count(*) > 0 then round(100.0 * (select sold_tickets from up) / count(*), 1) end from closed),
    'pitch_rate_pct', (select case when count(*) > 0 then round(100.0 * (select n from pitched) / count(*), 1) end from closed)
  )
$$;

create function app.labor_for_date(p_location uuid, p_date date) returns jsonb
language sql stable security definer set search_path = public, app as $$
  with te as (
    select extract(epoch from (coalesce(clock_out_at, now()) - clock_in_at)) / 3600 as hrs,
           coalesce(app.hourly_rate_on(employee_id, p_date), 0) as rate
    from public.time_entries where location_id = p_location and business_date = p_date and voided_at is null
  ), s as (
    select coalesce(sum(total), 0) as sales from public.car_tickets
    where location_id = p_location and business_date = p_date and status = 'closed'
  )
  select jsonb_build_object(
    'sales', (select sales from s),
    'labor_hours', round((select coalesce(sum(hrs), 0) from te), 2),
    'labor_cost', round((select coalesce(sum(hrs * rate), 0) from te), 2),
    'labor_pct', (select case when s.sales > 0 then round((select coalesce(sum(hrs * rate), 0) from te) / s.sales * 100, 1) end from s),
    'people', (select count(*) from public.time_entries where location_id = p_location and business_date = p_date and voided_at is null),
    'target_pct', (select labor_target_pct from public.locations where id = p_location),
    'alerts', (select count(*) from public.labor_alerts where location_id = p_location and business_date = p_date),
    'alerts_acknowledged', (select count(*) from public.labor_alerts where location_id = p_location and business_date = p_date
                            and acknowledged_at is not null)
  )
$$;

-- Everything the owner needs for one day, in one call. Also the payload for the Grok API (Phase 3).
create function public.nightly_report(p_location uuid, p_date date default null) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  v_date date := coalesce(p_date, app.today(p_location));
  l public.locations;
  d public.location_days;
  v jsonb;
begin
  perform app.require_owner(p_location);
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

-- ---------- permissions (same rules as the rest of the app) ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.photos_to_purge(int, int) from authenticated;
revoke execute on function public.mark_photos_purged(uuid[], uuid[]) from authenticated;
revoke execute on function public.ensure_today_all() from authenticated;
revoke execute on function public.seed_setup(uuid, uuid, boolean) from authenticated;
revoke execute on function public.detect_flags_all() from authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;
