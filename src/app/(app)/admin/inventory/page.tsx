import Link from "next/link";
import { requireOwner } from "@/lib/session";
import { todayIn, dayLabel, time } from "@/lib/format";
import type { InventoryDay } from "@/lib/inventory-types";
import { qty } from "@/lib/inventory-types";
import { ItemEditor, type Item } from "./item-editor";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";

export const dynamic = "force-dynamic";

function shift(d: string, n: number) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n, 12)).toISOString().slice(0, 10);
}

export default async function OwnerInventory({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { supabase, location } = await requireOwner();
  const today = todayIn(location.timezone);
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date <= today ? sp.date : today;
  const [{ data, error }, { data: items }] = await Promise.all([
    supabase.rpc("inventory_day", { p_location: location.id, p_date: date }),
    supabase
      .from("inventory_items")
      .select("id, name, category, unit, low_level, sort, active")
      .eq("location_id", location.id)
      .order("sort")
      .order("name"),
  ]);
  if (error) throw new Error(error.message);
  const day = data as InventoryDay;
  const tz = location.timezone;

  return (
    <>
      <div>
        <h1 className="h1">Inventory</h1>
        <p className="text-sm text-zinc-500">
          Counted at opening and closing. Used = morning − night. A count that goes up is shown as a restock.
        </p>
      </div>

      <div className="flex items-center justify-between rounded-2xl bg-white p-1.5 ring-1 ring-black/5">
        <Link href={`/admin/inventory?date=${shift(date, -1)}`} className="press btn btn-ghost px-3" aria-label="Previous day">
          <ChevronLeftIcon className="size-5" />
        </Link>
        <span className="font-bold">{date === today ? "Today" : dayLabel(date)}</span>
        {date < today ? (
          <Link href={`/admin/inventory?date=${shift(date, 1)}`} className="press btn btn-ghost px-3" aria-label="Next day">
            <ChevronRightIcon className="size-5" />
          </Link>
        ) : (
          <span className="w-12" />
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(["opening", "closing"] as const).map((k) => {
          const at = k === "opening" ? day.opening_counted_at : day.closing_counted_at;
          const by = k === "opening" ? day.opening_by : day.closing_by;
          const n = k === "opening" ? day.opening_counted : day.closing_counted;
          return (
            <Link
              key={k}
              href={`/inventory?kind=${k}${date !== today ? `&date=${date}` : ""}`}
              className={`press card p-4 ${at ? "" : "ring-2 ring-amber-300"}`}
            >
              <p className="text-xs font-semibold uppercase text-zinc-500">{k}</p>
              <p className="font-bold">{at ? `${time(at, tz)}` : "Not counted"}</p>
              <p className="text-xs text-zinc-500">
                {at ? `${by ?? ""} · ${n}/${day.items_total} items` : "Tap to count or fix"}
              </p>
            </Link>
          );
        })}
      </div>

      {day.low.length > 0 && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
          Running low: {day.low.join(", ")}
        </p>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-100 text-left text-xs uppercase text-zinc-500">
              <th className="px-4 py-3">Item</th>
              <th className="px-2 py-3 text-right">Open</th>
              <th className="px-2 py-3 text-right">Close</th>
              <th className="px-4 py-3 text-right">Used</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {day.items.map((i) => (
              <tr key={i.id} className={i.missing_overnight ? "bg-red-50" : i.is_low ? "bg-amber-50/60" : ""}>
                <td className="px-4 py-2.5">
                  <p className="font-semibold leading-tight">{i.name}</p>
                  <p className="text-xs text-zinc-500">
                    {i.unit}
                    {i.avg_used_14d !== null && ` · usually ${qty(i.avg_used_14d)}/day`}
                    {i.restocked_overnight ? ` · +${qty(i.restocked_overnight)} restocked` : ""}
                    {i.restocked_during_day ? ` · +${qty(i.restocked_during_day)} restocked during day` : ""}
                  </p>
                  {i.missing_overnight ? (
                    <p className="text-xs font-semibold text-red-700">
                      {qty(i.missing_overnight)} missing overnight (closed at {qty(i.previous_closing)})
                    </p>
                  ) : null}
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{qty(i.opening)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{qty(i.closing)}</td>
                <td className="px-4 py-2.5 text-right font-bold tabular-nums">{qty(i.used)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ItemEditor items={(items ?? []) as Item[]} />
    </>
  );
}
