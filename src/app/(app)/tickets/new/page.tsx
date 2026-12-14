import { getContext } from "@/lib/session";
import { NewTicketForm } from "./new-ticket-form";

export const dynamic = "force-dynamic";

export default async function NewTicketPage() {
  const { supabase, location } = await getContext();
  const { data: members } = await supabase
    .from("members")
    .select("id, full_name, plate, vehicle, tier")
    .eq("location_id", location.id)
    .eq("active", true)
    .order("full_name");
  return (
    <>
      <h1 className="h1">New car</h1>
      <NewTicketForm members={members ?? []} />
    </>
  );
}
