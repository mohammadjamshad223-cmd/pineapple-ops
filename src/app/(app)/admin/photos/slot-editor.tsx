"use client";
import { useState } from "react";
import { ActionForm } from "@/components/actions";
import { savePhotoSlot } from "@/app/actions/admin";

type Slot = { id: string; label: string; hint: string | null; grp: string; sort: number; active: boolean };

export function SlotEditor({ slot }: { slot?: Slot }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return slot ? (
      <button onClick={() => setOpen(true)} className={`card flex w-full justify-between text-left ${slot.active ? "" : "opacity-50"}`}>
        <span>
          <span className="font-bold">
            {slot.grp}: {slot.label}
          </span>
          <span className="block text-xs text-zinc-500">{slot.hint}</span>
        </span>
        <span className="text-sm underline">Edit</span>
      </button>
    ) : (
      <button className="btn btn-primary w-full" onClick={() => setOpen(true)}>
        + Add photo angle
      </button>
    );
  return (
    <ActionForm action={savePhotoSlot} onSuccess={() => setOpen(false)} className="card space-y-3">
      {slot && <input type="hidden" name="id" value={slot.id} />}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Group</label>
          <input name="grp" required defaultValue={slot?.grp ?? "Exterior"} className="input" />
        </div>
        <div>
          <label className="label">Order</label>
          <input name="sort" type="number" defaultValue={slot?.sort ?? 10} className="input" />
        </div>
      </div>
      <div>
        <label className="label">Angle name</label>
        <input name="label" required defaultValue={slot?.label} className="input" />
      </div>
      <div>
        <label className="label">Hint for the camera screen</label>
        <input name="hint" defaultValue={slot?.hint ?? ""} className="input" />
      </div>
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" name="active" defaultChecked={slot ? slot.active : true} className="h-6 w-6 accent-brand" /> Required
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
