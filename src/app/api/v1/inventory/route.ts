import { withApiKey, apiRpc, dateParam } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Opening/closing counts, usage, restocks and low items for a day. ?date= (default today). */
export async function GET(req: Request) {
  return withApiKey(req, ({ admin, key, url }) =>
    apiRpc(admin, "api_inventory", { p_key: key.id, p_date: dateParam(url, "date") }),
  );
}
