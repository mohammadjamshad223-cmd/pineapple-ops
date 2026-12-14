import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/photos";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Nightly job (Vercel Cron, see vercel.json):
 *   1. Deletes photo FILES older than 7 days (records and timestamps are kept).
 *   2. Makes sure every active location has today's day + checklists.
 *   3. Runs the cheating-flag check on yesterday and today (Phase 2).
 * Protected by CRON_SECRET (Vercel sends it automatically as a Bearer token).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  let deleted = 0;
  for (let round = 0; round < 20; round++) {
    const { data, error } = await admin.rpc("photos_to_purge", { p_days: 7, p_limit: 500 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const rows = (data ?? []) as { kind: string; id: string; storage_path: string }[];
    if (!rows.length) break;
    // Sample-data photos are shared placeholders: mark them, never delete the files.
    const paths = rows.map((r) => r.storage_path).filter((p) => p && !p.startsWith("demo/"));
    for (let i = 0; i < paths.length; i += 100) {
      const { error: rmErr } = await admin.storage.from(PHOTO_BUCKET).remove(paths.slice(i, i + 100));
      if (rmErr) return NextResponse.json({ error: rmErr.message }, { status: 500 });
    }
    const { error: markErr } = await admin.rpc("mark_photos_purged", {
      p_ticket_photo_ids: rows.filter((r) => r.kind === "ticket").map((r) => r.id),
      p_checklist_item_ids: rows.filter((r) => r.kind === "checklist").map((r) => r.id),
    });
    if (markErr) return NextResponse.json({ error: markErr.message }, { status: 500 });
    deleted += paths.length;
  }
  const { data: days } = await admin.rpc("ensure_today_all");
  const { data: flags, error: flagErr } = await admin.rpc("detect_flags_all");
  if (flagErr) return NextResponse.json({ error: flagErr.message }, { status: 500 });
  return NextResponse.json({ ok: true, photosDeleted: deleted, locations: days, newFlags: flags });
}
