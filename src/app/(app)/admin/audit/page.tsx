import Link from "next/link";
import { getContext } from "@/lib/session";
import { dateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const TABLE_LABEL: Record<string, string> = {
  car_tickets: "Car ticket",
  ticket_line_items: "Ticket item",
  ticket_photos: "Photo",
  ticket_upsell_pitches: "Upsell pitch",
  ticket_crew: "Ticket crew",
  checklist_run_items: "Checklist item",
  checklist_runs: "Checklist",
  time_entries: "Time clock",
  employees: "Employee",
  employee_pay_rates: "Pay rate",
  catalog_items: "Menu item",
  catalog_prices: "Price",
  discounts: "Discount",
  members: "Member",
  location_days: "Day open/closed",
  locations: "Location",
  checklist_templates: "Checklist template",
  checklist_template_items: "Checklist template item",
  photo_slots: "Photo angle",
  profiles: "User",
  user_roles: "User role",
};

const SKIP_KEYS = new Set(["status_changed_at", "subtotal", "discount_total", "total"]);

function fmt(v: unknown) {
  if (v === null || v === undefined) return "∅";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ show?: string; page?: string }> }) {
  const { supabase, location } = await getContext();
  const sp = await searchParams;
  const all = sp.show === "all";
  const page = Math.max(0, Number(sp.page ?? 0));
  let q = supabase
    .from("audit_log")
    .select("id, at, actor_label, table_name, row_id, action, changed, reason, new_data")
    .eq("location_id", location.id)
    .order("at", { ascending: false })
    .range(page * 100, page * 100 + 99);
  if (!all) q = q.eq("action", "update");
  const { data } = await q;

  return (
    <>
      <h1 className="h1">Audit log</h1>
      <p className="text-sm text-zinc-500">
        Every change is recorded permanently. Nobody, including the owner, can edit or delete this log.
      </p>
      <div className="flex gap-2">
        <Link href="/admin/audit" className={`btn ${all ? "btn-ghost" : "btn-dark"} flex-1 text-sm`}>
          Changes only
        </Link>
        <Link href="/admin/audit?show=all" className={`btn ${all ? "btn-dark" : "btn-ghost"} flex-1 text-sm`}>
          Everything
        </Link>
      </div>
      <div className="space-y-2">
        {(data ?? []).map((r) => (
          <div key={r.id} className="card text-sm">
            <div className="flex justify-between gap-2">
              <span className="font-bold">
                {TABLE_LABEL[r.table_name] ?? r.table_name} {r.action === "insert" ? "created" : "changed"}
              </span>
              <span className="shrink-0 text-xs text-zinc-500">{dateTime(r.at, location.timezone)}</span>
            </div>
            <p className="text-xs text-zinc-500">by {r.actor_label ?? "system"}</p>
            {r.reason && <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-amber-900">Reason: {r.reason}</p>}
            {r.changed && (
              <ul className="mt-1 space-y-0.5 font-mono text-xs">
                {Object.entries(r.changed as Record<string, { old: unknown; new: unknown }>)
                  .filter(([k]) => !SKIP_KEYS.has(k))
                  .map(([k, v]) => (
                    <li key={k}>
                      <span className="font-bold">{k}</span>: <span className="text-red-700">{fmt(v.old)}</span> →{" "}
                      <span className="text-emerald-700">{fmt(v.new)}</span>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      <div className="flex justify-between">
        {page > 0 ? (
          <Link className="btn btn-ghost" href={`/admin/audit?${all ? "show=all&" : ""}page=${page - 1}`}>
            ‹ Newer
          </Link>
        ) : (
          <span />
        )}
        {(data ?? []).length === 100 && (
          <Link className="btn btn-ghost" href={`/admin/audit?${all ? "show=all&" : ""}page=${page + 1}`}>
            Older ›
          </Link>
        )}
      </div>
    </>
  );
}
