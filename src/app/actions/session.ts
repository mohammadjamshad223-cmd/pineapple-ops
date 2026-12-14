"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LOCATION_COOKIE } from "@/lib/session";
import type { ActionResult } from "@/lib/rpc";

export async function signIn(fd: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(fd.get("email") ?? "").trim(),
    password: String(fd.get("password") ?? ""),
  });
  if (error) {
    if (error.code === "invalid_credentials") return { ok: false, error: "Wrong email or password" };
    if (error.code === "email_not_confirmed")
      return { ok: false, error: "This login is not confirmed yet. In Supabase: Authentication → Users → confirm the user." };
    console.error("sign-in failed", error.status, error.code, error.message);
    return { ok: false, error: `Sign-in problem: ${error.message}${error.code ? ` (${error.code})` : ""}` };
  }
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function switchLocation(locationId: string): Promise<ActionResult> {
  const jar = await cookies();
  jar.set(LOCATION_COOKIE, locationId, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  redirect("/");
}
