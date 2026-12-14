import { openApiSpec } from "@/lib/openapi";

export const dynamic = "force-dynamic";

/** The API description (OpenAPI 3.1). Public: it contains no data. */
export function GET(req: Request) {
  return Response.json(openApiSpec(new URL(req.url).origin));
}
