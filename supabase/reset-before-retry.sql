-- =====================================================================
-- START OVER: removes everything setup-all-in-one.sql created, so it can be run again.
-- ONLY for a brand-new project that has no real data yet. It deletes all app tables.
-- Paste into Supabase → SQL Editor → New query → Run. Then run setup-all-in-one.sql again.
-- =====================================================================
drop trigger if exists on_auth_user_created on auth.users;
drop schema if exists app cascade;
drop view if exists public.checklist_items_v cascade;
drop table if exists
  public.labor_alerts, public.ticket_photos, public.ticket_crew, public.ticket_upsell_pitches,
  public.ticket_line_items, public.checklist_run_items, public.checklist_runs, public.car_tickets,
  public.checklist_template_items, public.checklist_templates, public.photo_slots, public.members,
  public.discounts, public.catalog_prices, public.catalog_items, public.location_days,
  public.time_entries, public.employee_pay_rates, public.employees, public.audit_log,
  public.user_roles, public.profiles, public.locations
  cascade;
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('drop function if exists %s cascade', f.sig);
  end loop;
end $$;
drop type if exists
  public.app_role, public.vehicle_class, public.catalog_kind, public.discount_kind,
  public.checklist_kind, public.checklist_item_type, public.due_anchor, public.ticket_stage,
  public.ticket_status, public.photo_phase, public.line_kind, public.payment_method
  cascade;
select 'Reset done. Now run setup-all-in-one.sql again.' as result;
