"use server";
// Actions the MOD (and owner) use all day: time clock, day status, checklists, members.
import { callRpc, type ActionResult } from "@/lib/rpc";
import { getContext } from "@/lib/session";

export async function clockIn(employeeId: string) {
  return callRpc("clock_in", { p_employee: employeeId });
}

export async function clockOut(employeeId: string) {
  return callRpc("clock_out", { p_employee: employeeId });
}

export async function closeToday(fd: FormData) {
  const { location } = await getContext();
  return callRpc("set_day_closed", { p_location: location.id, p_closed: true, p_reason: String(fd.get("reason") ?? "") });
}

export async function reopenToday() {
  const { location } = await getContext();
  return callRpc("set_day_closed", { p_location: location.id, p_closed: false, p_reason: "Reopened by owner" });
}

export async function completeItem(itemId: string, value?: string | null): Promise<ActionResult> {
  return callRpc("complete_checklist_item", { p_item: itemId, p_value: value ?? null, p_photo: null });
}

export async function saveMember(fd: FormData) {
  const { location } = await getContext();
  return callRpc("save_member", {
    p_location: location.id,
    p_id: (fd.get("id") as string) || null,
    p_full_name: fd.get("full_name"),
    p_phone: fd.get("phone"),
    p_plate: fd.get("plate"),
    p_vehicle: fd.get("vehicle"),
    p_tier: fd.get("tier"),
    p_active: fd.get("active") === null ? true : fd.get("active") === "on",
  });
}

export type LaborStatus = {
  business_date: string;
  is_closed: boolean;
  target_pct: number;
  minutes_open: number;
  sales: number;
  clocked_in: number;
  current_pct: number | null;
  projected_pct: number | null;
  projected_sales: number | null;
  labor_cost?: number;
  projected_labor?: number;
  over: boolean;
  alert: { id: string; created_at: string; projected_pct: number | null } | null;
};

export async function checkLabor(): Promise<LaborStatus | null> {
  const { supabase, location } = await getContext();
  const { data, error } = await supabase.rpc("labor_check", { p_location: location.id });
  if (error) return null;
  return data as LaborStatus;
}

export async function acknowledgeLaborAlert(alertId: string) {
  return callRpc("acknowledge_labor_alert", { p_alert: alertId }, []);
}

/** Save an opening or closing inventory count. counts: item id → quantity (blank = skip). */
export async function saveInventoryCount(
  kind: "opening" | "closing",
  counts: { item_id: string; quantity: number }[],
  date?: string,
): Promise<ActionResult<number>> {
  const { location } = await getContext();
  return callRpc<number>(
    "save_inventory_count",
    { p_location: location.id, p_kind: kind, p_counts: counts, p_date: date ?? null },
    ["/", "/inventory", "/admin/inventory", "/admin/report"],
  );
}
