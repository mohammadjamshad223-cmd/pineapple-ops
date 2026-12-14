"use client";
import { useMemo, useState } from "react";
import { ActionForm } from "@/components/actions";
import { VehicleFields } from "@/components/vehicle-fields";
import { openTicket } from "@/app/actions/tickets";

type Member = { id: string; full_name: string; plate: string | null; vehicle: string | null; tier: string };

export function NewTicketForm({ members }: { members: Member[] }) {
  const [member, setMember] = useState<Member | null>(null);
  const [q, setQ] = useState("");
  const [lookup, setLookup] = useState(false);
  const [missing, setMissing] = useState<string | null>("vehicle type");
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return members
      .filter((m) => m.full_name.toLowerCase().includes(s) || (m.plate ?? "").toLowerCase().includes(s))
      .slice(0, 6);
  }, [q, members]);

  return (
    <ActionForm action={openTicket} className="space-y-5">
      <input type="hidden" name="member_id" value={member?.id ?? ""} />

      <div className="card">
        {member ? (
          <div className="flex items-center justify-between">
            <div>
              <p className="font-bold">⭐ Member: {member.full_name}</p>
              <p className="text-sm text-zinc-500">{[member.plate, member.vehicle].filter(Boolean).join(" · ")}</p>
            </div>
            <button type="button" className="btn btn-ghost min-h-10" onClick={() => setMember(null)}>
              Remove
            </button>
          </div>
        ) : lookup ? (
          <div>
            <p className="label">Find member by name or plate</p>
            <input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="mt-2 grid gap-2">
              {matches.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  className="btn btn-ghost justify-between"
                  onClick={() => {
                    setMember(m);
                    setLookup(false);
                  }}
                >
                  <span>{m.full_name}</span>
                  <span className="text-sm font-normal text-zinc-500">{m.plate}</span>
                </button>
              ))}
              {q.length >= 2 && matches.length === 0 && <p className="text-sm text-zinc-500">No member found.</p>}
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost w-full" onClick={() => setLookup(true)}>
            ⭐ Is this a member? Tap to look up
          </button>
        )}
      </div>

      <div className="card">
        <VehicleFields onChange={setMissing} />
      </div>

      <div className="sticky bottom-20 z-10">
        <button disabled={!!missing} className="btn btn-primary btn-lg w-full text-xl shadow-lg">
          {missing ? `Pick the ${missing}` : "Start car → Take BEFORE photos"}
        </button>
      </div>
    </ActionForm>
  );
}
