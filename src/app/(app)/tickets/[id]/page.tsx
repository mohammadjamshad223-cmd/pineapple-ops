import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getContext } from "@/lib/session";
import { signPhotoPaths } from "@/lib/photos";
import type { ChecklistItem } from "@/lib/queries";
import { vehicleClassLabel, time } from "@/lib/format";
import { Stepper } from "./stepper";
import { PhotoStep } from "./photo-step";
import { PackageStep, type CatalogItem } from "./package-step";
import { ServiceStep } from "./service-step";
import { ClosingStep } from "./closing-step";
import { TicketSummary } from "./summary";
import { TicketTools } from "./tools";
import { Timer } from "./timer";
import { Figure } from "@/components/figure";
import { TicketFlags } from "./ticket-flags";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, location, isOwner } = await getContext();
  const tz = location.timezone;

  const { data: t } = await supabase.from("car_tickets").select("*").eq("id", id).maybeSingle();
  if (!t) notFound();

  const [slots, photos, lines, items, pitches, catalog, prices, discounts, member, crew, loc] = await Promise.all([
    supabase.from("photo_slots").select("id, code, label, hint, grp, sort").eq("location_id", t.location_id).eq("active", true).order("sort"),
    supabase.from("ticket_photos").select("id, phase, slot_id, storage_path, received_at, file_deleted_at, superseded_at").eq("ticket_id", id).order("received_at"),
    supabase.from("ticket_line_items").select("*").eq("ticket_id", id).order("added_at"),
    supabase.from("checklist_items_v").select("*").eq("ticket_id", id).order("sort"),
    supabase.from("ticket_upsell_pitches").select("id, item_name, accepted, recorded_at").eq("ticket_id", id).order("recorded_at"),
    supabase.from("catalog_items").select("id, kind, code, name, description, sort, heavy_surcharge, member_discount_pct").eq("location_id", t.location_id).eq("active", true).order("sort"),
    supabase.from("catalog_prices").select("catalog_item_id, vehicle_class, price").eq("location_id", t.location_id),
    supabase.from("discounts").select("id, name, kind, value").eq("location_id", t.location_id).eq("active", true).order("sort"),
    t.member_id ? supabase.from("members").select("id, full_name, plate, tier").eq("id", t.member_id).single() : Promise.resolve({ data: null }),
    supabase.from("ticket_crew").select("event, employee:employees(full_name)").eq("ticket_id", id),
    supabase.from("locations").select("google_review_url").eq("id", t.location_id).single(),
  ]);
  // Owner only (RLS): any cheating flags on this car.
  const flags = isOwner
    ? ((await supabase.from("flags").select("id, kind, severity, title, reviewed_at").eq("ticket_id", id)).data ?? [])
    : [];
  const justClosed =
    t.status === "closed" && t.closed_at && Date.now() - new Date(t.closed_at).getTime() < 10 * 60 * 1000;

  const currentPhotos = (photos.data ?? []).filter((p) => !p.superseded_at);
  const urls = await signPhotoPaths(currentPhotos.filter((p) => !p.file_deleted_at).map((p) => p.storage_path));
  const photoFor = (phase: string, slotId: string) => {
    const p = currentPhotos.find((x) => x.phase === phase && x.slot_id === slotId);
    return p ? { url: p.file_deleted_at ? null : urls[p.storage_path] ?? null, at: p.received_at as string } : null;
  };
  const slotList = (slots.data ?? []).map((s) => ({
    ...s,
    before: photoFor("before", s.id),
    after: photoFor("after", s.id),
  }));

  const priceMap = new Map<string, number>();
  for (const p of prices.data ?? []) if (p.vehicle_class === t.vehicle_class) priceMap.set(p.catalog_item_id, Number(p.price));
  const catalogItems: CatalogItem[] = (catalog.data ?? []).map((c) => ({
    ...c,
    price: (priceMap.get(c.id) ?? 0) + (t.heavy && c.kind !== "membership" ? Number(c.heavy_surcharge) : 0),
    member_discount_pct: Number(c.member_discount_pct),
  }));

  const activeLines = (lines.data ?? []).filter((l) => !l.removed_at);
  const checklist = (items.data ?? []) as ChecklistItem[];
  const reviewUrl = loc.data?.google_review_url as string | null;
  const qr = reviewUrl ? await QRCode.toDataURL(reviewUrl, { margin: 1, width: 480 }) : null;
  const crewNames = (ev: string) =>
    (crew.data ?? [])
      .filter((c) => c.event === ev)
      .map((c) => (c.employee as unknown as { full_name: string }).full_name);

  const open = !["closed", "void"].includes(t.status);

  return (
    <>
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-zinc-500">Car #{t.ticket_no}</p>
            <h1 className="h1 leading-tight">
              {t.color} {t.make} {t.model}
            </h1>
            <p className="text-sm text-zinc-500">
              {vehicleClassLabel(t.vehicle_class)}
              {t.heavy ? " · Wrecker/Dually/Sprinter" : ""}
              {t.plate ? ` · ${t.plate}` : ""}
              {t.customer_name ? ` · ${t.customer_name}` : ""}
            </p>
          </div>
          <div className="text-right">
            {open ? <Timer since={t.opened_at} /> : null}
            <p className="text-xs text-zinc-500">in {time(t.opened_at, tz)}</p>
          </div>
        </div>
        {member.data && (
          <p className="mt-2 inline-block rounded-full bg-black px-3 py-1 text-sm font-bold text-brand">
            ⭐ Member: {member.data.full_name}
          </p>
        )}
      </div>

      {flags.length > 0 && <TicketFlags flags={flags} />}

      {open && <Stepper status={t.status} />}

      {justClosed && (
        <div className="card overflow-hidden bg-zinc-900 text-center text-white ring-0">
          <Figure name="Settle" label="Pieces settling into place" size={160} />
          <p className="text-2xl font-extrabold">Car #{t.ticket_no} done!</p>
          <p className="mb-4 text-sm text-zinc-400">Nice work. Everything is saved.</p>
          <Link href="/tickets/new" className="btn btn-primary btn-lg w-full">
            Start the next car
          </Link>
        </div>
      )}

      {t.status === "before_photos" && (
        <PhotoStep ticketId={id} phase="before" slots={slotList} nextLabel="Next: Choose package" />
      )}
      {t.status === "package" && (
        <PackageStep
          ticketId={id}
          catalog={catalogItems}
          lines={activeLines}
          pitches={pitches.data ?? []}
          pitchItem={checklist.find((c) => c.item_type === "upsell_pitch") ?? null}
          isMember={!!t.member_id}
          total={Number(t.total)}
        />
      )}
      {t.status === "service" && (
        <ServiceStep
          ticketId={id}
          tz={tz}
          items={checklist.filter((c) => c.ticket_stage === "service" && c.status !== "removed")}
          catalog={catalogItems}
          lines={activeLines}
          pitches={pitches.data ?? []}
        />
      )}
      {t.status === "after_photos" && (
        <PhotoStep ticketId={id} phase="after" slots={slotList} nextLabel="Next: Finish with customer" />
      )}
      {t.status === "closing" && (
        <ClosingStep
          ticketId={id}
          tz={tz}
          items={checklist.filter((c) => c.ticket_stage === "closing" && c.status !== "removed")}
          lines={activeLines}
          discounts={discounts.data ?? []}
          subtotal={Number(t.subtotal)}
          discountTotal={Number(t.discount_total)}
          total={Number(t.total)}
          qr={qr}
          isOwner={isOwner}
          hasMembership={activeLines.some((l) => l.kind === "membership")}
          hasCustomerName={!!t.customer_name}
        />
      )}

      {(t.status === "closed" || t.status === "void" || isOwner) && (
        <TicketSummary
          ticket={t}
          tz={tz}
          slots={slotList}
          lines={lines.data ?? []}
          checklist={checklist}
          pitches={pitches.data ?? []}
          crewOpen={crewNames("open")}
          crewClose={crewNames("close")}
          memberName={member.data?.full_name ?? null}
          showCompare={t.status === "closed" || t.status === "void" || isOwner}
        />
      )}

      <TicketTools ticket={t} isOwner={isOwner} />
    </>
  );
}
