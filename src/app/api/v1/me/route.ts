import { withApiKey } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Check a key works and see what it can do. */
export async function GET(req: Request) {
  return withApiKey(req, async ({ key }) => ({
    key: key.label,
    location: { id: key.location_id, code: key.location_code, name: key.location_name, timezone: key.timezone },
    includes_wages: key.include_wages,
    can_write: key.can_write,
  }));
}
