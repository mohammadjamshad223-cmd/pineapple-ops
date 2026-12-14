"use client";
import { useState } from "react";
import { ActionForm } from "@/components/actions";
import { saveEmployee } from "@/app/actions/admin";

type Emp = { id: string; full_name: string; phone: string | null; hire_date: string | null; active: boolean };

export function EmployeeForm({ emp, rate }: { emp?: Emp; rate?: number | null }) {
  const [open, setOpen] = useState(!!emp);
  if (!open)
    return (
      <button className="btn btn-primary btn-lg w-full" onClick={() => setOpen(true)}>
        + Add employee
      </button>
    );
  return (
    <ActionForm action={saveEmployee} onSuccess={() => !emp && setOpen(false)} className="card space-y-3" resetOnSuccess={!emp}>
      {emp && <input type="hidden" name="id" value={emp.id} />}
      <input type="hidden" name="active_present" value="1" />
      <div>
        <label className="label">Name</label>
        <input name="full_name" required defaultValue={emp?.full_name} className="input" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Phone</label>
          <input name="phone" type="tel" defaultValue={emp?.phone ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Hire date</label>
          <input name="hire_date" type="date" defaultValue={emp?.hire_date ?? ""} className="input" />
        </div>
      </div>
      <div>
        <label className="label">Hourly rate ($)</label>
        <input name="hourly_rate" type="number" step="0.25" min="0" inputMode="decimal" defaultValue={rate ?? ""} className="input" />
        <p className="mt-1 text-xs text-zinc-500">A change applies from today. Past days keep the old rate.</p>
      </div>
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" name="active" defaultChecked={emp ? emp.active : true} className="h-6 w-6 accent-brand" /> Active
      </label>
      <div className="flex gap-2">
        <button className="btn btn-dark flex-1">Save</button>
        {!emp && (
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
        )}
      </div>
    </ActionForm>
  );
}
