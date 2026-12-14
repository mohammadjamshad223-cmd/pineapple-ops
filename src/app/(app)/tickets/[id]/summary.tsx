import type { ChecklistItem } from "@/lib/queries";
import { duration, money, timeSec, STATUS_LABEL } from "@/lib/format";
import type { SlotView } from "./photo-step";

type Ticket = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function Shot({ label, p, tz }: { label: string; p: { url: string | null; at: string } | null; tz: string }) {
  return (
    <div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-zinc-100">
        {p?.url ? (
          <a href={p.url} target="_blank" rel="noreferrer">
            <img src={p.url} alt={label} className="h-full w-full object-cover" loading="lazy" />
          </a>
        ) : (
          <div className="flex h-full items-center justify-center p-2 text-center text-xs text-zinc-500">
            {p ? "Photo removed after 7 days" : "No photo"}
          </div>
        )}
      </div>
      <p className="mt-0.5 text-[11px] text-zinc-500">
        {label} {p ? timeSec(p.at, tz) : ""}
      </p>
    </div>
  );
}

export function TicketSummary({
  ticket: t,
  tz,
  slots,
  lines,
  checklist,
  pitches,
  crewOpen,
  crewClose,
  memberName,
  showCompare,
}: {
  ticket: Ticket;
  tz: string;
  slots: SlotView[];
  lines: Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  checklist: ChecklistItem[];
  pitches: { id: string; item_name: string; accepted: boolean; recorded_at: string }[];
  crewOpen: string[];
  crewClose: string[];
  memberName: string | null;
  showCompare: boolean;
}) {
  const mins = t.closed_at ? Math.round((t.duration_seconds ?? 0) / 60) : null;
  return (
    <div className="space-y-4">
      {t.status === "void" && (
        <div className="card border-2 border-zinc-400 bg-zinc-100">
          <p className="text-lg font-extrabold">VOID</p>
          <p className="text-sm">Reason: {t.void_reason}</p>
          <p className="text-xs text-zinc-500">
            Voided at {timeSec(t.voided_at, tz)} during &quot;{STATUS_LABEL[t.void_from_status] ?? t.void_from_status}&quot;
          </p>
        </div>
      )}

      {t.status === "closed" && (
        <div className="card">
          <div className="grid grid-cols-3 text-center">
            <div>
              <p className="text-2xl font-black">{money(t.total)}</p>
              <p className="text-xs text-zinc-500">{t.payment_method?.toUpperCase()}</p>
            </div>
            <div>
              <p className="text-2xl font-black">{mins !== null ? duration(mins) : "—"}</p>
              <p className="text-xs text-zinc-500">on the car</p>
            </div>
            <div>
              <p className="text-2xl font-black">{crewClose.length || crewOpen.length}</p>
              <p className="text-xs text-zinc-500">crew</p>
            </div>
          </div>
          <p className="mt-2 text-center text-xs text-zinc-500">
            In {timeSec(t.opened_at, tz)} · Out {timeSec(t.closed_at, tz)}
            {memberName ? ` · Member: ${memberName}` : ""}
          </p>
        </div>
      )}

      {showCompare && (
        <div className="card">
          <h2 className="h2 mb-2">Before / After</h2>
          <div className="space-y-3">
            {slots.map((s) => (
              <div key={s.id}>
                <p className="mb-1 text-sm font-bold">
                  {s.grp}: {s.label}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Shot label="Before" p={s.before} tz={tz} />
                  <Shot label="After" p={s.after} tz={tz} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <details className="card">
        <summary className="cursor-pointer font-bold">Details & timestamps</summary>
        <div className="mt-3 space-y-4 text-sm">
          <div>
            <p className="font-bold">Bill</p>
            <ul>
              {lines.map((l) => (
                <li key={l.id} className={`flex justify-between ${l.removed_at ? "text-zinc-400 line-through" : ""}`}>
                  <span>
                    {l.kind === "discount" ? "Discount: " : ""}
                    {l.name}
                    {l.is_upsell ? " (upsell)" : ""}
                    {l.reason ? ` · ${l.reason}` : ""}
                    <span className="text-xs text-zinc-400"> · {timeSec(l.added_at, tz)}</span>
                  </span>
                  <span>{l.kind === "discount" ? "−" : ""}{money(l.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-bold">Upsell pitches</p>
            {pitches.length === 0 ? (
              <p className="text-zinc-500">None recorded</p>
            ) : (
              <ul>
                {pitches.map((p) => (
                  <li key={p.id}>
                    {timeSec(p.recorded_at, tz)} · {p.item_name}: {p.accepted ? "SOLD" : "declined"}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="font-bold">Checklist</p>
            <ul>
              {checklist
                .filter((c) => c.status !== "removed")
                .map((c) => (
                  <li key={c.id} className="flex justify-between gap-2">
                    <span>
                      {c.completed_at ? "✓" : "✗"} {c.label}
                      {c.value ? ` · ${c.value}` : ""}
                    </span>
                    <span className="shrink-0 tabular-nums text-zinc-500">{c.completed_at ? timeSec(c.completed_at, tz) : "—"}</span>
                  </li>
                ))}
            </ul>
          </div>
          <div>
            <p className="font-bold">Crew clocked in</p>
            <p>At open: {crewOpen.join(", ") || "nobody"}</p>
            <p>At close: {crewClose.join(", ") || "—"}</p>
          </div>
        </div>
      </details>
    </div>
  );
}
