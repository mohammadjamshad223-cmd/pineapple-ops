import Link from "next/link";
import { getContext } from "@/lib/session";
import { STATUS_LABEL, dayLabel, duration, money, time, todayIn, vehicleClassLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { supabase, location, isOwner } = await getContext();
  const tz = location.timezone;
  const today = todayIn(tz);
  const sp = await searchParams;
  const date = isOwner && sp.date ? sp.date : today;
  const { data: tickets } = await supabase
    .from("car_tickets")
    .select("id, ticket_no, status, make, model, color, vehicle_class, opened_at, closed_at, duration_seconds, total, member_id")
    .eq("location_id", location.id)
    .eq("business_date", date)
    .order("ticket_no", { ascending: false });
  const list = tickets ?? [];
  const active = list.filter((t) => !["closed", "void"].includes(t.status));
  const rest = list.filter((t) => ["closed", "void"].includes(t.status));

  const prev = new Date(date + "T12:00:00Z");
  prev.setUTCDate(prev.getUTCDate() - 1);
  const next = new Date(date + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  const Row = ({ t }: { t: (typeof list)[number] }) => (
    <li>
      <Link href={`/tickets/${t.id}`} className="flex items-center justify-between gap-2 py-3">
        <span className="min-w-0">
          <span className="font-bold">#{t.ticket_no}</span> {t.color} {t.make} {t.model}
          <span className="block text-xs text-zinc-500">
            {vehicleClassLabel(t.vehicle_class)} · in {time(t.opened_at, tz)}
            {t.closed_at ? ` · out ${time(t.closed_at, tz)} · ${duration(Math.round((t.duration_seconds ?? 0) / 60))}` : ""}
            {t.member_id ? " · ⭐ member" : ""}
          </span>
        </span>
        <span className="shrink-0 text-right">
          {t.status === "closed" ? (
            <span className="font-bold">{money(t.total)}</span>
          ) : (
            <span className={`chip ${t.status === "void" ? "bg-zinc-200 text-zinc-600" : "bg-amber-100 text-amber-900"}`}>
              {STATUS_LABEL[t.status]}
            </span>
          )}
        </span>
      </Link>
    </li>
  );

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="h1">Cars</h1>
        {isOwner && (
          <div className="flex items-center gap-1 text-sm">
            <Link className="btn btn-ghost min-h-10 px-3" href={`/tickets?date=${iso(prev)}`}>‹</Link>
            <span className="px-1 font-semibold">{date === today ? "Today" : dayLabel(date)}</span>
            {date < today && <Link className="btn btn-ghost min-h-10 px-3" href={`/tickets?date=${iso(next)}`}>›</Link>}
          </div>
        )}
      </div>
      {date === today && (
        <Link href="/tickets/new" className="btn btn-primary btn-lg w-full text-xl">
          + New Car
        </Link>
      )}
      {active.length > 0 && (
        <div className="card">
          <h2 className="h2">In progress ({active.length})</h2>
          <ul className="divide-y divide-zinc-100">{active.map((t) => <Row key={t.id} t={t} />)}</ul>
        </div>
      )}
      <div className="card">
        <h2 className="h2">
          Done ({rest.filter((t) => t.status === "closed").length})
        </h2>
        {rest.length === 0 ? (
          <p className="py-2 text-sm text-zinc-500">No finished cars yet.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">{rest.map((t) => <Row key={t.id} t={t} />)}</ul>
        )}
      </div>
    </>
  );
}
