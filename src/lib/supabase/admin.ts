import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. SERVER ONLY. Used for: photo storage (upload, signed URLs,
 * cleanup) and scheduled jobs. Never used to write business tables directly —
 * those writes go through the database functions as the signed-in user.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error(
      "Server setup problem: SUPABASE_SERVICE_ROLE_KEY is missing in Vercel (Settings → Environment Variables), then Redeploy.",
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
