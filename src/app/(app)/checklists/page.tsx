import Link from "next/link";
import { getContext } from "@/lib/session";
import { runSummaries } from "@/lib/queries";
import { time } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ChecklistsPage() {
  const { supabase, location } = await getContext();
  const { data: day } = await supabase.rpc("ensure_today", { p_location: location.id });
  const runs = await runSummaries(supabase, location.id, day.business_date);
  return (
    <>
      <h1 className="h1">Today&apos;s checklists</h1>
      {day.is_closed && <p className="card bg-red-50 text-red-800">Location is closed today. Checklists are excused.</p>}
      <div className="space-y-3">
        {runs.map((r) => (
          <Link key={r.id} href={`/checklists/${r.id}`} className="card block">
            <div className="flex items-center justify-between">
              <span className="text-lg font-bold">{r.name}</span>
              <span className="chip bg-zinc-200 text-zinc-800">
                {r.done}/{r.total}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100">
              <div className="h-full bg-emerald-500" style={{ width: `${(r.done / Math.max(r.total, 1)) * 100}%` }} />
            </div>
            <p className="mt-2 text-sm text-zinc-500">
              {r.missed > 0 && <span className="font-bold text-red-700">{r.missed} MISSED · </span>}
              {r.late > 0 && <span className="font-bold text-amber-700">{r.late} late · </span>}
              {r.nextDue ? `Next due ${time(r.nextDue, location.timezone)}` : ""}
            </p>
          </Link>
        ))}
      </div>
    </>
  );
}
