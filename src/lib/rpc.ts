import "server-only";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

/** Call a database function as the signed-in user. Errors come back as friendly text. */
export async function callRpc<T = unknown>(
  fn: string,
  args: Record<string, unknown>,
  revalidate: string[] = ["/"],
): Promise<ActionResult<T>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: cleanError(error.message) };
  for (const p of revalidate) revalidatePath(p, "layout");
  return { ok: true, data: data as T };
}

export function cleanError(msg: string) {
  return msg.replace(/^.*?ERROR:\s*/i, "").replace(/\s*\(SQLSTATE.*\)$/, "");
}
