import { notFound } from "next/navigation";
import { getContext } from "@/lib/session";
import type { ChecklistItem } from "@/lib/queries";
import { ChecklistItemRow } from "@/components/checklist-item";
import { signPhotoPaths } from "@/lib/photos";
import { Figure } from "@/components/figure";

export const dynamic = "force-dynamic";

export default async function RunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const { supabase, location } = await getContext();
  const { data: items } = await supabase
    .from("checklist_items_v")
    .select("*")
    .eq("run_id", runId)
    .neq("status", "removed")
    .order("sort");
  if (!items?.length) notFound();
  const list = items as ChecklistItem[];
  const urls = await signPhotoPaths(list.map((i) => i.photo_file_deleted_at ? null : i.photo_path));
  const done = list.filter((i) => i.completed_at).length;

  return (
    <>
      <div className="flex items-end justify-between">
        <h1 className="h1">{list[0].run_name}</h1>
        <span className="text-lg font-bold tabular-nums">
          {done}/{list.length}
        </span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-zinc-200">
        <div
          className={`rounded-full transition-[width] duration-700 ease-out ${done === list.length ? "bg-emerald-500" : "bg-brand"}`}
          style={{ width: `${(done / list.length) * 100}%` }}
        />
      </div>
      {done === list.length && (
        <div className="card text-center">
          <Figure name="Settle" label="Pieces settled into place" size={150} />
          <p className="text-xl font-extrabold">All done</p>
          <p className="text-sm text-zinc-500">Every item on this list is checked off.</p>
        </div>
      )}
      <p className="text-sm text-zinc-500">
        Do each task, then check it off. Every check gets a server timestamp; checking several in a few seconds gets flagged.
      </p>
      <div className="space-y-2">
        {list.map((i) => (
          <ChecklistItemRow key={i.id} item={i} tz={location.timezone} photoUrl={i.photo_path ? urls[i.photo_path] : undefined} />
        ))}
      </div>
    </>
  );
}
