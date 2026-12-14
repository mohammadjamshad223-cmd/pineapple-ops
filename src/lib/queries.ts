import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function clockedIn(supabase: SupabaseClient, locationId: string) {
  const { data } = await supabase
    .from("time_entries")
    .select("id, clock_in_at, employee:employees(id, full_name)")
    .eq("location_id", locationId)
    .is("clock_out_at", null)
    .is("voided_at", null)
    .order("clock_in_at");
  return (data ?? []).map((r) => {
    const e = r.employee as unknown as { id: string; full_name: string };
    return { id: e.id, name: e.full_name, since: r.clock_in_at as string, entryId: r.id as string };
  });
}

export type ChecklistItem = {
  id: string;
  run_id: string;
  label: string;
  item_type: "check" | "choice" | "upsell_pitch";
  options: string[] | null;
  photo_required: boolean;
  ticket_stage: "package" | "service" | "closing" | null;
  due_at: string | null;
  sort: number;
  completed_at: string | null;
  completed_by_name: string | null;
  value: string | null;
  photo_path: string | null;
  photo_file_deleted_at: string | null;
  status: "done" | "late" | "missed" | "pending" | "excused" | "removed";
  kind: string;
  run_name: string;
  business_date: string;
};

export async function runSummaries(supabase: SupabaseClient, locationId: string, date: string) {
  const { data } = await supabase
    .from("checklist_items_v")
    .select("run_id, run_name, kind, status, due_at")
    .eq("location_id", locationId)
    .eq("business_date", date)
    .is("ticket_id", null);
  const runs = new Map<string, { id: string; name: string; kind: string; total: number; done: number; late: number; missed: number; nextDue: string | null }>();
  for (const r of data ?? []) {
    const cur = runs.get(r.run_id) ?? { id: r.run_id, name: r.run_name, kind: r.kind, total: 0, done: 0, late: 0, missed: 0, nextDue: null };
    cur.total++;
    if (r.status === "done") cur.done++;
    if (r.status === "late") { cur.done++; cur.late++; }
    if (r.status === "missed") cur.missed++;
    if (r.status === "pending" && r.due_at && (!cur.nextDue || r.due_at < cur.nextDue)) cur.nextDue = r.due_at;
    runs.set(r.run_id, cur);
  }
  const order = { opening: 1, mid: 2, closing: 3 } as Record<string, number>;
  return [...runs.values()].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
}
