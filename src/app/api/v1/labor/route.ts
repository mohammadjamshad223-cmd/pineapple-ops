import { withApiKey, apiRpc, dateParam } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Labor hours, labor % and per-person hours. ?from=&to= (default: last 7 days). Pay only if the key allows wages. */
export async function GET(req: Request) {
  return withApiKey(req, ({ admin, key, url }) => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: key.timezone }).format(new Date());
    const to = dateParam(url, "to") ?? today;
    const from =
      dateParam(url, "from") ??
      new Date(Date.parse(to + "T12:00:00Z") - 6 * 86400000).toISOString().slice(0, 10);
    return apiRpc(admin, "api_labor", { p_key: key.id, p_from: from, p_to: to });
  });
}
