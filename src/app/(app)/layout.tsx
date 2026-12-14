import Link from "next/link";
import { getContext } from "@/lib/session";
import { signOut } from "@/app/actions/session";
import { LocationSwitcher } from "@/components/location-switcher";
import { NavLink } from "@/components/nav-link";
import { LaborWatcher } from "@/components/labor-watcher";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, me, location, locations, isOwner } = await getContext();
  // Owner: count of flags waiting for review, shown on the Owner tab.
  const openFlags = isOwner
    ? (await supabase.from("flags").select("id", { count: "exact", head: true }).eq("location_id", location.id).is("reviewed_at", null)).count ?? 0
    : 0;
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <header className="sticky top-0 z-20 bg-black/90 px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)] text-white backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="press flex items-center gap-2">
            <img src="/brand/mark-orange.svg" alt="" className="h-8 w-auto" />
            <span className="leading-none">
              <span className="block text-lg font-black tracking-tight text-brand">PINEAPPLE</span>
              <span className="block text-[9px] font-bold tracking-[0.35em] text-brand">AUTOSPA</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <LocationSwitcher current={location.id} locations={locations} />
            <form action={signOut}>
              <button className="press rounded-full px-3 py-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white" title={me.email}>
                Sign out
              </button>
            </form>
          </div>
        </div>
        {location.code.includes("sample") && (
          <p className="mt-2 rounded-lg bg-amber-400/20 px-3 py-1 text-xs font-semibold text-amber-300">
            SAMPLE DATA: practice location with made-up history
          </p>
        )}
      </header>

      <main className="flex-1 p-4 pb-32">{children}</main>
      <LaborWatcher />

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-black/5 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
        <div className="mx-auto grid max-w-3xl grid-cols-5 px-1">
          <NavLink href="/" label="Home" icon="home" exact />
          <NavLink href="/tickets" label="Cars" icon="cars" />
          <NavLink href="/clock" label="Clock" icon="clock" />
          <NavLink href="/checklists" label="Lists" icon="lists" />
          {isOwner ? (
            <NavLink href="/admin" label="Owner" icon="owner" badge={openFlags} />
          ) : (
            <NavLink href="/members" label="Members" icon="members" />
          )}
        </div>
      </nav>
    </div>
  );
}
