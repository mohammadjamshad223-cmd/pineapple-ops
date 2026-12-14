"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, postPhoto } from "@/components/camera";
import { ActionButton } from "@/components/actions";
import { advanceTicket } from "@/app/actions/tickets";

export type SlotView = {
  id: string;
  code: string;
  label: string;
  hint: string | null;
  grp: string;
  before: { url: string | null; at: string } | null;
  after: { url: string | null; at: string } | null;
};

export function PhotoStep({
  ticketId,
  phase,
  slots,
  nextLabel,
}: {
  ticketId: string;
  phase: "before" | "after";
  slots: SlotView[];
  nextLabel: string;
}) {
  const router = useRouter();
  const [camera, setCamera] = useState<string | null | undefined>(undefined); // undefined = closed
  const missing = slots.filter((s) => !s[phase]).length;
  const title = phase === "before" ? "BEFORE photos" : "AFTER photos";

  return (
    <div className="space-y-4">
      <div className="card">
        <h2 className="h2">{title}</h2>
        <p className="text-sm text-zinc-600">
          {phase === "before"
            ? "Walk around the car and take each photo BEFORE anyone touches it."
            : "Take the same angles again now that the car is finished."}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {slots.map((s) => {
            const p = s[phase];
            const ref = phase === "after" ? s.before : null;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setCamera(s.id)}
                className={`relative aspect-[4/3] overflow-hidden rounded-xl text-left ring-2 ${p ? "ring-emerald-500" : "ring-dashed ring-zinc-300 bg-zinc-50"}`}
              >
                {p?.url ? (
                  <img src={p.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : ref?.url ? (
                  <img src={ref.url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
                ) : null}
                <span className="absolute inset-x-0 bottom-0 bg-black/70 px-2 py-1 text-xs font-bold text-white">
                  {p ? "✓ " : "📷 "}
                  {s.grp}: {s.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {missing > 0 ? (
        <button className="btn btn-dark btn-lg w-full text-xl" onClick={() => setCamera(null)}>
          📷 Take {title} ({missing} left)
        </button>
      ) : (
        <ActionButton action={advanceTicket.bind(null, ticketId)} className="btn btn-primary btn-lg w-full text-xl">
          {nextLabel} →
        </ActionButton>
      )}

      {camera !== undefined && (
        <Camera
          title={title}
          startKey={camera ?? undefined}
          shots={slots.map((s) => ({ key: s.id, label: s.label, hint: s.hint, group: s.grp, done: !!s[phase] }))}
          upload={(shot, blob, at) => postPhoto({ kind: "ticket", ticketId, phase, slotId: shot.key }, blob, at)}
          onClose={(changed) => {
            setCamera(undefined);
            if (changed) router.refresh();
          }}
        />
      )}
    </div>
  );
}
