import { withApiKey, apiRpc, readJson, ApiError, UUID } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Mark a flag reviewed. Body (optional): {"note": "why it's fine"} */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withApiKey(
    req,
    async ({ admin, key }) => {
      if (!UUID.test(id)) throw new ApiError(404, "Flag not found");
      const body = await readJson(req);
      const note = body.note === undefined || body.note === null ? null : String(body.note);
      return apiRpc(admin, "api_review_flag", { p_key: key.id, p_flag: id, p_note: note });
    },
    { write: true },
  );
}
