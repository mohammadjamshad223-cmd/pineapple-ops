"use client";
import { useState } from "react";
import { ActionForm, ReasonButton } from "@/components/actions";
import { VehicleFields } from "@/components/vehicle-fields";
import { updateVehicle, voidTicket } from "@/app/actions/tickets";

type Ticket = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Less common actions, kept small and at the bottom: fix car details, void. */
export function TicketTools({ ticket: t, isOwner }: { ticket: Ticket; isOwner: boolean }) {
  const [edit, setEdit] = useState(false);
  const open = !["closed", "void"].includes(t.status);
  if (!open && !(isOwner && t.status === "closed")) return null;

  return (
    <div className="space-y-2 pt-6">
      {open &&
        (edit ? (
          <ActionForm action={updateVehicle.bind(null, t.id)} onSuccess={() => setEdit(false)} className="card space-y-4">
            <h2 className="h2">Edit car details</h2>
            <VehicleFields defaults={t} />
            <div className="flex gap-2">
              <button className="btn btn-dark flex-1">Save</button>
              <button type="button" className="btn btn-ghost" onClick={() => setEdit(false)}>
                Cancel
              </button>
            </div>
          </ActionForm>
        ) : (
          <button className="btn btn-ghost w-full text-sm" onClick={() => setEdit(true)}>
            Edit car details / customer name
          </button>
        ))}
      <ReasonButton
        action={voidTicket.bind(null, t.id)}
        label={open ? "Void this car (customer left, mistake…)" : "Owner: void this closed ticket"}
        prompt="Why are you voiding this car? The owner sees this."
        submitLabel="Void ticket"
        className="btn btn-ghost w-full text-sm text-red-700"
        danger
      />
    </div>
  );
}
