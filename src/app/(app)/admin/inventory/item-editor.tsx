"use client";
import { useState } from "react";
import { ActionForm } from "@/components/actions";
import { saveInventoryItem } from "@/app/actions/admin";

export type Item = {
  id: string;
  name: string;
  category: string;
  unit: string;
  low_level: number | null;
  sort: number;
  active: boolean;
};

function ItemForm({ item, onDone }: { item?: Item; onDone: () => void }) {
  return (
    <ActionForm action={saveInventoryItem} onSuccess={onDone} className="space-y-3 rounded-2xl bg-zinc-50 p-3 ring-1 ring-black/5">
      {item && <input type="hidden" name="id" value={item.id} />}
      <div>
        <label className="label">Name</label>
        <input name="name" defaultValue={item?.name} required className="input" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Group</label>
          <input name="category" defaultValue={item?.category ?? "Wash chemicals"} list="inv-groups" className="input" />
          <datalist id="inv-groups">
            <option value="Wash chemicals" />
            <option value="Detail products" />
            <option value="Supplies" />
          </datalist>
        </div>
        <div>
          <label className="label">Counted in</label>
          <input name="unit" defaultValue={item?.unit ?? "gallons"} list="inv-units" className="input" />
          <datalist id="inv-units">
            <option value="gallons" />
            <option value="bottles" />
            <option value="packs" />
            <option value="boxes" />
            <option value="units" />
          </datalist>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Warn when at or below</label>
          <input name="low_level" type="number" step="0.25" min="0" defaultValue={item?.low_level ?? ""} placeholder="No warning" className="input" />
        </div>
        <div>
          <label className="label">Order</label>
          <input name="sort" type="number" step="1" defaultValue={item?.sort ?? ""} placeholder="Last" className="input" />
        </div>
      </div>
      {item && (
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="hidden" name="active_present" value="1" />
          <input type="checkbox" name="active" defaultChecked={item.active} className="size-5 accent-brand" />
          Counted every day (untick to stop counting it)
        </label>
      )}
      <div className="flex gap-2">
        <button className="btn btn-dark flex-1">{item ? "Save" : "Add item"}</button>
        <button type="button" onClick={onDone} className="btn btn-ghost">
          Cancel
        </button>
      </div>
    </ActionForm>
  );
}

export function ItemEditor({ items }: { items: Item[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div className="card">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="h2">Items</h2>
        {editing !== "new" && (
          <button type="button" className="btn btn-ghost text-sm" onClick={() => setEditing("new")}>
            + Add item
          </button>
        )}
      </div>
      {editing === "new" && <ItemForm onDone={() => setEditing(null)} />}
      <ul className="divide-y divide-zinc-100">
        {items.map((i) =>
          editing === i.id ? (
            <li key={i.id} className="py-2">
              <ItemForm item={i} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={i.id}>
              <button
                type="button"
                onClick={() => setEditing(i.id)}
                className={`press flex w-full items-center justify-between py-3 text-left ${i.active ? "" : "opacity-50"}`}
              >
                <span>
                  <span className="block font-semibold">{i.name}</span>
                  <span className="block text-xs text-zinc-500">
                    {i.category} · {i.unit}
                    {i.low_level !== null && ` · warn at ${Number(i.low_level)}`}
                    {!i.active && " · not counted"}
                  </span>
                </span>
                <span className="text-sm font-semibold text-zinc-400">Edit</span>
              </button>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
