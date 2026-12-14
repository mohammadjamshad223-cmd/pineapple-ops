import { getContext } from "@/lib/session";
import type { InventoryDay } from "@/lib/inventory-types";
import { CountForm } from "./count-form";

export const dynamic = "force-dynamic";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; date?: string }>;
}) {
  const { supabase, location, isOwner } = await getContext();
  const sp = await searchParams;
  // Only the owner can open (and fix) a past day's count.
  const date = isOwner && sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : undefined;
  const { data, error } = await supabase.rpc("inventory_day", { p_location: location.id, p_date: date ?? null });
  if (error) throw new Error(error.message);
  const day = data as InventoryDay;
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: location.timezone, hour: "numeric", hourCycle: "h23" }).format(new Date()),
  );
  const kind: "opening" | "closing" =
    sp.kind === "opening" || sp.kind === "closing" ? sp.kind : day.opening_counted === 0 && hour < 14 ? "opening" : "closing";
  return <CountForm day={day} kind={kind} tz={location.timezone} date={date} />;
}
