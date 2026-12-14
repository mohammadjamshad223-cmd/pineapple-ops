"use server";
// Owner-only settings. The database re-checks the owner role on every call.
import { callRpc, type ActionResult } from "@/lib/rpc";
import { getContext } from "@/lib/session";
import { fromLocalInput } from "@/lib/format";

const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return v === null || v === "" ? null : String(v);
};
const num = (fd: FormData, k: string) => (s(fd, k) === null ? null : Number(s(fd, k)));
const bool = (fd: FormData, k: string) => fd.get(k) === "on";

export async function saveEmployee(fd: FormData) {
  const { location } = await getContext();
  return callRpc("save_employee", {
    p_location: location.id,
    p_id: s(fd, "id"),
    p_full_name: s(fd, "full_name"),
    p_phone: s(fd, "phone"),
    p_hire_date: s(fd, "hire_date"),
    p_active: fd.has("active_present") ? bool(fd, "active") : true,
    p_hourly_rate: num(fd, "hourly_rate"),
  });
}

export async function editTimeEntry(entryId: string, fd: FormData) {
  const { location } = await getContext();
  return callRpc("edit_time_entry", {
    p_id: entryId,
    p_clock_in_at: fromLocalInput(String(fd.get("clock_in_at")), location.timezone),
    p_clock_out_at: s(fd, "clock_out_at") ? fromLocalInput(String(fd.get("clock_out_at")), location.timezone) : null,
    p_reason: s(fd, "reason"),
  });
}

export async function addTimeEntry(employeeId: string, fd: FormData) {
  const { location } = await getContext();
  return callRpc("add_time_entry", {
    p_employee: employeeId,
    p_clock_in_at: fromLocalInput(String(fd.get("clock_in_at")), location.timezone),
    p_clock_out_at: fromLocalInput(String(fd.get("clock_out_at")), location.timezone),
    p_reason: s(fd, "reason"),
  });
}

export async function voidTimeEntry(entryId: string, fd: FormData) {
  return callRpc("void_time_entry", { p_id: entryId, p_reason: s(fd, "reason") });
}

export async function saveCatalogItem(fd: FormData) {
  const { location } = await getContext();
  const prices: Record<string, number> = {};
  for (const c of ["sedan", "mid_suv", "minivan", "truck_large_suv"]) {
    const v = s(fd, `price_${c}`);
    if (v !== null) prices[c] = Number(v);
  }
  return callRpc("save_catalog_item", {
    p_location: location.id,
    p_id: s(fd, "id"),
    p_kind: s(fd, "kind"),
    p_name: s(fd, "name"),
    p_description: s(fd, "description"),
    p_sort: num(fd, "sort"),
    p_active: bool(fd, "active"),
    p_heavy_surcharge: num(fd, "heavy_surcharge") ?? 0,
    p_member_discount_pct: num(fd, "member_discount_pct") ?? 0,
    p_min_minutes: num(fd, "min_minutes"),
    p_prices: prices,
  });
}

export async function saveDiscount(fd: FormData) {
  const { location } = await getContext();
  return callRpc("save_discount", {
    p_location: location.id,
    p_id: s(fd, "id"),
    p_name: s(fd, "name"),
    p_kind: s(fd, "kind"),
    p_value: num(fd, "value"),
    p_active: bool(fd, "active"),
  });
}

export async function savePhotoSlot(fd: FormData) {
  const { location } = await getContext();
  return callRpc("save_photo_slot", {
    p_location: location.id,
    p_id: s(fd, "id"),
    p_label: s(fd, "label"),
    p_hint: s(fd, "hint"),
    p_grp: s(fd, "grp"),
    p_sort: num(fd, "sort"),
    p_active: bool(fd, "active"),
  });
}

export async function saveTemplate(fd: FormData) {
  const { location } = await getContext();
  return callRpc("save_checklist_template", {
    p_location: location.id,
    p_id: s(fd, "id"),
    p_kind: s(fd, "kind"),
    p_name: s(fd, "name"),
    p_package_id: s(fd, "package_id"),
    p_active: fd.has("active_present") ? bool(fd, "active") : true,
    p_sort: num(fd, "sort"),
  });
}

export async function saveTemplateItem(templateId: string, fd: FormData) {
  const { location } = await getContext();
  const type = s(fd, "item_type") ?? "check";
  const options =
    type === "choice"
      ? String(fd.get("options") ?? "")
          .split("\n")
          .map((o) => o.trim())
          .filter(Boolean)
      : null;
  const anchor = s(fd, "due_anchor");
  return callRpc("save_checklist_template_item", {
    p_location: location.id,
    p_id: s(fd, "id"),
    p_template_id: templateId,
    p_label: s(fd, "label"),
    p_item_type: type,
    p_options: options,
    p_photo_required: bool(fd, "photo_required"),
    p_due_anchor: anchor,
    p_due_offset_min: anchor === "fixed" ? null : num(fd, "due_offset_min") ?? 0,
    p_due_time: anchor === "fixed" ? s(fd, "due_time") : null,
    p_ticket_stage: s(fd, "ticket_stage"),
    p_sort: num(fd, "sort"),
    p_active: fd.has("active_present") ? bool(fd, "active") : true,
  });
}

export async function saveLocationSettings(fd: FormData) {
  const { location } = await getContext();
  return callRpc("update_location_settings", {
    p_location: location.id,
    p_dst_open: s(fd, "hours_dst_open"),
    p_dst_close: s(fd, "hours_dst_close"),
    p_std_open: s(fd, "hours_std_open"),
    p_std_close: s(fd, "hours_std_close"),
    p_google_review_url: s(fd, "google_review_url"),
  });
}

export async function saveLaborSettings(fd: FormData) {
  const { location } = await getContext();
  return callRpc("update_labor_settings", {
    p_location: location.id,
    p_target_pct: num(fd, "labor_target_pct"),
    p_grace_min: num(fd, "labor_alert_grace_min"),
  });
}

// ---------- Phase 2: flags ----------
export async function reviewFlag(flagId: string, note?: string) {
  return callRpc("review_flag", { p_flag: flagId, p_note: note ?? null }, ["/admin", "/"]);
}

export async function reopenFlag(flagId: string) {
  return callRpc("reopen_flag", { p_flag: flagId }, ["/admin", "/"]);
}

export async function addFlagComment(flagId: string, body: string) {
  return callRpc("add_flag_comment", { p_flag: flagId, p_body: body }, ["/admin"]);
}

export async function saveFlagSettings(fd: FormData) {
  const { location } = await getContext();
  return callRpc("update_flag_settings", {
    p_location: location.id,
    p_rapid_count: num(fd, "flag_rapid_count"),
    p_rapid_window_sec: num(fd, "flag_rapid_window_sec"),
    p_photo_gap_sec: num(fd, "flag_photo_gap_sec"),
    p_photo_span_sec: num(fd, "flag_photo_span_sec"),
    p_reuse_bits: num(fd, "flag_reuse_bits"),
    p_labor_ack_min: num(fd, "flag_labor_ack_min"),
  }, ["/admin"]);
}

export async function saveInventoryItem(fd: FormData) {
  const { location } = await getContext();
  return callRpc(
    "save_inventory_item",
    {
      p_location: location.id,
      p_id: s(fd, "id"),
      p_name: s(fd, "name"),
      p_category: s(fd, "category"),
      p_unit: s(fd, "unit"),
      p_low_level: num(fd, "low_level"),
      p_sort: num(fd, "sort"),
      p_active: fd.has("active_present") ? bool(fd, "active") : true,
    },
    ["/admin/inventory", "/inventory"],
  );
}

/** Make a new API key. The full key is returned ONCE and never stored. */
export async function createApiKey(fd: FormData): Promise<ActionResult<{ key: string }>> {
  const { location } = await requireOwnerCtx();
  const { generateApiKey } = await import("@/lib/api");
  const k = generateApiKey();
  const res = await callRpc(
    "create_api_key",
    {
      p_location: location.id,
      p_label: s(fd, "label"),
      p_key_hash: k.hash,
      p_prefix: k.prefix,
      p_include_wages: bool(fd, "include_wages"),
      p_can_write: bool(fd, "can_write"),
    },
    ["/admin/api-keys"],
  );
  if (!res.ok) return res;
  return { ok: true, data: { key: k.key } };
}

export async function revokeApiKey(id: string) {
  return callRpc("revoke_api_key", { p_id: id }, ["/admin/api-keys"]);
}

async function requireOwnerCtx() {
  const ctx = await getContext();
  if (!ctx.isOwner) throw new Error("Owner only");
  return ctx;
}
