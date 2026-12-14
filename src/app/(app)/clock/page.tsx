import Link from "next/link";
import { getContext } from "@/lib/session";
import { ActionButton } from "@/components/actions";
import { clockIn, clockOut } from "@/app/actions/ops";
import { time, duration, minutesBetween, todayIn } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ClockPage() {
  const { supabase, location } = await getContext();
  const tz = location.timezone;
  const today = todayIn(tz);
  const [{ data: employees }, { data: entries }] = await Promise.all([
    supabase.from("employees").select("id, full_name").eq("location_id", location.id).eq("active", true).order("full_name"),
    supabase
      .from("time_entries")
      .select("id, employee_id, clock_in_at, clock_out_at")
      .eq("location_id", location.id)
      .eq("business_date", today)
      .is("voided_at", null)
      .order("clock_in_at"),
  ]);

  return (
    <>
      <div className="flex items-end justify-between gap-2">
        <h1 className="h1">Time clock</h1>
        <Link href="/employees" className="press btn btn-ghost px-3 text-sm">
          Employees & pay
        </Link>
      </div>
      <p className="text-sm text-zinc-500">Tap to clock people in and out. Times are recorded by the server.</p>
      <div className="space-y-3">
        {(employees ?? []).map((e) => {
          const mine = (entries ?? []).filter((t) => t.employee_id === e.id);
          const open = mine.find((t) => !t.clock_out_at);
          const mins = mine.reduce((s, t) => s + minutesBetween(t.clock_in_at, t.clock_out_at), 0);
          return (
            <div key={e.id} className={`card flex items-center justify-between gap-3 ${open ? "ring-2 ring-emerald-400" : ""}`}>
              <div>
                <p className="text-lg font-bold">{e.full_name}</p>
                <p className="text-sm text-zinc-500">
                  {open ? (
                    <span className="font-semibold text-emerald-700">In since {time(open.clock_in_at, tz)}</span>
                  ) : mine.length ? (
                    `Out at ${time(mine[mine.length - 1].clock_out_at, tz)}`
                  ) : (
                    "Not in today"
                  )}
                  {mins > 0 && ` · ${duration(mins)} today`}
                </p>
              </div>
              <div className="w-36 shrink-0">
                {open ? (
                  <ActionButton action={clockOut.bind(null, e.id)} className="btn btn-danger btn-lg w-full">
                    Clock Out
                  </ActionButton>
                ) : (
                  <ActionButton action={clockIn.bind(null, e.id)} className="btn btn-green btn-lg w-full">
                    Clock In
                  </ActionButton>
                )}
              </div>
            </div>
          );
        })}
        {(employees ?? []).length === 0 && <p className="card text-zinc-500">No employees yet. Tap Employees & pay to add them.</p>}
      </div>
    </>
  );
}
