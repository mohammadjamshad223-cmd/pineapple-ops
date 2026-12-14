"use client";
import { useState } from "react";
import { ActionForm } from "@/components/actions";
import { saveTemplate } from "@/app/actions/admin";

export function NewTemplate({ packages, tpl }: { packages: { id: string; name: string }[]; tpl?: Record<string, any> }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(tpl?.kind ?? "opening");
  if (!open)
    return (
      <button className="btn btn-ghost w-full" onClick={() => setOpen(true)}>
        {tpl ? "Rename / turn off this checklist" : "+ New checklist"}
      </button>
    );
  return (
    <ActionForm action={saveTemplate} onSuccess={() => setOpen(false)} className="card space-y-3">
      {tpl && <input type="hidden" name="id" value={tpl.id} />}
      {tpl && <input type="hidden" name="kind" value={tpl.kind} />}
      <input type="hidden" name="active_present" value="1" />
      <div>
        <label className="label">Name</label>
        <input name="name" required defaultValue={tpl?.name} className="input" />
      </div>
      {!tpl && (
        <div>
          <label className="label">Type</label>
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className="input">
            <option value="opening">Opening</option>
            <option value="mid">Mid-shift</option>
            <option value="closing">Closing</option>
            <option value="ticket">Per car</option>
          </select>
        </div>
      )}
      {kind === "ticket" && (
        <div>
          <label className="label">Applies to</label>
          <select name="package_id" defaultValue={tpl?.package_id ?? ""} className="input">
            <option value="">Every car</option>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                Only {p.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Order</label>
          <input name="sort" type="number" defaultValue={tpl?.sort ?? 10} className="input" />
        </div>
        <label className="flex items-center gap-2 pt-6 font-semibold">
          <input type="checkbox" name="active" defaultChecked={tpl ? tpl.active : true} className="h-6 w-6 accent-brand" /> On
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
