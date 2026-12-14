import { notFound } from "next/navigation";
import { getContext } from "@/lib/session";
import { ItemEditor } from "./item-editor";
import { NewTemplate } from "../new-template";

export const dynamic = "force-dynamic";

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, location } = await getContext();
  const { data: tpl } = await supabase.from("checklist_templates").select("*").eq("id", id).maybeSingle();
  if (!tpl) notFound();
  const [{ data: items }, { data: pkgs }] = await Promise.all([
    supabase.from("checklist_template_items").select("*").eq("template_id", id).order("sort"),
    supabase.from("catalog_items").select("id, name").eq("location_id", location.id).eq("kind", "package").order("sort"),
  ]);
  return (
    <>
      <h1 className="h1">{tpl.name}</h1>
      <NewTemplate packages={pkgs ?? []} tpl={tpl} />
      <div className="space-y-2">
        {(items ?? []).map((i) => (
          <ItemEditor key={i.id} templateId={id} kind={tpl.kind} item={i} />
        ))}
        <ItemEditor templateId={id} kind={tpl.kind} />
      </div>
    </>
  );
}
