import { requireOwner } from "@/lib/session";
import { todayIn } from "@/lib/format";
import { OwnerHub } from "./owner-hub";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const { supabase, location } = await requireOwner();
  const today = todayIn(location.timezone);
  const [{ count: openFlags }, { data: closed }] = await Promise.all([
    supabase.from("flags").select("id", { count: "exact", head: true }).eq("location_id", location.id).is("reviewed_at", null),
    supabase.from("car_tickets").select("total").eq("location_id", location.id).eq("business_date", today).eq("status", "closed"),
  ]);
  const revenue = (closed ?? []).reduce((a, t) => a + Number(t.total), 0);
  return <OwnerHub openFlags={openFlags ?? 0} cars={closed?.length ?? 0} revenue={revenue} />;
}
