import Link from "next/link";
import { requireOwner } from "@/lib/session";
import { todayIn, money, dayLabel } from "@/lib/format";
import { laborRangeFromParams, type LaborRange } from "@/lib/labor-types";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";

export const dynamic = "force-dynamic";

const PRESETS = [
  ["this-week", "This week"],
  ["last-week", "Last week"],
  ["2-weeks", "2 weeks"],
  ["month", "Month"],
] as const;

export default async function LaborPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; range?: string }>;
}) {
  const { supabase, location } = await requireOwner();
  const today = todayIn(location.timezone);
  const { from, to, preset } = laborRangeFromParams(await searchParams, today);
  const { data, error } = await supabase.rpc("labor_report", { p_location: location.id, p_from: from, p_to: to });
  if (error) {
    return (
      <div className="card">
        <p className="font-semibold text-red-700">{error.message}</p>
        <Link href="/admin/labor" className="btn btn-ghost mt-3">
          Back to this week
        </Link>
      </div>
    );
  }
  const r = data as LaborRange;
  const t = r.totals;
  const over = t.labor_pct !== null && t.labor_pct > r.target_pct;

  return (
    <>
      <div>
        <h1 className="h1">Labor</h1>
        <p className="text-sm text-zinc-500">
          {dayLabel(from)} – {dayLabel(to)}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-zinc-200/70 p-1">
        {PRESETS.map(([k, label]) => (
          <Link
            key={k}
            href={`/admin/labor?range=${k}`}
            className={`press rounded-xl px-1 py-2 text-center text-xs font-bold sm:text-sm ${
              preset === k ? "bg-white shadow-sm" : "text-zinc-500"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      <form className="card grid grid-cols-2 gap-2 p-3" action="/admin/labor">
        <div className="min-w-0">
          <label className="label">From</label>
          <input type="date" name="from" defaultValue={from} max={today} className="input w-full min-w-0" />
        </div>
        <div className="min-w-0">
          <label className="label">To</label>
          <input type="date" name="to" defaultValue={to} max={today} className="input w-full min-w-0" />
        </div>
        <button className="btn btn-dark col-span-2">Show these days</button>
      </form>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Labor %" value={t.labor_pct === null ? "—" : `${t.labor_pct}%`} sub={`target ${r.target_pct}%`} warn={over} />
        <Stat label="Labor cost" value={money(t.labor_cost)} sub={`${t.labor_hours} hours`} />
        <Stat label="Sales" value={money(t.sales)} sub={`${t.cars} cars`} />
        <Stat
          label="Cars per labor hour"
          value={t.cars_per_labor_hour === null ? "—" : String(t.cars_per_labor_hour)}
          sub={t.sales_per_labor_hour === null ? "" : `${money(t.sales_per_labor_hour)} sales / hour`}
        />
      </div>

      <div className="card overflow-x-auto p-0">
        <div className="flex items-center justify-between px-4 pt-4">
          <h2 className="h2">People</h2>
          <a
            href={`/admin/labor/csv?from=${from}&to=${to}`}
            className="press flex items-center gap-1 text-sm font-semibold text-zinc-600"
          >
            <ArrowDownTrayIcon className="size-4" /> Payroll CSV
          </a>
        </div>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-100 text-left text-xs uppercase text-zinc-500">
              <th className="px-4 py-2">Name</th>
              <th className="px-2 py-2 text-right">Hours</th>
              <th className="px-2 py-2 text-right">Rate</th>
              <th className="px-4 py-2 text-right">Pay</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {r.employees.map((e) => (
              <tr key={e.employee_id}>
                <td className="px-4 py-2.5">
                  <Link href={`/admin/employees/${e.employee_id}`} className="font-semibold">
                    {e.name}
                  </Link>
                  <p className="text-xs text-zinc-500">
                    {e.days_worked} day{e.days_worked === 1 ? "" : "s"}
                    {e.edited_shifts ? ` · ${e.edited_shifts} edited` : ""}
                    {e.still_clocked_in ? " · clocked in now" : ""}
                  </p>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{Number(e.hours).toFixed(2)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{e.hourly_rate ? money(e.hourly_rate) : "—"}</td>
                <td className="px-4 py-2.5 text-right font-bold tabular-nums">{money(e.pay)}</td>
              </tr>
            ))}
            {r.employees.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                  Nobody clocked in during these days.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="card overflow-x-auto p-0">
        <h2 className="h2 px-4 pt-4">Day by day</h2>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-100 text-left text-xs uppercase text-zinc-500">
              <th className="px-4 py-2">Day</th>
              <th className="px-2 py-2 text-right">Sales</th>
              <th className="px-2 py-2 text-right">Hours</th>
              <th className="px-4 py-2 text-right">Labor %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {[...r.days].reverse().map((d) => (
              <tr key={d.date} className={d.closed ? "text-zinc-400" : ""}>
                <td className="px-4 py-2.5">
                  <Link href={`/admin/report?date=${d.date}`} className="font-semibold">
                    {dayLabel(d.date)}
                  </Link>
                  <p className="text-xs text-zinc-500">{d.closed ? "Closed" : `${d.cars} cars · ${d.people} people`}</p>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{money(d.sales)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{Number(d.labor_hours).toFixed(1)}</td>
                <td
                  className={`px-4 py-2.5 text-right font-bold tabular-nums ${
                    d.labor_pct !== null && d.labor_pct > r.target_pct ? "text-red-600" : ""
                  }`}
                >
                  {d.labor_pct === null ? "—" : `${d.labor_pct}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={`card p-4 ${warn ? "ring-2 ring-red-300" : ""}`}>
      <p className="text-xs font-semibold uppercase text-zinc-500">{label}</p>
      <p className={`text-2xl font-extrabold tabular-nums ${warn ? "text-red-600" : ""}`}>{value}</p>
      {sub && <p className="text-xs text-zinc-500">{sub}</p>}
    </div>
  );
}
