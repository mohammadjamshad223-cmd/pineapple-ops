"use client";
import { useState } from "react";
import type { ChecklistItem } from "@/lib/queries";
import { ChecklistItemRow } from "@/components/checklist-item";
import { ActionButton } from "@/components/actions";
import { advanceTicket } from "@/app/actions/tickets";
import { PitchPicker, type CatalogItem, type Line, type Pitch } from "./package-step";

export function ServiceStep({
  ticketId,
  tz,
  items,
  catalog,
  lines,
  pitches,
}: {
  ticketId: string;
  tz: string;
  items: ChecklistItem[];
  catalog: CatalogItem[];
  lines: Line[];
  pitches: Pitch[];
}) {
  const [upsell, setUpsell] = useState(false);
  const left = items.filter((i) => !i.completed_at).length;
  const pkg = catalog.find((c) => c.id === lines.find((l) => l.kind === "package")?.catalog_item_id);
  const onTicket = new Set(lines.map((l) => l.catalog_item_id));
  const options = [
    ...catalog.filter((c) => c.kind === "package" && pkg && c.sort > pkg.sort),
    ...catalog.filter((c) => c.kind === "addon" && !onTicket.has(c.id)),
  ];

  return (
    <div className="space-y-4">
      <div className="card">
        <h2 className="h2">Quality checklist: {pkg?.name}</h2>
        <p className="text-sm text-zinc-600">Check each item off when it is actually done, not all at the end.</p>
      </div>
      <div className="space-y-2">
        {items.map((i) => (
          <ChecklistItemRow key={i.id} item={i} tz={tz} />
        ))}
      </div>

      {upsell ? (
        <PitchPicker ticketId={ticketId} options={options} done pitches={pitches} />
      ) : (
        <button className="btn btn-ghost w-full" onClick={() => setUpsell(true)}>
          Customer wants to add or upgrade something?
        </button>
      )}

      <div className="sticky bottom-20 z-10">
        <ActionButton
          action={advanceTicket.bind(null, ticketId)}
          className="btn btn-primary btn-lg w-full text-xl shadow-lg"
          disabled={left > 0}
        >
          {left > 0 ? `${left} item${left > 1 ? "s" : ""} left to check` : "Next: Take AFTER photos →"}
        </ActionButton>
      </div>
    </div>
  );
}
