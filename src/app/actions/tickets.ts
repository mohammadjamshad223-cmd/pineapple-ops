"use server";
import { redirect } from "next/navigation";
import { callRpc, type ActionResult } from "@/lib/rpc";
import { getContext } from "@/lib/session";

const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return v === null ? null : String(v);
};

export async function openTicket(fd: FormData): Promise<ActionResult> {
  const { location } = await getContext();
  const res = await callRpc<string>("open_ticket", {
    p_location: location.id,
    p_vehicle_class: s(fd, "vehicle_class"),
    p_heavy: fd.get("heavy") === "on",
    p_make: s(fd, "make"),
    p_model: s(fd, "model"),
    p_color: s(fd, "color"),
    p_plate: s(fd, "plate"),
    p_customer_name: s(fd, "customer_name"),
    p_customer_phone: s(fd, "customer_phone"),
    p_member_id: s(fd, "member_id") || null,
  });
  if (!res.ok) return res;
  redirect(`/tickets/${res.data}`);
}

export async function updateVehicle(ticketId: string, fd: FormData) {
  return callRpc("update_ticket_vehicle", {
    p_ticket: ticketId,
    p_vehicle_class: s(fd, "vehicle_class"),
    p_heavy: fd.get("heavy") === "on",
    p_make: s(fd, "make"),
    p_model: s(fd, "model"),
    p_color: s(fd, "color"),
    p_plate: s(fd, "plate"),
    p_customer_name: s(fd, "customer_name"),
    p_customer_phone: s(fd, "customer_phone"),
  });
}

export async function advanceTicket(ticketId: string) {
  return callRpc("advance_ticket", { p_ticket: ticketId });
}

export async function setPackage(ticketId: string, packageId: string) {
  return callRpc("set_ticket_package", { p_ticket: ticketId, p_package: packageId, p_is_upsell: false });
}

export async function addItem(ticketId: string, itemId: string) {
  return callRpc("add_ticket_item", { p_ticket: ticketId, p_item: itemId, p_is_upsell: false });
}

export async function removeItem(lineId: string) {
  return callRpc("remove_ticket_item", { p_line: lineId, p_reason: "Removed by MOD" });
}

export async function setMember(ticketId: string, memberId: string | null) {
  return callRpc("set_ticket_member", { p_ticket: ticketId, p_member: memberId });
}

export async function recordPitch(ticketId: string, itemId: string, accepted: boolean) {
  return callRpc("record_upsell_pitch", { p_ticket: ticketId, p_item: itemId, p_accepted: accepted });
}

export async function recordNoPitch(ticketId: string, fd: FormData) {
  return callRpc("record_no_pitch", { p_ticket: ticketId, p_reason: s(fd, "reason") });
}

export async function applyDiscount(ticketId: string, fd: FormData) {
  const custom = Number(s(fd, "custom_amount") || 0);
  return callRpc("apply_ticket_discount", {
    p_ticket: ticketId,
    p_discount: s(fd, "discount_id") || null,
    p_custom_amount: custom > 0 ? custom : null,
    p_reason: s(fd, "reason"),
  });
}

export async function closeTicket(ticketId: string, payment: "cash" | "card" | "none") {
  return callRpc("close_ticket", { p_ticket: ticketId, p_payment: payment });
}

export async function voidTicket(ticketId: string, fd: FormData) {
  return callRpc("void_ticket", { p_ticket: ticketId, p_reason: s(fd, "reason") });
}
