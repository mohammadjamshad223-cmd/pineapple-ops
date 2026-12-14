import { headers } from "next/headers";
import { requireOwner } from "@/lib/session";
import { dateTime } from "@/lib/format";
import { KeyManager, type KeyRow } from "./key-manager";

export const dynamic = "force-dynamic";

export default async function ApiKeysPage() {
  const { supabase, location } = await requireOwner();
  const [{ data: keys }, { data: reqs }] = await Promise.all([
    supabase
      .from("api_keys")
      .select("id, label, prefix, include_wages, can_write, created_at, revoked_at")
      .eq("location_id", location.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("api_requests")
      .select("id, at, key_id, method, path, status")
      .eq("location_id", location.id)
      .order("at", { ascending: false })
      .limit(30),
  ]);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const lastUsed = new Map<string, string>();
  await Promise.all(
    (keys ?? [])
      .filter((k) => !k.revoked_at)
      .map(async (k) => {
        const { data } = await supabase
          .from("api_requests")
          .select("at")
          .eq("key_id", k.id)
          .order("at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data) lastUsed.set(k.id, data.at);
      }),
  );
  const label = new Map((keys ?? []).map((k) => [k.id, k.label]));

  return (
    <>
      <div>
        <h1 className="h1">API keys</h1>
        <p className="text-sm text-zinc-500">
          Let Grok (or another tool) read {location.name}&apos;s numbers. Each key can be turned off any time. Keys never
          see photos, and only see wages if you allow it.
        </p>
      </div>
      <KeyManager
        origin={origin}
        keys={(keys ?? []).map((k) => ({ ...k, last_used: lastUsed.get(k.id) ?? null })) as KeyRow[]}
        tz={location.timezone}
      />
      <div className="card">
        <h2 className="h2 mb-2">Recent API requests</h2>
        {(reqs ?? []).length === 0 ? (
          <p className="text-sm text-zinc-500">No requests yet.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {(reqs ?? []).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-mono text-xs">
                    {r.method} {r.path}
                  </span>
                  <span className="block text-xs text-zinc-500">
                    {label.get(r.key_id)} · {dateTime(r.at, location.timezone)}
                  </span>
                </span>
                <span
                  className={`chip shrink-0 ${r.status < 300 ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}
                >
                  {r.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
