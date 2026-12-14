import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanError } from "@/lib/rpc";

/**
 * Read API for Grok and other tools.
 *
 * Keys look like "pk_live_" + 40 random characters. Only the SHA-256 hash is stored,
 * so a key can be shown once and never again. The owner can turn keys off at any time.
 * Every database call re-checks the key, its location and whether it may write.
 */
export type ApiKey = {
  id: string;
  label: string;
  location_id: string;
  location_code: string;
  location_name: string;
  timezone: string;
  include_wages: boolean;
  can_write: boolean;
  rate_limited: boolean;
};

export function generateApiKey() {
  const key = "pk_live_" + randomBytes(30).toString("base64url");
  return { key, hash: hashApiKey(key), prefix: key.slice(0, 12) };
}

export function hashApiKey(key: string) {
  return createHash("sha256").update(key.trim()).digest("hex");
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function dateParam(url: URL, name: string, required = false): string | null {
  const v = url.searchParams.get(name);
  if (!v) {
    if (required) throw new ApiError(400, `Missing ?${name}=YYYY-MM-DD`);
    return null;
  }
  if (!DATE.test(v) || Number.isNaN(Date.parse(v + "T12:00:00Z"))) {
    throw new ApiError(400, `${name} must look like 2026-12-15`);
  }
  return v;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function keyFrom(req: Request, allowQuery: boolean) {
  const auth = req.headers.get("authorization") ?? "";
  const m = auth.match(/^Bearer\s+(\S+)$/i);
  if (m) return m[1];
  const header = req.headers.get("x-api-key");
  if (header) return header.trim();
  // Some AI tools can only open a plain link. Allowed for reading only.
  if (allowQuery) return new URL(req.url).searchParams.get("key");
  return null;
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });

/**
 * Wrap an API route: checks the key, the rate limit, logs the request, turns errors into JSON.
 * Writes (POST) only accept the key in a header, never in the link.
 */
export async function withApiKey(
  req: Request,
  handler: (ctx: { key: ApiKey; url: URL; admin: ReturnType<typeof createAdminClient> }) => Promise<Response | unknown>,
  opts: { write?: boolean } = {},
) {
  const url = new URL(req.url);
  const raw = keyFrom(req, !opts.write);
  if (!raw) {
    return json(
      { error: "Missing API key. Send it as: Authorization: Bearer pk_live_..." },
      401,
      { "WWW-Authenticate": "Bearer" },
    );
  }
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
  const { data, error } = await admin.rpc("api_key_check", { p_key_hash: hashApiKey(raw) });
  if (error) return json({ error: "Server problem checking the key" }, 500);
  const key = data as ApiKey | null;
  if (!key) return json({ error: "API key is not valid or was turned off" }, 401, { "WWW-Authenticate": "Bearer" });

  const path = url.pathname;
  const log = (status: number) => admin.rpc("api_log", { p_key: key.id, p_method: req.method, p_path: path, p_status: status });

  if (key.rate_limited) {
    await log(429);
    return json({ error: "Too many requests. Limit is 120 a minute." }, 429, { "Retry-After": "60" });
  }
  if (opts.write && !key.can_write) {
    await log(403);
    return json({ error: "This API key is read-only" }, 403);
  }

  let res: Response;
  try {
    const out = await handler({ key, url, admin });
    res = out instanceof Response ? out : json(out);
  } catch (e) {
    if (e instanceof ApiError) res = json({ error: e.message }, e.status);
    else {
      const msg = cleanError((e as { message?: string }).message ?? String(e));
      const status = /not found/i.test(msg) ? 404 : /permission|read-only/i.test(msg) ? 403 : 400;
      res = json({ error: msg }, status);
    }
  }
  await log(res.status);
  return res;
}

/** Call a service-only api_* database function; throws its error so withApiKey can report it. */
export async function apiRpc<T>(admin: ReturnType<typeof createAdminClient>, fn: string, args: Record<string, unknown>) {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text.trim()) return {};
  if (text.length > 10_000) throw new ApiError(413, "Body is too large");
  try {
    const v = JSON.parse(text);
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {}
  throw new ApiError(400, "Body must be a JSON object");
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
