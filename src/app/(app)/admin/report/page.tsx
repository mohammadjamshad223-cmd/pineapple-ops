import { requireOwner } from "@/lib/session";
import { todayIn } from "@/lib/format";
import { signPhotoPaths } from "@/lib/photos";
import { ReportView, type Report, type GalleryCar } from "./report-view";

export const dynamic = "force-dynamic";

export default async function NightlyReportPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { supabase, location } = await requireOwner();
  const today = todayIn(location.timezone);
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;

  const [{ data: report, error }, { data: tickets }] = await Promise.all([
    supabase.rpc("nightly_report", { p_location: location.id, p_date: date }),
    supabase
      .from("car_tickets")
      .select(
        "id, ticket_no, status, make, model, color, total, opened_at, closed_at, " +
          "ticket_photos(phase, storage_path, file_deleted_at, superseded_at, photo_slots(code, label, sort))",
      )
      .eq("location_id", location.id)
      .eq("business_date", date)
      .neq("status", "void")
      .order("ticket_no"),
  ]);
  if (error) throw new Error(error.message);

  type PhotoRow = {
    phase: "before" | "after";
    storage_path: string;
    file_deleted_at: string | null;
    superseded_at: string | null;
    photo_slots: { code: string; label: string; sort: number } | null;
  };
  type TicketRow = {
    id: string;
    ticket_no: number;
    status: string;
    make: string;
    model: string;
    color: string;
    total: number;
    ticket_photos: PhotoRow[];
  };
  const rows = (tickets ?? []) as unknown as TicketRow[];
  const live = rows.flatMap((t) =>
    t.ticket_photos.filter((p) => !p.superseded_at && !p.file_deleted_at && !p.storage_path.startsWith("demo/")),
  );
  const urls = await signPhotoPaths(live.map((p) => p.storage_path));

  const gallery: GalleryCar[] = rows.map((t) => {
    const current = t.ticket_photos
      .filter((p) => !p.superseded_at)
      .sort((a, b) => (a.photo_slots?.sort ?? 0) - (b.photo_slots?.sort ?? 0));
    const pick = (phase: "before" | "after") =>
      current
        .filter((p) => p.phase === phase)
        .map((p) => ({
          slot: p.photo_slots?.label ?? "Photo",
          url: urls[p.storage_path] ?? null,
          deleted: !!p.file_deleted_at,
        }));
    return {
      id: t.id,
      ticketNo: t.ticket_no,
      title: `${t.color} ${t.make} ${t.model}`,
      status: t.status,
      total: Number(t.total),
      before: pick("before"),
      after: pick("after"),
    };
  });

  return <ReportView report={report as Report} gallery={gallery} today={today} />;
}
