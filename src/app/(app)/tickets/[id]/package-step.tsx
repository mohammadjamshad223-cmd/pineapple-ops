"use client";
import { useEffect, useState, useTransition } from "react";
import { money } from "@/lib/format";
import { ActionButton, ActionForm, ErrorText } from "@/components/actions";
import type { ActionResult } from "@/lib/rpc";
import type { ChecklistItem } from "@/lib/queries";
import { addItem, advanceTicket, recordNoPitch, recordPitch, removeItem, setPackage } from "@/app/actions/tickets";

export type CatalogItem = {
  id: string;
  kind: "package" | "addon" | "membership";
  code: string;
  name: string;
  description: string | null;
  sort: number;
  price: number;
  member_discount_pct: number;
};

export type Line = {
  id: string;
  kind: string;
  catalog_item_id: string | null;
  name: string;
  amount: number;
  list_price: number;
  is_upsell: boolean;
  reason: string | null;
};

export type Pitch = { id: string; item_name: string; accepted: boolean; recorded_at: string };

export function memberPrice(item: CatalogItem, member: boolean, signupOnTicket: boolean) {
  if (!member || item.kind === "membership") return item.price;
  if (item.code === "deluxe" && signupOnTicket) return 0;
  return Math.round(item.price * (1 - item.member_discount_pct / 100) * 100) / 100;
}

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error);
    });
  return { pending, error, run };
}

/** Pitch list: what the MOD offered and whether the customer said yes. */
export function PitchPicker({
  ticketId,
  options,
  done,
  pitches,
}: {
  ticketId: string;
  options: CatalogItem[];
  done: boolean;
  pitches: Pitch[];
}) {
  const { pending, error, run } = useRun();
  const [noPitch, setNoPitch] = useState(false);
  const [open, setOpen] = useState(!done);
  const [all, setAll] = useState(false);
  // Collapse as soon as a pitch is recorded
  useEffect(() => {
    if (done) setOpen(false);
  }, [done, pitches.length]);
  const shown = all ? options : options.slice(0, 6);

  return (
    <div className={`card ${done ? "" : "ring-2 ring-brand"}`}>
      <div className="flex items-center justify-between">
        <h2 className="h2">{done ? "✓ Upsell pitched" : "Upsell pitch (required)"}</h2>
        {done && !open && (
          <button className="text-sm font-semibold underline" onClick={() => setOpen(true)}>
            Offer something else
          </button>
        )}
      </div>
      {pitches.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {pitches.map((p) => (
            <li key={p.id} className="flex justify-between">
              <span>{p.item_name}</span>
              <span className={`font-bold ${p.accepted ? "text-emerald-700" : "text-zinc-500"}`}>
                {p.accepted ? "SOLD" : "Declined"}
              </span>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <>
          <p className="mt-2 text-sm text-zinc-600">Offer the customer an upgrade or add-on. Tap what they said.</p>
          <div className="mt-3 space-y-2">
            {shown.map((o) => (
              <div key={o.id} className="flex items-center gap-2 rounded-xl bg-zinc-50 p-2 ring-1 ring-zinc-200">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{o.name}</p>
                  <p className="text-xs text-zinc-500">{money(o.price)}</p>
                </div>
                <button
                  disabled={pending}
                  className="btn btn-green min-h-11 px-3 text-sm"
                  onClick={() => run(() => recordPitch(ticketId, o.id, true))}
                >
                  YES
                </button>
                <button
                  disabled={pending}
                  className="btn btn-ghost min-h-11 px-3 text-sm"
                  onClick={() => run(() => recordPitch(ticketId, o.id, false))}
                >
                  No
                </button>
              </div>
            ))}
          </div>
          {!all && options.length > 6 && (
            <button className="mt-2 w-full text-sm font-semibold underline" onClick={() => setAll(true)}>
              Show {options.length - 6} more options
            </button>
          )}
          {!done &&
            (noPitch ? (
              <ActionForm action={recordNoPitch.bind(null, ticketId)} className="mt-3 space-y-2">
                <p className="label">Why didn&apos;t you pitch? (the owner sees this)</p>
                <input name="reason" required className="input" />
                <button className="btn btn-dark w-full">Save</button>
              </ActionForm>
            ) : (
              <button className="mt-3 text-sm font-semibold text-zinc-500 underline" onClick={() => setNoPitch(true)}>
                I did not pitch anything
              </button>
            ))}
        </>
      )}
      <ErrorText error={error} />
    </div>
  );
}

export function PackageStep({
  ticketId,
  catalog,
  lines,
  pitches,
  pitchItem,
  isMember,
  total,
}: {
  ticketId: string;
  catalog: CatalogItem[];
  lines: Line[];
  pitches: Pitch[];
  pitchItem: ChecklistItem | null;
  isMember: boolean;
  total: number;
}) {
  const { pending, error, run } = useRun();
  const packages = catalog.filter((c) => c.kind === "package");
  const addons = catalog.filter((c) => c.kind === "addon");
  const membership = catalog.find((c) => c.kind === "membership");
  const pkgLine = lines.find((l) => l.kind === "package");
  const signup = lines.find((l) => l.kind === "membership");
  const memberNow = isMember || !!signup;
  const current = packages.find((p) => p.id === pkgLine?.catalog_item_id);
  const onTicket = new Set(lines.map((l) => l.catalog_item_id));
  const pitchOptions = [
    ...packages.filter((p) => current && p.sort > current.sort).slice(0, 1),
    ...(!memberNow && membership ? [membership] : []),
    ...addons.filter((a) => !onTicket.has(a.id)),
    ...packages.filter((p) => current && p.sort > current.sort).slice(1),
  ];

  return (
    <div className="space-y-4">
      <div className="card">
        <h2 className="h2 mb-2">Choose package</h2>
        <div className="grid gap-2">
          {packages.map((p) => {
            const selected = p.id === pkgLine?.catalog_item_id;
            const mp = memberPrice(p, memberNow, !!signup);
            return (
              <button
                key={p.id}
                disabled={pending}
                onClick={() => run(() => setPackage(ticketId, p.id))}
                className={`flex items-center justify-between gap-3 rounded-2xl p-4 text-left transition ${
                  selected ? "bg-black text-white ring-4 ring-brand" : "bg-zinc-50 ring-1 ring-zinc-300"
                }`}
              >
                <span>
                  <span className={`block text-lg font-extrabold ${selected ? "text-brand" : ""}`}>
                    {selected ? "✓ " : ""}
                    {p.name}
                  </span>
                  <span className={`block text-xs ${selected ? "text-zinc-300" : "text-zinc-500"}`}>{p.description}</span>
                </span>
                <span className="shrink-0 text-right">
                  {mp !== p.price && <span className="block text-xs line-through opacity-60">{money(p.price)}</span>}
                  <span className="block text-xl font-black">{money(mp)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {membership && !isMember && (
        <div className="card">
          {signup ? (
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-bold">⭐ Membership sign-up: {money(signup.amount)}/mo</p>
                <p className="text-xs text-zinc-500">FREE Deluxe today · Starter $0 · 30% off upgrades</p>
              </div>
              <ActionButton action={removeItem.bind(null, signup.id)} className="btn btn-ghost min-h-10 text-sm">
                Remove
              </ActionButton>
            </div>
          ) : (
            <ActionButton action={addItem.bind(null, ticketId, membership.id)} className="btn btn-ghost w-full">
              ⭐ Customer signed up for membership ({money(membership.price)}/mo)
            </ActionButton>
          )}
        </div>
      )}

      <div className="card">
        <h2 className="h2 mb-1">Add-ons the customer asked for</h2>
        <p className="mb-2 text-xs text-zinc-500">Things YOU sold go in the upsell box below instead.</p>
        <div className="grid grid-cols-2 gap-2">
          {addons.map((a) => {
            const line = lines.find((l) => l.catalog_item_id === a.id);
            return (
              <button
                key={a.id}
                disabled={pending}
                onClick={() => run(() => (line ? removeItem(line.id) : addItem(ticketId, a.id)))}
                className={`min-h-14 rounded-xl px-2 py-1 text-left text-sm font-bold ${
                  line ? "bg-black text-brand ring-4 ring-brand" : "bg-zinc-50 ring-1 ring-zinc-300"
                }`}
              >
                {line ? "✓ " : "+ "}
                {a.name}
                <span className="block text-xs font-normal opacity-70">
                  {money(memberPrice(a, memberNow, !!signup))}
                  {line?.is_upsell ? " · upsell" : ""}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {pkgLine && (
        <PitchPicker ticketId={ticketId} options={pitchOptions} done={!!pitchItem?.completed_at} pitches={pitches} />
      )}

      <ErrorText error={error} />

      <div className="sticky bottom-20 z-10 rounded-2xl bg-white p-3 shadow-lg ring-1 ring-zinc-200">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold text-zinc-600">Total so far</span>
          <span className="text-2xl font-black">{money(total)}</span>
        </div>
        <ActionButton
          action={advanceTicket.bind(null, ticketId)}
          className="btn btn-primary btn-lg w-full text-xl"
          disabled={!pkgLine || !pitchItem?.completed_at}
        >
          {!pkgLine ? "Pick a package first" : !pitchItem?.completed_at ? "Record the upsell pitch first" : "Next: Start the work →"}
        </ActionButton>
      </div>
    </div>
  );
}
