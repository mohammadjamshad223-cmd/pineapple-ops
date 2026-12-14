import { getContext } from "@/lib/session";
import { todayIn } from "@/lib/format";
import { laborRangeFromParams, type LaborRange } from "@/lib/labor-types";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote everything and stop spreadsheet formulas from running.
  return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

/** Payroll export for the owner: one row per person for the date range. */
export async function GET(req: Request) {
  const { supabase, location, isOwner } = await getContext();
  if (!isOwner) return new Response("Owner only", { status: 403 });
  const url = new URL(req.url);
  const { from, to } = laborRangeFromParams(Object.fromEntries(url.searchParams), todayIn(location.timezone));
  const { data, error } = await supabase.rpc("labor_report", { p_location: location.id, p_from: from, p_to: to });
  if (error) return new Response(error.message, { status: 400 });
  const r = data as LaborRange;
  const rows = [
    ["Name", "From", "To", "Hours", "Days worked", "Shifts", "Edited shifts", "Hourly rate", "Pay"],
    ...r.employees.map((e) => [e.name, from, to, e.hours, e.days_worked, e.shifts, e.edited_shifts, e.hourly_rate, e.pay]),
    ["TOTAL", from, to, r.totals.labor_hours, "", "", "", "", r.totals.labor_cost],
  ];
  return new Response(rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="labor-${location.code}-${from}-to-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
