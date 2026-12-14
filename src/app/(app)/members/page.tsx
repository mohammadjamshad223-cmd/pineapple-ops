import { getContext } from "@/lib/session";
import { MembersClient } from "./members-client";

export const dynamic = "force-dynamic";

export default async function MembersPage() {
  const { supabase, location } = await getContext();
  const { data } = await supabase
    .from("members")
    .select("id, full_name, phone, plate, vehicle, tier, active, joined_on")
    .eq("location_id", location.id)
    .order("full_name");
  return (
    <>
      <h1 className="h1">Members</h1>
      <MembersClient members={data ?? []} />
    </>
  );
}
