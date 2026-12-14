"use client";
import { useMemo, useState } from "react";
import { ActionForm } from "@/components/actions";
import { saveMember } from "@/app/actions/ops";
import { VEHICLE_CLASSES, vehicleClassLabel } from "@/lib/format";

type Member = {
  id: string;
  full_name: string;
  phone: string | null;
  plate: string | null;
  vehicle: string | null;
  tier: string;
  active: boolean;
  joined_on: string;
};

function MemberForm({ m, onDone }: { m?: Member; onDone: () => void }) {
  return (
    <ActionForm action={saveMember} onSuccess={onDone} className="card space-y-3">
      {m && <input type="hidden" name="id" value={m.id} />}
      <div>
        <label className="label">Name</label>
        <input name="full_name" required defaultValue={m?.full_name} className="input" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Phone</label>
          <input name="phone" type="tel" defaultValue={m?.phone ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Plate</label>
          <input name="plate" defaultValue={m?.plate ?? ""} className="input uppercase" />
        </div>
      </div>
      <div>
        <label className="label">Vehicle</label>
        <input name="vehicle" defaultValue={m?.vehicle ?? ""} placeholder="Black Toyota Camry" className="input" />
      </div>
      <div>
        <label className="label">Membership tier</label>
        <select name="tier" defaultValue={m?.tier ?? "sedan"} className="input">
          {VEHICLE_CLASSES.filter((c) => c.value !== "minivan").map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      {m && (
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" name="active" defaultChecked={m.active} className="h-6 w-6 accent-brand" /> Active member
        </label>
      )}
      <div className="flex gap-2">
        <button className="btn btn-dark flex-1">Save</button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Cancel
        </button>
      </div>
    </ActionForm>
  );
}

export function MembersClient({ members }: { members: Member[] }) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? members.filter((m) => `${m.full_name} ${m.plate} ${m.phone}`.toLowerCase().includes(s)) : members;
  }, [q, members]);

  return (
    <div className="space-y-3">
      {editing === "new" ? (
        <MemberForm onDone={() => setEditing(null)} />
      ) : (
        <button className="btn btn-primary btn-lg w-full" onClick={() => setEditing("new")}>
          + Add member
        </button>
      )}
      <input className="input" placeholder="Search name, plate or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      <p className="text-sm text-zinc-500">
        {members.filter((m) => m.active).length} active members. New memberships sold on a car are added automatically.
      </p>
      {list.map((m) =>
        editing === m.id ? (
          <MemberForm key={m.id} m={m} onDone={() => setEditing(null)} />
        ) : (
          <button key={m.id} onClick={() => setEditing(m.id)} className="card flex w-full items-center justify-between text-left">
            <span>
              <span className="font-bold">{m.full_name}</span>
              {!m.active && <span className="chip ml-2 bg-zinc-200">inactive</span>}
              <span className="block text-sm text-zinc-500">
                {[m.plate, m.vehicle, m.phone].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="text-xs text-zinc-500">{vehicleClassLabel(m.tier)}</span>
          </button>
        ),
      )}
    </div>
  );
}
