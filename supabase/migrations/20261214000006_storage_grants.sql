-- =====================================================================
-- Photo storage, 7-day photo purge, and function permissions
-- =====================================================================

-- Private bucket. Nobody reads it directly: the app hands out short-lived signed URLs
-- after checking the user may see that ticket. Uploads go through the server route.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- ---------- 7-day photo purge (service role only) ----------
-- Photo FILES are removed after 7 days. The photo RECORDS (server timestamp, who took it,
-- fingerprints) are kept forever so timing checks and history still work.
create function public.photos_to_purge(p_days int default 7, p_limit int default 500)
returns table (kind text, id uuid, storage_path text)
language sql stable security definer set search_path = public as $$
  (select 'ticket', p.id, p.storage_path from public.ticket_photos p
   where p.file_deleted_at is null and p.received_at < now() - make_interval(days => p_days)
   order by p.received_at limit p_limit)
  union all
  (select 'checklist', i.id, i.photo_path from public.checklist_run_items i
   where i.photo_path is not null and i.photo_file_deleted_at is null
     and i.photo_received_at < now() - make_interval(days => p_days)
   order by i.photo_received_at limit p_limit)
$$;

create function public.mark_photos_purged(p_ticket_photo_ids uuid[], p_checklist_item_ids uuid[])
returns void language plpgsql security definer set search_path = public, app as $$
begin
  perform set_config('app.actor', 'photo cleanup (7 days)', true);
  update public.ticket_photos set file_deleted_at = now()
  where id = any (coalesce(p_ticket_photo_ids, '{}')) and file_deleted_at is null;
  update public.checklist_run_items set photo_file_deleted_at = now()
  where id = any (coalesce(p_checklist_item_ids, '{}')) and photo_file_deleted_at is null;
end $$;

-- Nightly: make sure tomorrow-morning jobs have a day row even if nobody opened the app.
create function public.ensure_today_all() returns int
language plpgsql security definer set search_path = public, app as $$
declare l record; n int := 0;
begin
  for l in select id from public.locations where active loop
    perform app.ensure_day_internal(l.id, app.today(l.id));
    n := n + 1;
  end loop;
  return n;
end $$;
