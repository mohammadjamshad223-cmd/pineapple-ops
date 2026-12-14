import Link from "next/link";
import { getContext } from "@/lib/session";
import { NewTemplate } from "./new-template";

export const dynamic = "force-dynamic";

const KIND: Record<string, string> = { opening: "Opening", mid: "Mid-shift", closing: "Closing", ticket: "Per car" };

export default async function ChecklistTemplatesPage() {
  const { supabase, location } = await getContext();
  const [{ data: tpls }, { data: items }, { data: pkgs }] = await Promise.all([
    supabase.from("checklist_templates").select("*").eq("location_id", location.id).order("sort"),
    supabase.from("checklist_template_items").select("template_id, active").eq("location_id", location.id),
    supabase.from("catalog_items").select("id, name").eq("location_id", location.id).eq("kind", "package").order("sort"),
  ]);
  const count = (id: string) => (items ?? []).filter((i) => i.template_id === id && i.active).length;
  const pkgName = (id: string | null) => (id ? pkgs?.find((p) => p.id === id)?.name : null);
  return (
    <>
      <h1 className="h1">Checklists</h1>
      <p className="text-sm text-zinc-500">
        Shift checklist changes take effect from tomorrow (today&apos;s list is already set). Per-car changes apply to new cars.
      </p>
      {["opening", "mid", "closing", "ticket"].map((k) => (
        <section key={k} className="space-y-2">
          <h2 className="h2">{KIND[k]}</h2>
          {(tpls ?? [])
            .filter((t) => t.kind === k)
            .map((t) => (
              <Link key={t.id} href={`/admin/checklists/${t.id}`} className={`card flex justify-between ${t.active ? "" : "opacity-50"}`}>
                <span>
                  <span className="font-bold">{t.name}</span>
                  <span className="block text-xs text-zinc-500">
                    {k === "ticket" ? (pkgName(t.package_id) ? `Only for ${pkgName(t.package_id)}` : "Every car") : ""}
                  </span>
                </span>
                <span className="text-sm">{count(t.id)} items</span>
              </Link>
            ))}
        </section>
      ))}
      <NewTemplate packages={pkgs ?? []} />
    </>
  );
}
