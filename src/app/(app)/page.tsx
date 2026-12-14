import Link from "next/link";
import { getContext } from "@/lib/session";
import { clockedIn, runSummaries } from "@/lib/queries";
import { ClockedInBar } from "@/components/clocked-in";
import { STATUS_LABEL, minutesBetween, duration, time, money } from "@/lib/format";
import { ActionButton, ReasonButton } from "@/components/actions";
import { checkLabor, closeToday, reopenToday } from "@/app/actions/ops";
import { LaborCard } from "@/components/labor-watcher";
import { Figure } from "@/components/figure";
import { PlusIcon, ChevronRightIcon, ChartBarIcon, CheckCircleIcon, ArchiveBoxIcon } from "@heroicons/react/24/solid";
import type { InventoryDay } from "@/lib/inventory-types";

// How far along a car is, for the little progress bar on each row.
const STEP: Record<string, number> = { before_photos: 1, package: 2, service: 3, after_photos: 4, closing: 5 };

export const dynamic = "force-dynamic";

export default async function Home() {
  const { supabase, location, isOwner, me } = await getContext();
  const { data: day, error } = await supabase.rpc("ensure_today", { p_location: location.id });
  if (error) throw new Error(error.message);
  const tz = location.timezone;

  const [people, runs, { data: tickets }, labor, { data: inv }] = await Promise.all([
    clockedIn(supabase, location.id),
    runSummaries(supabase, location.id, day.business_date),
    supabase
      .from("car_tickets")
      .select("id, ticket_no, status, make, model, color, opened_at, total")
      .eq("location_id", location.id)
      .eq("business_date", day.business_date)
      .order("ticket_no", { ascending: false }),
    checkLabor(),
    supabase.rpc("inventory_day", { p_location: location.id }),
  ]);
  const inventory = inv as InventoryDay | null;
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
        <Link href="/tickets/new" className="btn btn-primary btn-lg w-full gap-3 text-xl">
          <span className="flex size-9 items-center justify-center rounded-full bg-black/10">
            <PlusIcon className="size-6" />
          </span>
          New Car
        </Link>
      )}

      <ClockedInBar people={people} tz={tz} />
      <LaborCard initial={labor} />

      {!day.is_closed && (
        <div className="card">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="h2">Cars in progress</h2>
            {active.length > 0 && <span className="chip bg-zinc-900 text-white">{active.length}</span>}
          </div>
          {active.length === 0 ? (
            <div className="py-2 text-center">
              <Figure name="Slow" label="Empty conveyor belt" size={150} />
              <p className="font-semibold">No cars on the line</p>
              <p className="text-sm text-zinc-500">Tap New Car when the next one pulls in.</p>
            </div>
          ) : (
            <ul className="-mx-2">
              {active.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/tickets/${t.id}`}
                    className="press flex items-center gap-3 rounded-2xl px-2 py-3 transition-colors hover:bg-zinc-50 active:bg-zinc-100"
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand/20 text-base font-extrabold text-black">
                      {t.ticket_no}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {t.color} {t.make} {t.model}
                      </span>
                      <span className="mt-1 flex items-center gap-2">
                        <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100">
                          <span
                            className="rounded-full bg-brand transition-all duration-500"
                            style={{ width: `${((STEP[t.status] ?? 0) / 5) * 100}%` }}
                          />
                        </span>
                        <span className="shrink-0 text-xs font-semibold text-zinc-500">{STATUS_LABEL[t.status]}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs tabular-nums text-zinc-500">
                      {duration(minutesBetween(t.opened_at, null))}
                    </span>
                    <ChevronRightIcon className="size-4 shrink-0 text-zinc-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="card">
        <h2 className="h2 mb-2">Shift checklists</h2>
        <div className="grid gap-2">
          {runs.map((r) => (
            <Link
              key={r.id}
              href={`/checklists/${r.id}`}
              className="press block rounded-2xl bg-zinc-50 p-3 ring-1 ring-black/5 transition-colors hover:bg-zinc-100"
            >
              <span className="flex items-center justify-between">
                <span>
                  <span className="font-bold">{r.name}</span>
                  <span className="block text-xs text-zinc-500">
                    {r.nextDue ? `Next due ${time(r.nextDue, tz)}` : r.done === r.total ? "Complete ✓" : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {r.missed > 0 && <span className="chip bg-red-100 text-red-800">{r.missed} missed</span>}
                  <span className="text-sm font-bold tabular-nums">
                    {r.done}/{r.total}
                  </span>
                </span>
              </span>
              <span className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-zinc-200">
                <span
                  className={`rounded-full transition-all duration-500 ${r.missed ? "bg-red-500" : r.done === r.total ? "bg-emerald-500" : "bg-brand"}`}
                  style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }}
                />
              </span>
            </Link>
          ))}
          {runs.length === 0 && <p className="text-sm text-zinc-500">No shift checklists set up.</p>}
        </div>
      </div>

      {!day.is_closed && inventory && inventory.items_total > 0 && (
        <div className="card">
          <div className="mb-2 flex items-center gap-2">
            <ArchiveBoxIcon className="size-5 text-zinc-400" />
            <h2 className="h2">Inventory</h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["opening", "closing"] as const).map((k) => {
              const at = k === "opening" ? inventory.opening_counted_at : inventory.closing_counted_at;
              return (
                <Link
                  key={k}
                  href={`/inventory?kind=${k}`}
                  className={`press rounded-2xl p-3 ring-1 transition-colors ${
                    at ? "bg-emerald-50 ring-emerald-200" : "bg-zinc-50 ring-black/5 hover:bg-zinc-100"
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-bold">
                    {at && <CheckCircleIcon className="size-4 text-emerald-600" />}
                    {k === "opening" ? "Opening count" : "Closing count"}
                  </span>
                  <span className="block text-xs text-zinc-500">{at ? `Done ${time(at, tz)}` : "Tap to count"}</span>
                </Link>
              );
            })}
          </div>
          {inventory.low.length > 0 && (
            <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
              Running low: {inventory.low.join(", ")}
            </p>
          )}
        </div>
      )}

      {isOwner && (
        <Link href="/admin/report" className="press card flex items-center gap-4 bg-zinc-900 text-white ring-0">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand text-black">
            <ChartBarIcon className="size-6" />
          </span>
          <span className="flex-1">
            <span className="block text-sm text-zinc-400">Today so far</span>
            <span className="block text-2xl font-extrabold tabular-nums">
              {money(closed.reduce((s, t) => s + Number(t.total), 0))}
            </span>
            <span className="block text-xs text-zinc-400">Open the nightly report</span>
          </span>
          <ChevronRightIcon className="size-5 text-zinc-500" />
        </Link>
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
