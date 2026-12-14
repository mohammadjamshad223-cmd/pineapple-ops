"use client";
import { useState } from "react";
import { ActionForm, ReasonButton } from "@/components/actions";
import { addTimeEntry, editTimeEntry, voidTimeEntry } from "@/app/actions/admin";
import { toLocalInput } from "@/lib/format";

type Entry = { id: string; clock_in_at: string; clock_out_at: string | null; edited: boolean; voided_at: string | null };

export function TimeEntryRow({ entry: e, tz, label, canEdit }: { entry: Entry; tz: string; label: string; canEdit: boolean }) {
  const [edit, setEdit] = useState(false);
  const hrs = e.clock_out_at ? ((new Date(e.clock_out_at).getTime() - new Date(e.clock_in_at).getTime()) / 3600000).toFixed(2) : "—";
  return (
    <div className="py-2">
      <div className="flex items-center justify-between gap-2">
        <span className={e.voided_at ? "text-zinc-400 line-through" : ""}>
          {label}
          {e.edited && <span className="chip ml-1 bg-amber-100 text-amber-900">edited</span>}
        </span>
        <span className="flex items-center gap-2">
          <span className="text-sm font-bold">{hrs} h</span>
          {canEdit && !e.voided_at && (
            <button className="text-sm font-semibold underline" onClick={() => setEdit(!edit)}>
              {edit ? "Close" : "Edit"}
            </button>
          )}
        </span>
      </div>
      {canEdit && edit && (
        <div className="mt-2 space-y-2">
          <ActionForm action={editTimeEntry.bind(null, e.id)} onSuccess={() => setEdit(false)} className="space-y-2 rounded-xl bg-zinc-50 p-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">Clock in</label>
                <input type="datetime-local" name="clock_in_at" required defaultValue={toLocalInput(e.clock_in_at, tz)} className="input" />
              </div>
              <div>
                <label className="label">Clock out</label>
                <input type="datetime-local" name="clock_out_at" defaultValue={toLocalInput(e.clock_out_at, tz)} className="input" />
              </div>
            </div>
            <input name="reason" required placeholder="Reason for the change (saved to audit log)" className="input" />
            <button className="btn btn-dark w-full">Save change</button>
          </ActionForm>
          <ReasonButton action={voidTimeEntry.bind(null, e.id)} label="Void this shift" prompt="Why void this shift?" className="btn btn-ghost w-full text-sm text-red-700" danger />
        </div>
      )}
    </div>
  );
}

export function AddShift({ employeeId }: { employeeId: string }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="btn btn-ghost w-full text-sm" onClick={() => setOpen(true)}>
        + Add a missed shift
      </button>
    );
  return (
    <ActionForm action={addTimeEntry.bind(null, employeeId)} onSuccess={() => setOpen(false)} className="space-y-2 rounded-xl bg-zinc-50 p-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Clock in</label>
          <input type="datetime-local" name="clock_in_at" required className="input" />
        </div>
        <div>
          <label className="label">Clock out</label>
          <input type="datetime-local" name="clock_out_at" required className="input" />
        </div>
      </div>
      <input name="reason" required placeholder="Reason (saved to audit log)" className="input" />
      <div className="flex gap-2">
        <button className="btn btn-dark flex-1">Add shift</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </ActionForm>
  );
}
