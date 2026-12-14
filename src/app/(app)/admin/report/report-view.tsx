"use client";
import { useState, useTransition } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Text, Heading } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Lightbox, type LightboxMedia } from "@astryxdesign/core/Lightbox";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Banner } from "@astryxdesign/core/Banner";
import { useToast } from "@astryxdesign/core/Toast";
import { ChevronLeftIcon, ChevronRightIcon, CameraIcon } from "@heroicons/react/24/outline";
import { Figure } from "@/components/figure";
import { reviewFlag, reopenFlag } from "@/app/actions/admin";
import { money, time, dayLabel } from "@/lib/format";
import { qty, type InventoryDay } from "@/lib/inventory-types";

// ---------- types (shape of public.nightly_report) ----------
type DayNumbers = {
  cars: number;
  revenue: number;
  avg_ticket: number | null;
  upsell_rate_pct: number | null;
  pitch_rate_pct: number | null;
  upsell_revenue: number;
  upsell_sold_cars: number;
  pitched_cars: number;
};
export type Flag = {
  id: string;
  kind: string;
  severity: "low" | "medium" | "high";
  title: string;
  ticket_id: string | null;
  run_id: string | null;
  detected_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  comments: { body: string; by: string; at: string }[];
};
export type Report = {
  location: { name: string; timezone: string };
  date: string;
  day: { opens_at: string | null; closes_at: string | null; is_closed: boolean; closed_reason: string | null };
  totals: DayNumbers;
  last_week: DayNumbers & { date: string };
  payments: { cash: number; card: number; cash_cars: number; card_cars: number; free_cars: number; discounts: number };
  status_counts: { closed: number; void: number; open: number };
  packages: { name: string; cars: number; revenue: number; avg_minutes: number | null; min_minutes: number | null }[];
  addons: { name: string; count: number; upsold: number; revenue: number }[];
  reviews: { asked: number; will_review: number; declined: number };
  loyalty?: { asked: number; gave: number; already_has: number; declined: number };
  inventory?: InventoryDay;
  checklists: { run_id: string; name: string; total: number; done: number; late: number; missed: number; pending: number; excused: number }[];
  missed: { label: string; list: string; due_at: string; run_id: string }[];
  late: { label: string; list: string; due_at: string; completed_at: string }[];
  voids: { ticket_id: string; ticket_no: number; reason: string; from_status: string; by: string | null }[];
  discounts: { ticket_id: string; ticket_no: number; name: string; amount: number; reason: string; by: string | null }[];
  labor: {
    sales: number;
    labor_cost: number;
    labor_hours: number;
    labor_pct: number | null;
    people: number;
    target_pct: number;
    alerts: number;
    alerts_acknowledged: number;
  };
  flags: Flag[];
  open_flags_all_days: number;
};
type Shot = { slot: string; url: string | null; deleted: boolean };
export type GalleryCar = {
  id: string;
  ticketNo: number;
  title: string;
  status: string;
  total: number;
  before: Shot[];
  after: Shot[];
};

const FLAG_HELP: Record<string, string> = {
  fast_ticket: "Finished faster than this package can really be done.",
  rushed_checklist: "Items were tapped through in seconds instead of being checked.",
  photo_burst: "Photos were taken too close together to have walked around the car.",
  reused_photo: "A photo matches a different car or another day.",
  labor_alert_ignored: "The labor pop-up sat on the screen without anyone acknowledging it.",
  labor_over_after_alert: "Labor stayed over target after the MOD acknowledged the alert.",
  void_after_work: "Car was voided after work started. Make sure it wasn't a cash wash.",
  unclosed_ticket: "Car was never closed. It may have been paid but not recorded.",
  inventory_count_missing: "The opening or closing inventory count was skipped.",
  inventory_unusual: "Product went missing overnight or was used far more than usual.",
};

function shiftDate(d: string, days: number) {
  const [y, m, day] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, day + days, 12));
  return t.toISOString().slice(0, 10);
}

function pctChange(now: number | null | undefined, then: number | null | undefined) {
  if (now == null || then == null || Number(then) === 0) return null;
  return Math.round(((Number(now) - Number(then)) / Number(then)) * 100);
}

// ---------- page ----------
export function ReportView({ report: r, gallery, today }: { report: Report; gallery: GalleryCar[]; today: string }) {
  const openFlags = r.flags.filter((f) => !f.reviewed_at);
  const doneFlags = r.flags.filter((f) => f.reviewed_at);
  const checklistTotal = r.checklists.reduce((a, c) => a + c.total - c.excused, 0);
  const checklistOnTime = r.checklists.reduce((a, c) => a + c.done, 0);
  const isToday = r.date === today;

  return (
    <VStack gap={6} className="fade-up">
      {/* Date navigation */}
      <VStack gap={2}>
        <HStack justify="between" align="center">
          <VStack gap={0.5}>
            <Text type="supporting">Nightly report · {r.location.name}</Text>
            <Heading level={1}>{isToday ? "Today" : dayLabel(r.date)}</Heading>
          </VStack>
          <HStack gap={1}>
            <Button label="Previous day" isIconOnly icon={<ChevronLeftIcon className="size-5" />} href={`/admin/report?date=${shiftDate(r.date, -1)}`} />
            <Button
              label="Next day"
              isIconOnly
              icon={<ChevronRightIcon className="size-5" />}
              href={`/admin/report?date=${shiftDate(r.date, 1)}`}
              isDisabled={r.date >= today}
            />
          </HStack>
        </HStack>
        {!isToday && <Button label="Jump to today" variant="ghost" size="sm" href="/admin/report" />}
      </VStack>

      {r.day.is_closed && (
        <Banner status="warning" title="Closed this day" description={r.day.closed_reason ?? undefined} collapsible={false} />
      )}

      {/* Flags first: what needs the owner's eye */}
      <VStack gap={3}>
        <HStack justify="between" align="center">
          <Heading level={2}>Needs your eye</Heading>
          {openFlags.length > 0 && <Badge variant="error" label={`${openFlags.length} to review`} />}
        </HStack>
        {openFlags.length === 0 ? (
          <Card variant="muted">
            <EmptyState
              icon={<Figure name="Vault" label="Locked vault" size={150} />}
              title={r.flags.length ? "All flags reviewed" : "Nothing suspicious"}
              description={
                r.flags.length
                  ? "Every flag for this day has been looked at."
                  : "No rushed checklists, too-fast cars or reused photos found."
              }
            />
          </Card>
        ) : (
          <FlagStack flags={openFlags} />
        )}
        {doneFlags.length > 0 && (
          <Collapsible trigger={<Text type="supporting">{doneFlags.length} reviewed</Text>} defaultIsOpen={false}>
            <VStack gap={2}>
              {doneFlags.map((f) => (
                <FlagCard key={f.id} flag={f} />
              ))}
            </VStack>
          </Collapsible>
        )}
        {r.open_flags_all_days > openFlags.length && (
          <Button label={`All open flags (${r.open_flags_all_days})`} variant="ghost" size="sm" href="/admin/flags" />
        )}
      </VStack>

      {/* Headline numbers vs same day last week */}
      <VStack gap={3}>
        <HStack justify="between" align="end">
          <Heading level={2}>The numbers</Heading>
          <Text type="supporting">vs {dayLabel(r.last_week.date)}</Text>
        </HStack>
        <Grid columns={2} gap={2}>
          <Stat label="Cars" value={String(r.totals.cars)} change={pctChange(r.totals.cars, r.last_week.cars)} />
          <Stat label="Revenue" value={money(r.totals.revenue)} change={pctChange(r.totals.revenue, r.last_week.revenue)} />
          <Stat label="Avg ticket" value={money(r.totals.avg_ticket)} change={pctChange(r.totals.avg_ticket, r.last_week.avg_ticket)} />
          <Stat
            label="Upsell rate"
            value={r.totals.upsell_rate_pct == null ? "—" : `${r.totals.upsell_rate_pct}%`}
            sub={`${r.totals.upsell_sold_cars} sold · ${money(r.totals.upsell_revenue)}`}
            pointsChange={
              r.totals.upsell_rate_pct != null && r.last_week.upsell_rate_pct != null
                ? Math.round((r.totals.upsell_rate_pct - r.last_week.upsell_rate_pct) * 10) / 10
                : null
            }
          />
          <Stat
            label="Labor"
            value={r.labor.labor_pct == null ? "—" : `${r.labor.labor_pct}%`}
            sub={`target ≤ ${Number(r.labor.target_pct)}%`}
            tone={r.labor.labor_pct != null && r.labor.labor_pct > Number(r.labor.target_pct) ? "bad" : "good"}
          />
          <Stat
            label="Checklists on time"
            value={checklistTotal ? `${Math.round((checklistOnTime / checklistTotal) * 100)}%` : "—"}
            sub={`${r.missed.length} missed · ${r.late.length} late`}
            tone={r.missed.length ? "bad" : "good"}
          />
        </Grid>
      </VStack>

      {/* Money */}
      <Section title="Money">
        <List hasDividers>
          <Item label="Card" description={`${r.payments.card_cars} cars`} endContent={<Num>{money(r.payments.card)}</Num>} />
          <Item label="Cash" description={`${r.payments.cash_cars} cars`} endContent={<Num>{money(r.payments.cash)}</Num>} />
          {r.payments.free_cars > 0 && (
            <Item label="Free (member washes)" endContent={<Num>{r.payments.free_cars} cars</Num>} />
          )}
          <Item
            label="Discounts given"
            description={`${r.discounts.length} cars`}
            endContent={<Num>{money(r.payments.discounts)}</Num>}
          />
          <Item
            label="Voided cars"
            endContent={<Num>{r.status_counts.void}</Num>}
          />
          {r.status_counts.open > 0 && <Item label="Still open" endContent={<Num>{r.status_counts.open}</Num>} />}
        </List>
        {(r.voids.length > 0 || r.discounts.length > 0) && (
          <Collapsible trigger={<Text weight="semibold">Voids and discounts</Text>} defaultIsOpen={false}>
            <List hasDividers density="compact">
              {r.voids.map((v) => (
                <Item
                  key={v.ticket_id}
                  href={`/tickets/${v.ticket_id}`}
                  label={`Car #${v.ticket_no} voided`}
                  description={`"${v.reason}" · at ${v.from_status.replace("_", " ")}${v.by ? ` · ${v.by}` : ""}`}
                  descriptionLines={2}
                  startContent={<StatusDot variant="error" label="Void" />}
                />
              ))}
              {r.discounts.map((d) => (
                <Item
                  key={d.ticket_id + d.name}
                  href={`/tickets/${d.ticket_id}`}
                  label={`Car #${d.ticket_no}: ${d.name}`}
                  description={`"${d.reason}"${d.by ? ` · ${d.by}` : ""}`}
                  descriptionLines={2}
                  startContent={<StatusDot variant="warning" label="Discount" />}
                  endContent={<Num>−{money(d.amount)}</Num>}
                />
              ))}
            </List>
          </Collapsible>
        )}
      </Section>

      {/* Packages */}
      <Section title="Packages">
        {r.packages.length === 0 ? (
          <Text type="supporting">No cars closed.</Text>
        ) : (
          <List hasDividers>
            {r.packages.map((p) => (
              <Item
                key={p.name}
                label={p.name}
                description={`${p.cars} cars · avg ${p.avg_minutes ?? "—"} min${p.min_minutes ? ` (min ${p.min_minutes})` : ""}`}
                endContent={<Num>{money(p.revenue)}</Num>}
              />
            ))}
          </List>
        )}
      </Section>

      {/* Upsells */}
      <Section title="Upsells and add-ons">
        <Text type="supporting">
          Pitched on {r.totals.pitched_cars} of {r.totals.cars} cars ({r.totals.pitch_rate_pct ?? 0}%) · last week{" "}
          {r.last_week.pitch_rate_pct ?? 0}%
        </Text>
        {r.addons.length > 0 && (
          <List hasDividers>
            {r.addons.map((a) => (
              <Item
                key={a.name}
                label={a.name}
                description={`${a.count} sold${a.upsold ? ` · ${a.upsold} from a pitch` : ""}`}
                endContent={<Num>{money(a.revenue)}</Num>}
              />
            ))}
          </List>
        )}
      </Section>

      {/* Reviews */}
      <Section title="Google reviews">
        <ProgressBar
          label="Customers who said they'd leave a review"
          value={r.reviews.will_review}
          max={Math.max(1, r.reviews.asked)}
          hasValueLabel
          formatValueLabel={(v, m) => `${v} of ${m}`}
        />
      </Section>

      {/* Loyalty cards */}
      {r.loyalty && r.loyalty.asked > 0 && (
        <Section title="Loyalty cards">
          <ProgressBar
            label="Cars that got a loyalty card or already had one"
            value={r.loyalty.gave + r.loyalty.already_has}
            max={Math.max(1, r.loyalty.asked)}
            hasValueLabel
            formatValueLabel={(v, m) => `${v} of ${m}`}
          />
          <Text type="supporting">
            {r.loyalty.gave} new cards given · {r.loyalty.already_has} already had one · {r.loyalty.declined} didn&apos;t want one
          </Text>
        </Section>
      )}

      {/* Checklists */}
      <Section title="Checklists">
        <VStack gap={3}>
          {r.checklists.map((c) => (
            <VStack key={c.run_id} gap={1}>
              <ProgressBar
                label={c.name}
                value={c.done + c.late}
                max={Math.max(1, c.total - c.excused)}
                variant={c.missed ? "error" : c.late ? "warning" : "success"}
                hasValueLabel
                formatValueLabel={(v, m) => `${v}/${m}${c.late ? ` · ${c.late} late` : ""}${c.missed ? ` · ${c.missed} missed` : ""}`}
              />
            </VStack>
          ))}
        </VStack>
        {r.missed.length > 0 && (
          <List hasDividers density="compact" header={<Text weight="semibold">Missed</Text>}>
            {r.missed.map((m, i) => (
              <Item
                key={i}
                href={`/checklists/${m.run_id}`}
                label={m.label}
                description={`${m.list} · was due ${time(m.due_at, r.location.timezone)}`}
                startContent={<StatusDot variant="error" label="Missed" />}
              />
            ))}
          </List>
        )}
      </Section>

      {/* Labor */}
      <Section title="Labor">
        <List hasDividers>
          <Item label="Labor cost" description={`${r.labor.labor_hours} hours · ${r.labor.people} people`} endContent={<Num>{money(r.labor.labor_cost)}</Num>} />
          <Item label="Sales" endContent={<Num>{money(r.labor.sales)}</Num>} />
          <Item
            label="Labor alerts"
            description={r.labor.alerts ? `${r.labor.alerts_acknowledged} acknowledged` : "None. Stayed under target."}
            endContent={<Num>{r.labor.alerts}</Num>}
          />
          <Item label="Week and month view" description="Hours and pay per person, labor % per day" href="/admin/labor" />
        </List>
      </Section>

      {/* Inventory */}
      {r.inventory && r.inventory.items_total > 0 && (
        <Section title="Inventory">
          <List hasDividers density="compact">
            <Item
              label="Counts"
              description={`Opening ${r.inventory.opening_counted_at ? time(r.inventory.opening_counted_at, r.location.timezone) : "not done"} · Closing ${
                r.inventory.closing_counted_at ? time(r.inventory.closing_counted_at, r.location.timezone) : "not done"
              }`}
              href={`/admin/inventory?date=${r.date}`}
            />
            {r.inventory.items
              .filter((i) => i.used || i.missing_overnight || i.is_low)
              .map((i) => (
                <Item
                  key={i.id}
                  label={i.name}
                  description={[
                    i.missing_overnight ? `${qty(i.missing_overnight)} missing overnight` : null,
                    i.is_low ? "running low" : null,
                    i.avg_used_14d !== null ? `usually ${qty(i.avg_used_14d)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  endContent={<Num>{i.used ? `${qty(i.used)} ${i.unit}` : "—"}</Num>}
                />
              ))}
          </List>
        </Section>
      )}

      {/* Photos */}
      <Gallery cars={gallery} />
    </VStack>
  );
}

// ---------- pieces ----------
function FlagStack({ flags }: { flags: Flag[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? flags : flags.slice(0, 3);
  return (
    <VStack gap={2}>
      {shown.map((f) => (
        <FlagCard key={f.id} flag={f} />
      ))}
      {flags.length > 3 && !all && (
        <Button label={`Show ${flags.length - 3} more`} variant="secondary" onClick={() => setAll(true)} />
      )}
    </VStack>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <VStack gap={3}>
      <Heading level={2}>{title}</Heading>
      <Card>
        <VStack gap={3}>{children}</VStack>
      </Card>
    </VStack>
  );
}

function Num({ children }: { children: React.ReactNode }) {
  return (
    <Text weight="semibold" hasTabularNumbers>
      {children}
    </Text>
  );
}

function Stat({
  label,
  value,
  sub,
  change,
  pointsChange,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  change?: number | null;
  pointsChange?: number | null;
  tone?: "good" | "bad";
}) {
  const delta = change ?? pointsChange;
  const deltaText =
    delta == null ? null : `${delta > 0 ? "▲" : delta < 0 ? "▼" : "•"} ${Math.abs(delta)}${change != null ? "%" : " pts"}`;
  return (
    <Card>
      <VStack gap={1}>
        <Text type="supporting">{label}</Text>
        <Text size="2xl" weight="bold" hasTabularNumbers className={tone === "bad" ? "text-red-600" : undefined}>
          {value}
        </Text>
        {deltaText && (
          <Text type="supporting" className={delta! > 0 ? "text-emerald-700" : delta! < 0 ? "text-red-600" : undefined}>
            {deltaText}
          </Text>
        )}
        {sub && <Text type="supporting">{sub}</Text>}
      </VStack>
    </Card>
  );
}

export function FlagCard({ flag }: { flag: Flag }) {
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const showToast = useToast();
  const reviewed = !!flag.reviewed_at;
  const run = (fn: () => Promise<{ ok: boolean; error?: string } | void>, ok: string) =>
    start(async () => {
      const res = await fn();
      if (res && !res.ok) showToast({ body: res.error ?? "Something went wrong", type: "error" });
      else {
        showToast({ body: ok });
        setNote("");
        setOpen(false);
      }
    });
  const variant = flag.severity === "high" ? "error" : flag.severity === "medium" ? "warning" : "neutral";
  return (
    <Card variant={reviewed ? "muted" : "default"}>
      <VStack gap={2}>
        <HStack gap={2} align="start">
          <StatusDot variant={reviewed ? "success" : variant} label={reviewed ? "Reviewed" : flag.severity} />
          <VStack gap={0.5}>
            <Text weight="semibold">{flag.title}</Text>
            <Text type="supporting">{FLAG_HELP[flag.kind]}</Text>
          </VStack>
        </HStack>
        {flag.comments.map((c, i) => (
          <Text key={i} type="supporting">
            💬 {c.body} <Text type="supporting" color="secondary">— {c.by}</Text>
          </Text>
        ))}
        {reviewed ? (
          <HStack justify="between" align="center">
            <Text type="supporting">✓ Reviewed by {flag.reviewed_by}</Text>
            <Button label="Reopen" variant="ghost" size="sm" isLoading={pending} onClick={() => run(() => reopenFlag(flag.id), "Flag reopened")} />
          </HStack>
        ) : (
          <>
            {open && (
              <TextArea label="Note (optional)" value={note} onChange={setNote} rows={2} placeholder="What you found or did about it" />
            )}
            <HStack gap={2} wrap="wrap">
              <Button
                label={open ? "Save as reviewed" : "Looks fine"}
                variant="primary"
                isLoading={pending}
                onClick={() => run(() => reviewFlag(flag.id, note || undefined), "Marked reviewed")}
              />
              {!open && <Button label="Add note" variant="secondary" onClick={() => setOpen(true)} />}
              {flag.ticket_id && <Button label="Open car" variant="ghost" href={`/tickets/${flag.ticket_id}`} />}
              {!flag.ticket_id && flag.run_id && <Button label="Open list" variant="ghost" href={`/checklists/${flag.run_id}`} />}
            </HStack>
          </>
        )}
      </VStack>
    </Card>
  );
}

function Gallery({ cars }: { cars: GalleryCar[] }) {
  const [openCar, setOpenCar] = useState<GalleryCar | null>(null);
  const [index, setIndex] = useState(0);
  const media: LightboxMedia[] = openCar
    ? openCar.before.flatMap((b, i) => {
        const a = openCar.after[i];
        const out: LightboxMedia[] = [];
        if (b?.url) out.push({ src: b.url, alt: `Before: ${b.slot}`, caption: `BEFORE · ${b.slot}` });
        if (a?.url) out.push({ src: a.url, alt: `After: ${a.slot}`, caption: `AFTER · ${a.slot}` });
        return out;
      })
    : [];
  return (
    <VStack gap={3}>
      <Heading level={2}>Before and after</Heading>
      {cars.length === 0 ? (
        <Card variant="muted">
          <EmptyState
            icon={<Figure name="Slow" label="Conveyor belt" size={170} />}
            title="No cars this day"
            description="Photos show up here as cars go through."
          />
        </Card>
      ) : (
        <Grid columns={{ minWidth: 150 }} gap={2}>
          {cars.map((c) => {
            const b = c.before[0];
            const a = c.after[0];
            const hasAny = c.before.some((p) => p.url) || c.after.some((p) => p.url);
            return (
              <button
                key={c.id}
                type="button"
                className="press group overflow-hidden rounded-[var(--radius-container)] bg-[var(--color-background-surface)] text-left shadow-sm ring-1 ring-black/5"
                onClick={() => {
                  if (!hasAny) return;
                  setIndex(0);
                  setOpenCar(c);
                }}
              >
                <span className="grid grid-cols-2 gap-px bg-zinc-200">
                  <Thumb shot={b} tag="Before" />
                  <Thumb shot={a} tag="After" />
                </span>
                <span className="block px-3 py-2">
                  <span className="block text-sm font-semibold">#{c.ticketNo} {c.title}</span>
                  <span className="block text-xs text-zinc-500">
                    {c.status === "closed" ? money(c.total) : "In progress"}
                  </span>
                </span>
              </button>
            );
          })}
        </Grid>
      )}
      <Text type="supporting">Photos are deleted after 7 days. Their timestamps and fingerprints are kept.</Text>
      {openCar && media.length > 0 && (
        <Lightbox
          isOpen
          onOpenChange={(o) => !o && setOpenCar(null)}
          media={media}
          index={index}
          onIndexChange={setIndex}
          hasZoom
        />
      )}
    </VStack>
  );
}

function Thumb({ shot, tag }: { shot?: Shot; tag: string }) {
  return (
    <span className="relative block aspect-[4/3] bg-zinc-100">
      {shot?.url ? (
        <img src={shot.url} alt={`${tag} photo`} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy" />
      ) : (
        <span className="flex h-full flex-col items-center justify-center gap-1 text-[10px] font-semibold text-zinc-400">
          <CameraIcon className="size-5" />
          {shot?.deleted ? "Deleted" : shot ? "Sample" : "None"}
        </span>
      )}
      <span className="absolute left-1.5 top-1.5 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
        {tag}
      </span>
    </span>
  );
}
