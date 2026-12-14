import { NextResponse } from "next/server";
import { withApiKey, apiRpc, dateParam } from "@/lib/api";
import { buildSummary } from "@/lib/summary";

export const dynamic = "force-dynamic";

/**
 * End-of-day summary in plain English (what Grok reads at 8:30 PM).
 * ?date=YYYY-MM-DD (default today) &format=text|json (default json)
 */
export async function GET(req: Request) {
  return withApiKey(req, async ({ admin, key, url }) => {
    const report = await apiRpc<Record<string, unknown>>(admin, "api_report", { p_key: key.id, p_date: dateParam(url, "date") });
    const text = buildSummary(report);
    if (url.searchParams.get("format") === "text") {
      return new NextResponse(text, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return { date: report.date, location: report.location, summary: text, report };
  });
}
