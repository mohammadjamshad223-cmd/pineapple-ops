"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ChecklistItem } from "@/lib/queries";
import { completeItem } from "@/app/actions/ops";
import { Camera, postPhoto } from "@/components/camera";
import { time, timeSec } from "@/lib/format";

const STATUS_STYLE: Record<string, string> = {
  done: "bg-emerald-100 text-emerald-800",
  late: "bg-amber-100 text-amber-900",
  missed: "bg-red-600 text-white",
  pending: "bg-zinc-100 text-zinc-600",
  excused: "bg-zinc-200 text-zinc-600",
};
const STATUS_TEXT: Record<string, string> = {
  done: "Done",
  late: "Done late",
  missed: "MISSED",
  pending: "To do",
  excused: "Closed",
};

/** One big tappable checklist row. Photo items open the camera; choice items show big option buttons. */
export function ChecklistItemRow({
  item,
  tz,
  photoUrl,
  disabled,
}: {
  item: ChecklistItem;
  tz: string;
  photoUrl?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const isDone = !!item.completed_at;

  const complete = (value?: string) =>
    start(async () => {
      setError(null);
      const res = await completeItem(item.id, value);
      if (res && !res.ok) setError(res.error);
    });

  if (isDone) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-zinc-200">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-xl font-black text-white">
          ✓
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-zinc-800">{item.label}</p>
          <p className="text-xs text-zinc-500">
            {timeSec(item.completed_at, tz)}
            {item.completed_by_name ? ` · ${item.completed_by_name}` : ""}
            {item.value ? ` · ${item.value}` : ""}
          </p>
        </div>
        {photoUrl && (
          <a href={photoUrl} target="_blank" rel="noreferrer">
            <img src={photoUrl} alt="" className="h-12 w-12 rounded-lg object-cover" />
          </a>
        )}
        {item.status === "late" && <span className={`chip ${STATUS_STYLE.late}`}>Late</span>}
      </div>
    );
  }

  const locked = disabled || item.status === "excused";
  return (
    <div className={`rounded-2xl bg-white p-3 ring-1 ${item.status === "missed" ? "ring-2 ring-red-500" : "ring-zinc-200"}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-bold leading-snug">{item.label}</p>
          <p className="text-xs text-zinc-500">
            {item.due_at ? `Due ${time(item.due_at, tz)}` : ""}
            {item.photo_required ? " · 📷 Photo required" : ""}
          </p>
        </div>
        <span className={`chip shrink-0 ${STATUS_STYLE[item.status] ?? ""}`}>{STATUS_TEXT[item.status] ?? item.status}</span>
      </div>

      <div className="mt-3">
        {item.item_type === "choice" ? (
          <div className="grid gap-2">
            {(item.options ?? []).map((o) => (
              <button key={o} disabled={pending || locked} onClick={() => complete(o)} className="btn btn-ghost btn-lg w-full">
                {o}
              </button>
            ))}
          </div>
        ) : item.photo_required ? (
          <button disabled={pending || locked} onClick={() => setCamera(true)} className="btn btn-dark btn-lg w-full">
            📷 Take photo to check off
          </button>
        ) : (
          <button disabled={pending || locked} onClick={() => complete()} className="btn btn-green btn-lg w-full">
            {pending ? "Saving…" : "✓ Done"}
          </button>
        )}
      </div>
      {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}

      {camera && (
        <Camera
          title="Checklist photo"
          shots={[{ key: item.id, label: item.label, done: false }]}
          upload={(_s, blob, at) => postPhoto({ kind: "checklist", itemId: item.id }, blob, at)}
          onClose={(changed) => {
            setCamera(false);
            if (changed) router.refresh();
          }}
        />
      )}
    </div>
  );
}
