"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, label, icon, exact }: { href: string; label: string; icon: string; exact?: boolean }) {
  const path = usePathname();
  const active = exact ? path === href : path.startsWith(href);
  return (
    <Link
      href={href}
      className={`flex flex-col items-center gap-0.5 py-2 text-xs font-bold ${active ? "text-brand-dark" : "text-zinc-500"}`}
    >
      <span className="text-xl leading-none">{icon}</span>
      {label}
    </Link>
  );
}
