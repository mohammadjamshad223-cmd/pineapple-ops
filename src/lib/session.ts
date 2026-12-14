import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "owner" | "mod";
export type LocationRef = { id: string; code: string; name: string; timezone: string; active: boolean };
type Me = {
  user_id: string;
  full_name: string;
  email: string;
  active: boolean;
  roles: { role: Role; location_id: string | null }[];
  locations: LocationRef[];
};

export const LOCATION_COOKIE = "pineapple_location";

/**
 * Who is signed in, which location they're working in, and their role there.
 * Cached per request.
 */
export const getContext = cache(async () => {
  const supabase = await createClient();
  const { data: me, error } = await supabase.rpc("me");
  if (error || !me) redirect("/login");
  const m = me as Me;
  if (!m.active || m.roles.length === 0) redirect("/login?error=no-access");

  const visible = m.locations.filter((l) => l.active);
  const jar = await cookies();
  const wanted = jar.get(LOCATION_COOKIE)?.value;
  const location =
    visible.find((l) => l.id === wanted) ?? visible.find((l) => l.code === "shepherd") ?? visible[0];
  if (!location) redirect("/login?error=no-location");

  const isOwner = m.roles.some((r) => r.role === "owner" && (r.location_id === null || r.location_id === location.id));
  const role: Role = isOwner ? "owner" : "mod";
  return { supabase, me: m, location, locations: visible, role, isOwner };
});

export async function requireOwner() {
  const ctx = await getContext();
  if (!ctx.isOwner) redirect("/");
  return ctx;
}
