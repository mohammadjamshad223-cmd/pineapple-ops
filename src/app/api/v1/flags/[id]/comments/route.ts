import { withApiKey, apiRpc, readJson, ApiError, UUID } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Add a comment to a flag. Body: {"body": "text"} */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withApiKey(
    req,
    async ({ admin, key }) => {
      if (!UUID.test(id)) throw new ApiError(404, "Flag not found");
      const body = await readJson(req);
      if (typeof body.body !== "string" || !body.body.trim()) throw new ApiError(400, 'Send {"body": "your comment"}');
      const out = await apiRpc(admin, "api_comment_flag", { p_key: key.id, p_flag: id, p_body: body.body });
      return Response.json(out, { status: 201, headers: { "Cache-Control": "no-store" } });
    },
    { write: true },
  );
}
