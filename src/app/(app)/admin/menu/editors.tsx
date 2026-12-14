"use client";
import { useState } from "react";
import { ActionForm } from "@/components/actions";
import { saveCatalogItem, saveDiscount } from "@/app/actions/admin";
import { money, VEHICLE_CLASSES } from "@/lib/format";

type Item = {
  id: string;
  kind: string;
  name: string;
  description: string | null;
  sort: number;
  active: boolean;
  heavy_surcharge: number;
  member_discount_pct: number;
  min_minutes: number | null;
  prices: Record<string, number>;
};

export function CatalogItemEditor({ item, kind }: { item?: Item; kind?: string }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return item ? (
      <button onClick={() => setOpen(true)} className={`card flex w-full items-center justify-between text-left ${item.active ? "" : "opacity-50"}`}>
        <span>
          <span className="font-bold">{item.name}</span>
          {!item.active && <span className="chip ml-2 bg-zinc-200">hidden</span>}
          <span className="block text-xs text-zinc-500">
            {VEHICLE_CLASSES.map((c) => money(item.prices[c.value] ?? 0)).join(" / ")}
            {item.member_discount_pct ? ` · members ${item.member_discount_pct}% off` : ""}
          </span>
        </span>
        <span className="text-sm underline">Edit</span>
      </button>
    ) : (
      <button className="btn btn-ghost w-full text-sm" onClick={() => setOpen(true)}>
        + Add {kind === "addon" ? "add-on" : kind}
      </button>
    );

  return (
    <ActionForm action={saveCatalogItem} onSuccess={() => setOpen(false)} className="card space-y-3">
      {item && <input type="hidden" name="id" value={item.id} />}
      <input type="hidden" name="kind" value={item?.kind ?? kind} />
      <div>
        <label className="label">Name</label>
        <input name="name" required defaultValue={item?.name} className="input" />
      </div>
      <div>
        <label className="label">Description (shown to MOD)</label>
        <input name="description" defaultValue={item?.description ?? ""} className="input" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {VEHICLE_CLASSES.map((c) => (
          <div key={c.value}>
            <label className="label">{c.label} $</label>
            <input name={`price_${c.value}`} type="number" step="0.01" min="0" required inputMode="decimal" defaultValue={item?.prices[c.value] ?? ""} className="input" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="label">Member % off</label>
          <input name="member_discount_pct" type="number" min="0" max="100" defaultValue={item?.member_discount_pct ?? 0} className="input" />
        </div>
        <div>
          <label className="label">Heavy +$</label>
          <input name="heavy_surcharge" type="number" step="0.01" min="0" defaultValue={item?.heavy_surcharge ?? 0} className="input" />
        </div>
        <div>
          <label className="label">Min. minutes</label>
          <input name="min_minutes" type="number" min="0" defaultValue={item?.min_minutes ?? ""} className="input" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Order</label>
          <input name="sort" type="number" defaultValue={item?.sort ?? 50} className="input" />
        </div>
        <label className="flex items-center gap-2 pt-6 font-semibold">
          <input type="checkbox" name="active" defaultChecked={item ? item.active : true} className="h-6 w-6 accent-brand" /> On the menu
        </label>
      </div>
      <div className="flex gap-2">
        <button className="btn btn-dark flex-1">Save</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </ActionForm>
  );
}

type Discount = { id: string; name: string; kind: string; value: number; active: boolean };

export function DiscountEditor({ d }: { d?: Discount }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return d ? (
      <button onClick={() => setOpen(true)} className={`card flex w-full justify-between ${d.active ? "" : "opacity-50"}`}>
        <span className="font-bold">{d.name}</span>
        <span className="text-sm underline">Edit</span>
      </button>
    ) : (
      <button className="btn btn-ghost w-full text-sm" onClick={() => setOpen(true)}>
        + Add discount
      </button>
    );
  return (
    <ActionForm action={saveDiscount} onSuccess={() => setOpen(false)} className="card space-y-3">
      {d && <input type="hidden" name="id" value={d.id} />}
      <div>
        <label className="label">Name</label>
        <input name="name" required defaultValue={d?.name} className="input" placeholder="$5 off" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select name="kind" defaultValue={d?.kind ?? "amount"} className="input">
          <option value="amount">$ amount</option>
          <option value="percent">% percent</option>
        </select>
        <input name="value" type="number" step="0.01" min="0.01" required defaultValue={d?.value} className="input" />
      </div>
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" name="active" defaultChecked={d ? d.active : true} className="h-6 w-6 accent-brand" /> Available
      </label>
      <div className="flex gap-2">
        <button className="btn btn-dark flex-1">Save</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </ActionForm>
  );
}
