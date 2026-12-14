import { getContext } from "@/lib/session";
import { FlagSettingsForm, LaborSettingsForm, SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { supabase, location } = await getContext();
  const { data } = await supabase.from("locations").select("*").eq("id", location.id).single();
  return (
    <>
      <h1 className="h1">{location.name} settings</h1>
      <SettingsForm loc={data} />
      <LaborSettingsForm loc={data} />
      <FlagSettingsForm loc={data} />
    </>
  );
}
