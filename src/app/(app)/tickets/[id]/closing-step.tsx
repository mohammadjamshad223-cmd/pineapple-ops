"use client";
import { useState } from "react";
import type { ChecklistItem } from "@/lib/queries";
import { ChecklistItemRow } from "@/components/checklist-item";
import { ActionButton, ActionForm } from "@/components/actions";
import { applyDiscount, closeTicket, removeItem } from "@/app/actions/tickets";
import { money } from "@/lib/format";
import type { Line } from "./package-step";

export function ClosingStep({
  ticketId,
  tz,
  items,
  lines,
  discounts,
  subtotal,
  discountTotal,
  total,
  qr,
  hasMembership,
  hasCustomerName,
}: {
  ticketId: string;
  tz: string;
  items: ChecklistItem[];
  lines: Line[];
  discounts: { id: string; name: string; kind: string; value: number }[];
  subtotal: number;
  discountTotal: number;
  total: number;
  qr: string | null;
  isOwner: boolean;
  hasMembership: boolean;
  hasCustomerName: boolean;
}) {
  const [showDiscount, setShowDiscount] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const left = items.filter((i) => !i.completed_at).length;
  const discountLine = lines.find((l) => l.kind === "discount");
  const reviewItem = items.find((i) => i.item_type === "choice");
  const blocked = left > 0 || (hasMembership && !hasCustomerName);

  return (
    <div className="space-y-4">
      <div className="card">
        <h2 className="h2">Finish with the customer</h2>
        <p className="text-sm text-zinc-600">Walk the car with the customer, ask for a Google review, then take payment.</p>
      </div>

      {reviewItem && !reviewItem.completed_at && (
        <div className="card text-center">
          {qr ? (
            showQr ? (
              <>
                <p className="mb-2 text-lg font-extrabold">Scan to leave us a Google review ⭐⭐⭐⭐⭐</p>
                <img src={qr} alt="Google review QR code" className="mx-auto w-64 max-w-full rounded-xl" />
                <button className="mt-2 text-sm underline" onClick={() => setShowQr(false)}>
                  Hide
                </button>
              </>
            ) : (
              <button className="btn btn-dark btn-lg w-full" onClick={() => setShowQr(true)}>
                Show Google review QR code to customer
              </button>
            )
          ) : (
            <p className="text-sm text-amber-800">Owner: add your Google review link in Owner → Settings to show a QR code here.</p>
          )}
        </div>
      )}

      <div className="space-y-2">
        {items.map((i) => (
          <ChecklistItemRow key={i.id} item={i} tz={tz} />
        ))}
      </div>

      <div className="card">
        <h2 className="h2 mb-2">Bill</h2>
        <ul className="space-y-1 text-sm">
          {lines
            .filter((l) => l.kind !== "discount")
            .map((l) => (
              <li key={l.id} className="flex justify-between">
                <span>
                  {l.name}
                  {l.is_upsell ? <span className="ml-1 chip bg-emerald-100 text-emerald-800">upsell</span> : null}
                </span>
                <span>
                  {Number(l.amount) !== Number(l.list_price) && (
                    <span className="mr-1 text-xs text-zinc-400 line-through">{money(l.list_price)}</span>
                  )}
                  {money(l.amount)}
                </span>
              </li>
            ))}
          {discountTotal > 0 && (
            <li className="flex justify-between font-semibold text-red-700">
              <span>
                {discountLine?.name} ({discountLine?.reason})
              </span>
              <span>−{money(discountTotal)}</span>
            </li>
          )}
        </ul>
        <div className="mt-3 flex items-center justify-between border-t border-zinc-200 pt-3">
          <span className="text-lg font-bold">Total</span>
          <span className="text-3xl font-black">{money(total)}</span>
        </div>
        {subtotal > 0 &&
          (showDiscount ? (
            <ActionForm action={applyDiscount.bind(null, ticketId)} onSuccess={() => setShowDiscount(false)} className="mt-3 space-y-2">
              <p className="label">Discount</p>
              <div className="grid grid-cols-3 gap-2">
                {discounts.map((d) => (
                  <label key={d.id} className="flex min-h-12 items-center justify-center gap-1 rounded-xl bg-zinc-50 text-sm font-bold ring-1 ring-zinc-300 has-[:checked]:bg-black has-[:checked]:text-brand">
                    <input type="radio" name="discount_id" value={d.id} className="sr-only" />
                    {d.name}
                  </label>
                ))}
              </div>
              <input name="custom_amount" type="number" step="0.01" min="0" inputMode="decimal" placeholder="Or custom $ amount" className="input" />
              <input name="reason" required placeholder="Reason (required, the owner sees this)" className="input" />
              <div className="flex gap-2">
                <button className="btn btn-dark flex-1">Apply discount</button>
                <button type="button" className="btn btn-ghost" onClick={() => setShowDiscount(false)}>
                  Cancel
                </button>
              </div>
            </ActionForm>
          ) : (
            <div className="mt-3 flex gap-2">
              <button className="btn btn-ghost flex-1 text-sm" onClick={() => setShowDiscount(true)}>
                {discountLine ? "Change discount" : "Add discount"}
              </button>
              {discountLine && (
                <ActionButton action={removeItem.bind(null, discountLine.id)} className="btn btn-ghost text-sm">
                  Remove discount
                </ActionButton>
              )}
            </div>
          ))}
      </div>

      {hasMembership && !hasCustomerName && (
        <p className="card bg-amber-50 text-sm font-semibold text-amber-900">
          New membership: add the customer&apos;s name first (Edit car details at the bottom).
        </p>
      )}

      <div className="sticky bottom-20 z-10 space-y-2">
        {blocked ? (
          <button disabled className="btn btn-primary btn-lg w-full text-xl shadow-lg">
            {left > 0 ? `${left} item${left > 1 ? "s" : ""} left above` : "Add customer name first"}
          </button>
        ) : total > 0 ? (
          <div className="grid grid-cols-2 gap-2">
            <ActionButton action={closeTicket.bind(null, ticketId, "cash")} className="btn btn-green btn-lg text-xl shadow-lg">
              💵 Cash
            </ActionButton>
            <ActionButton action={closeTicket.bind(null, ticketId, "card")} className="btn btn-dark btn-lg text-xl shadow-lg">
              💳 Card
            </ActionButton>
          </div>
        ) : (
          <ActionButton action={closeTicket.bind(null, ticketId, "none")} className="btn btn-primary btn-lg w-full text-xl shadow-lg">
            Close car (no charge)
          </ActionButton>
        )}
        {!blocked && total > 0 && <p className="text-center text-xs text-zinc-500">Tap how they paid to close the car</p>}
      </div>
    </div>
  );
}
