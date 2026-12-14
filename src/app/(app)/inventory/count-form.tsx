"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MinusIcon, PlusIcon, CheckCircleIcon } from "@heroicons/react/24/solid";
import type { InventoryDay, InventoryItemDay } from "@/lib/inventory-types";
import { qty } from "@/lib/inventory-types";
import { saveInventoryCount } from "@/app/actions/ops";
import { ErrorText } from "@/components/actions";
import { Figure } from "@/components/figure";
import { time } from "@/lib/format";

const step = (unit: string) => (/gal/i.test(unit) ? 0.25 : 1);

export function CountForm({
  day,
  kind,
  tz,
  date,
}: {
  day: InventoryDay;
  kind: "opening" | "closing";
  tz: string;
  date?: string;
}) {
  const router = useRouter();
  const start = (i: InventoryItemDay) => (kind === "opening" ? i.opening : i.closing);
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(day.items.map((i) => [i.id, start(i) === null ? "" : String(Number(start(i)))])),
  );
  const [pending, startT] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const groups = useMemo(() => {
    const m = new Map<string, InventoryItemDay[]>();
    for (const i of day.items) m.set(i.category, [...(m.get(i.category) ?? []), i]);
    return [...m.entries()];
  }, [day.items]);

  const filled = day.items.filter((i) => vals[i.id] !== "").length;
  const doneAt = kind === "opening" ? day.opening_counted_at : day.closing_counted_at;
  const doneBy = kind === "opening" ? day.opening_by : day.closing_by;

  const bump = (i: InventoryItemDay, dir: 1 | -1) => {
    setSaved(false);
    setVals((v) => {
      const cur = v[i.id] === "" ? (i.previous_closing ?? 0) : Number(v[i.id]);
      const next = Math.max(0, Math.round((cur + dir * step(i.unit)) * 100) / 100);
      return { ...v, [i.id]: String(next) };
    });
  };

  const save = () => {
    const counts = day.items
      .filter((i) => vals[i.id] !== "")
      .map((i) => ({ item_id: i.id, quantity: Number(vals[i.id]) }));
    if (counts.some((c) => Number.isNaN(c.quantity) || c.quantity < 0)) {
      setError("Counts must be numbers, 0 or more.");
      return;
    }
    const missing = day.items.length - counts.length;
    if (missing > 0 && !window.confirm(`${missing} item(s) have no count. Save anyway?`)) return;
    setError(null);
    startT(async () => {
      const res = await saveInventoryCount(kind, counts, date);
      if (!res.ok) setError(res.error);
      else {
        setSaved(true);
        router.refresh();
      }
    });
  };

  if (day.items.length === 0) {
    return (
      <div className="card text-center">
        <p className="font-semibold">No inventory items yet</p>
        <p className="text-sm text-zinc-500">The owner adds them in Owner → Inventory.</p>
      </div>
    );
  }

  return (
    <>
      <div>
        <h1 className="h1">Inventory count{date ? ` · ${date}` : ""}</h1>
        <p className="text-sm text-zinc-500">Count what is on the shelf right now. Partly used jugs: guess to the nearest ¼.</p>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-zinc-200/70 p-1">
        {(["opening", "closing"] as const).map((k) => {
          const n = k === "opening" ? day.opening_counted : day.closing_counted;
          return (
            <Link
              key={k}
              href={`/inventory?kind=${k}${date ? `&date=${date}` : ""}`}
              replace
              className={`press flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold transition-all ${
                kind === k ? "bg-white shadow-sm" : "text-zinc-500"
              }`}
            >
              {n > 0 && <CheckCircleIcon className="size-4 text-emerald-600" />}
              {k === "opening" ? "Opening" : "Closing"}
            </Link>
          );
        })}
      </div>

      {doneAt && (
        <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
          {kind === "opening" ? "Opening" : "Closing"} count saved at {time(doneAt, tz)}
          {doneBy ? ` by ${doneBy}` : ""}. You can fix a number and save again today.
        </p>
      )}

      {groups.map(([cat, items]) => (
        <div key={cat} className="card">
          <h2 className="h2 mb-1">{cat}</h2>
          <ul className="divide-y divide-zinc-100">
            {items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-tight">{i.name}</p>
                  <p className="text-xs text-zinc-500">
                    {i.unit}
                    {kind === "opening" && i.previous_closing !== null && ` · last night ${qty(i.previous_closing)}`}
                    {kind === "closing" && i.opening !== null && ` · this morning ${qty(i.opening)}`}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Less ${i.name}`}
                    onClick={() => bump(i, -1)}
                    className="press flex size-11 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 active:bg-zinc-200"
                  >
                    <MinusIcon className="size-5" />
                  </button>
                  <input
                    inputMode="decimal"
                    aria-label={`${i.name} count`}
                    value={vals[i.id]}
                    placeholder="?"
                    onChange={(e) => {
                      setSaved(false);
                      setVals((v) => ({ ...v, [i.id]: e.target.value.replace(/[^0-9.]/g, "") }));
                    }}
                    className={`h-11 w-16 rounded-xl text-center text-lg font-bold tabular-nums ring-1 transition-colors focus:outline-none focus:ring-4 focus:ring-brand/30 ${
                      vals[i.id] === "" ? "bg-amber-50 ring-amber-200" : "bg-white ring-zinc-200"
                    }`}
                  />
                  <button
                    type="button"
                    aria-label={`More ${i.name}`}
                    onClick={() => bump(i, 1)}
                    className="press flex size-11 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 active:bg-zinc-200"
                  >
                    <PlusIcon className="size-5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {saved && (
        <div className="card text-center">
          <Figure name="Settle" label="Count saved" size={130} />
          <p className="font-bold">{kind === "opening" ? "Opening" : "Closing"} count saved</p>
          <Link href="/" className="btn btn-ghost mt-3 w-full">
            Back to home
          </Link>
        </div>
      )}

      <div className="sticky bottom-24 z-10">
        <button type="button" onClick={save} disabled={pending} className="btn btn-primary btn-lg w-full shadow-lg">
          {pending ? "Saving…" : `Save ${kind} count (${filled}/${day.items.length})`}
        </button>
        <ErrorText error={error} />
      </div>
    </>
  );
}
