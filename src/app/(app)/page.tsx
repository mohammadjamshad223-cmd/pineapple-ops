import Link from "next/link";
import { getContext } from "@/lib/session";
import { clockedIn, runSummaries } from "@/lib/queries";
import { ClockedInBar } from "@/components/clocked-in";
import { STATUS_LABEL, minutesBetween, duration, time, money } from "@/lib/format";
import { ActionButton, ReasonButton } from "@/components/actions";
import { checkLabor, closeToday, reopenToday } from "@/app/actions/ops";
import { LaborCard } from "@/components/labor-watcher";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { supabase, location, isOwner, me } = await getContext();
  const { data: day, error } = await supabase.rpc("ensure_today", { p_location: location.id });
  if (error) throw new Error(error.message);
  const tz = location.timezone;

  const [people, runs, { data: tickets }, labor] = await Promise.all([
    clockedIn(supabase, location.id),
    runSummaries(supabase, location.id, day.business_date),
    supabase
      .from("car_tickets")
      .select("id, ticket_no, status, make, model, color, opened_at, total")
      .eq("location_id", location.id)
      .eq("business_date", day.business_date)
      .order("ticket_no", { ascending: false }),
    checkLabor(),
  ]);
  const active = (tickets ?? []).filter((t) => !["closed", "void"].includes(t.status));
  const closed = (tickets ?? []).filter((t) => t.status === "closed");

  return (
    <>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-zinc-500">Hi {me.full_name?.split(" ")[0] || "there"}</p>
          <h1 className="h1">{location.name}</h1>
          <p className="text-sm text-zinc-500">
            Hours today {time(day.opens_at, tz)} – {time(day.closes_at, tz)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-extrabold">{closed.length}</p>
          <p className="text-xs font-semibold uppercase text-zinc-500">cars done</p>
        </div>
      </div>

      {day.is_closed ? (
        <div className="card border-2 border-red-300 bg-red-50">
          <p className="text-lg font-extrabold text-red-800">CLOSED TODAY</p>
          <p className="text-sm text-red-800">Reason: {day.closed_reason}</p>
          {isOwner && (
            <div className="mt-3">
              <ActionButton action={reopenToday} className="btn btn-ghost">
                Reopen today
              </ActionButton>
            </div>
          )}
        </div>
      ) : (
        <Link href="/tickets/new" className="btn btn-primary btn-lg w-full text-xl">
          + New Car
        </Link>
      )}

      <ClockedInBar people={people} tz={tz} />
      <LaborCard initial={labor} />

      {active.length > 0 && (
        <div className="card">
          <h2 className="h2 mb-2">Cars in progress</h2>
          <ul className="divide-y divide-zinc-100">
            {active.map((t) => (
              <li key={t.id}>
                <Link href={`/tickets/${t.id}`} className="flex items-center justify-between py-3">
                  <span>
                    <span className="font-bold">#{t.ticket_no}</span> {t.color} {t.make} {t.model}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="chip bg-amber-100 text-amber-900">{STATUS_LABEL[t.status]}</span>
                    <span className="text-sm text-zinc-500">{duration(minutesBetween(t.opened_at, null))}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <h2 className="h2 mb-2">Shift checklists</h2>
        <div className="grid gap-2">
          {runs.map((r) => (
            <Link key={r.id} href={`/checklists/${r.id}`} className="flex items-center justify-between rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
              <span>
                <span className="font-bold">{r.name}</span>
                <span className="block text-xs text-zinc-500">
                  {r.nextDue ? `Next due ${time(r.nextDue, tz)}` : r.done === r.total ? "Complete" : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {r.missed > 0 && <span className="chip bg-red-100 text-red-800">{r.missed} missed</span>}
                <span className="chip bg-zinc-200 text-zinc-800">
                  {r.done}/{r.total}
                </span>
              </span>
            </Link>
          ))}
          {runs.length === 0 && <p className="text-sm text-zinc-500">No shift checklists set up.</p>}
        </div>
      </div>

      {isOwner && (
        <div className="card">
          <p className="text-sm text-zinc-500">Today so far</p>
          <p className="text-2xl font-extrabold">{money(closed.reduce((s, t) => s + Number(t.total), 0))}</p>
          <p className="text-xs text-zinc-500">Full nightly dashboard arrives in Phase 2.</p>
        </div>
      )}

      {!day.is_closed && (
        <div className="pt-4">
          <ReasonButton
            action={closeToday}
            label="Close location for today (rain, etc.)"
            prompt="Why are you closing today? The owner will see this."
            submitLabel="Close for today"
            className="btn btn-ghost w-full text-sm text-zinc-500"
            danger
          />
        </div>
      )}
    </>
  );
}
