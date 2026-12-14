import type { InventoryDay } from "@/lib/inventory-types";

/* eslint-disable @typescript-eslint/no-explicit-any */
const $ = (n: unknown) =>
  Number(n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);

/**
 * Plain-English end-of-day summary built from the nightly report.
 * This is what Grok reads at 8:30 PM. Wages only appear if the key allows them.
 */
export function buildSummary(r: any) {
  const lines: string[] = [];
  const t = r.totals ?? {};
  const lw = r.last_week ?? {};
  const name = r.location?.name ?? "Location";
  lines.push(`${name}: day summary for ${r.date}`);

  if (r.day?.is_closed) {
    lines.push(`CLOSED today${r.day.closed_reason ? `: ${r.day.closed_reason}` : ""}.`);
  }

  const vs = pct(Number(t.revenue), Number(lw.revenue));
  lines.push(
    `Sales ${$(t.revenue)} from ${t.cars ?? 0} cars (avg ${$(t.avg_ticket)})` +
      (lw.cars ? `. Same day last week: ${$(lw.revenue)} from ${lw.cars} cars${vs !== null ? ` (${vs >= 0 ? "+" : ""}${vs}%)` : ""}.` : "."),
  );
  const p = r.payments ?? {};
  lines.push(`Cash ${$(p.cash)} (${p.cash_cars ?? 0} cars), card ${$(p.card)} (${p.card_cars ?? 0} cars), discounts ${$(p.discounts)}.`);
  lines.push(
    `Upsells sold on ${t.upsell_sold_cars ?? 0} cars (${t.upsell_rate_pct ?? 0}%) for ${$(t.upsell_revenue)}; pitched on ${t.pitch_rate_pct ?? 0}% of cars.`,
  );
  const rv = r.reviews ?? {};
  lines.push(`Google review asked on ${rv.asked ?? 0} cars; ${rv.will_review ?? 0} said they would leave one.`);

  const ly = r.loyalty ?? {};
  if (ly.asked) {
    lines.push(`Loyalty cards: ${ly.gave ?? 0} given, ${ly.already_has ?? 0} already had one, ${ly.declined ?? 0} did not want one.`);
  }

  const sc = r.status_counts ?? {};
  if (sc.void) lines.push(`${sc.void} car(s) voided.`);
  if (sc.open) lines.push(`${sc.open} car(s) still open (not closed out).`);

  const l = r.labor ?? {};
  if (l.labor_hours !== undefined) {
    lines.push(
      `Labor: ${l.labor_hours} hours, ${l.people ?? 0} shifts` +
        (l.labor_pct !== null && l.labor_pct !== undefined ? `, ${l.labor_pct}% of sales (target ${l.target_pct}%)` : "") +
        (l.labor_cost !== undefined ? `, cost ${$(l.labor_cost)}` : "") +
        (l.alerts ? `. ${l.alerts} labor alert(s), ${l.alerts_acknowledged} acknowledged` : "") +
        ".",
    );
  }

  const missed = (r.missed ?? []) as any[];
  const late = (r.late ?? []) as any[];
  if (missed.length || late.length) {
    lines.push(
      `Checklists: ${missed.length} missed, ${late.length} done late` +
        (missed.length ? ` (missed: ${missed.slice(0, 5).map((m) => m.label).join("; ")}${missed.length > 5 ? "; ..." : ""})` : "") +
        ".",
    );
  } else {
    lines.push("Checklists: nothing missed or late.");
  }

  const inv = r.inventory as InventoryDay | undefined;
  if (inv && inv.items_total) {
    const part = (n: number, what: string, none: string) =>
      n === 0 ? none : n < inv.items_total ? `${what} only ${n} of ${inv.items_total} items` : `${what} done`;
    const counts = [
      part(inv.opening_counted, "opening count", "NO opening count"),
      part(inv.closing_counted, "closing count", "no closing count yet"),
    ].join(", ");
    const missing = inv.items.filter((i) => i.missing_overnight).map((i) => `${i.name} ${Number(i.missing_overnight)} ${i.unit}`);
    const used = inv.items.filter((i) => i.used).map((i) => `${i.name} ${Number(i.used)} ${i.unit}`);
    lines.push(`Inventory: ${counts}.${used.length ? ` Used: ${used.join(", ")}.` : ""}`);
    if (missing.length) lines.push(`Missing overnight (closing count last night was higher than this morning): ${missing.join(", ")}.`);
    if (inv.low.length) lines.push(`Running low: ${inv.low.join(", ")}.`);
  }

  const flags = ((r.flags ?? []) as any[]).filter((f) => !f.reviewed_at);
  if (flags.length) {
    lines.push(`Flags to review today (${flags.length}):`);
    for (const f of flags.slice(0, 15)) lines.push(`- [${f.severity}] ${f.title} (flag id ${f.id})`);
    if (flags.length > 15) lines.push(`- ...and ${flags.length - 15} more`);
  } else {
    lines.push("No open flags today.");
  }
  if (r.open_flags_all_days > flags.length) {
    lines.push(`${r.open_flags_all_days} open flags in total across all days.`);
  }
  return lines.join("\n");
}
