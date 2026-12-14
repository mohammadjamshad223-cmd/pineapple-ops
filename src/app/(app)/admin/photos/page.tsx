import { getContext } from "@/lib/session";
import { SlotEditor } from "./slot-editor";

export const dynamic = "force-dynamic";

export default async function PhotoSlotsPage() {
  const { supabase, location } = await getContext();
  const { data } = await supabase.from("photo_slots").select("*").eq("location_id", location.id).order("sort");
  return (
    <>
      <h1 className="h1">Photo angles</h1>
      <p className="text-sm text-zinc-500">
        Every car needs each active angle BEFORE and AFTER. The hint is shown on the camera screen.
      </p>
      <div className="space-y-2">
        {(data ?? []).map((s) => (
          <SlotEditor key={s.id} slot={s} />
        ))}
        <SlotEditor />
      </div>
    </>
  );
}
