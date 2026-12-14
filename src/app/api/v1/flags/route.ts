import { withApiKey, apiRpc, dateParam, ApiError } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Flags. ?status=open|reviewed|all (default open) &from= &to= */
export async function GET(req: Request) {
  return withApiKey(req, ({ admin, key, url }) => {
    const status = url.searchParams.get("status") ?? "open";
    if (!["open", "reviewed", "all"].includes(status)) throw new ApiError(400, "status must be open, reviewed or all");
    return apiRpc(admin, "api_flags", {
      p_key: key.id,
      p_status: status,
      p_from: dateParam(url, "from"),
      p_to: dateParam(url, "to"),
    });
  });
}
