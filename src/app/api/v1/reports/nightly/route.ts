import { withApiKey, apiRpc, dateParam } from "@/lib/api";

export const dynamic = "force-dynamic";

/** The full nightly report as JSON. ?date=YYYY-MM-DD (default: today). */
export async function GET(req: Request) {
  return withApiKey(req, ({ admin, key, url }) =>
    apiRpc(admin, "api_report", { p_key: key.id, p_date: dateParam(url, "date") }),
  );
}
