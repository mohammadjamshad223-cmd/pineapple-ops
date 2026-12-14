"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  HomeIcon as HomeO,
  TruckIcon as CarO,
  ClockIcon as ClockO,
  ClipboardDocumentCheckIcon as ListO,
  KeyIcon as KeyO,
  StarIcon as StarO,
} from "@heroicons/react/24/outline";
import {
  HomeIcon as HomeS,
  TruckIcon as CarS,
  ClockIcon as ClockS,
  ClipboardDocumentCheckIcon as ListS,
  KeyIcon as KeyS,
  StarIcon as StarS,
} from "@heroicons/react/24/solid";

const ICONS = {
  home: [HomeO, HomeS],
  cars: [CarO, CarS],
  clock: [ClockO, ClockS],
  lists: [ListO, ListS],
  owner: [KeyO, KeyS],
  members: [StarO, StarS],
} as const;
export type NavIconName = keyof typeof ICONS;

export function NavLink({
  href,
  label,
  icon,
  exact,
  badge,
}: {
  href: string;
  label: string;
  icon: NavIconName;
  exact?: boolean;
  badge?: number;
}) {
  const path = usePathname();
  const active = exact ? path === href : path.startsWith(href);
  const [Outline, Solid] = ICONS[icon];
  const Ico = active ? Solid : Outline;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`press relative flex flex-col items-center gap-1 py-2 text-[11px] font-semibold tracking-wide transition-colors ${
        active ? "text-black" : "text-zinc-500"
      }`}
    >
      <span
        className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-all duration-300 ease-out ${
          active ? "bg-brand/25 scale-100" : "scale-90 bg-transparent"
        }`}
      >
        <Ico className={`size-6 transition-transform duration-300 ${active ? "text-black" : ""}`} />
        {!!badge && (
          <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-5 text-white ring-2 ring-white">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </span>
      {label}
    </Link>
  );
}
