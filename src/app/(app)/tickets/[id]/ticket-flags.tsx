import Link from "next/link";
import { FlagIcon } from "@heroicons/react/24/solid";

type F = { id: string; kind: string; severity: string; title: string; reviewed_at: string | null };

/** Owner only: flags the system raised on this car. */
export function TicketFlags({ flags }: { flags: F[] }) {
  const open = flags.filter((f) => !f.reviewed_at);
  return (
    <Link
      href="/admin/flags"
      className={`press flex items-start gap-3 rounded-3xl p-4 ring-1 ${
        open.length ? "bg-red-50 text-red-900 ring-red-200" : "bg-zinc-50 text-zinc-600 ring-black/5"
      }`}
    >
      <FlagIcon className="mt-0.5 size-5 shrink-0" />
      <span className="space-y-1 text-sm">
        <span className="block font-bold">
          {open.length ? `${open.length} flag${open.length > 1 ? "s" : ""} to review` : "Flags reviewed"}
        </span>
        {flags.map((f) => (
          <span key={f.id} className={`block ${f.reviewed_at ? "line-through opacity-60" : ""}`}>
            {f.title}
          </span>
        ))}
      </span>
    </Link>
  );
}
