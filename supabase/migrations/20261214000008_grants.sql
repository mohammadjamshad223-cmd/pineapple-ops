-- =====================================================================
-- Function permissions. Runs last so it covers every function above.
-- =====================================================================
-- Nobody who isn't signed in can call anything.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

-- Server-only jobs (photo cleanup, nightly day setup, seeding): service role only.
revoke execute on function public.photos_to_purge(int, int) from authenticated;
revoke execute on function public.mark_photos_purged(uuid[], uuid[]) from authenticated;
revoke execute on function public.ensure_today_all() from authenticated;
revoke execute on function public.seed_setup(uuid, uuid, boolean) from authenticated;

-- Internal helpers are not part of the API.
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;

-- Logged-in users may only READ tables (through RLS). Writes go through the functions.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on all tables in schema public from anon;
