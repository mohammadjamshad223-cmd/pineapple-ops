"use client";
import { useTransition } from "react";
import { switchLocation } from "@/app/actions/session";

export function LocationSwitcher({
  current,
  locations,
}: {
  current: string;
  locations: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  if (locations.length < 2) return <span className="font-semibold">{locations[0]?.name}</span>;
  return (
    <select
      className="max-w-44 rounded-lg bg-zinc-800 px-2 py-1 font-semibold text-white"
      value={current}
      disabled={pending}
      onChange={(e) => start(() => switchLocation(e.target.value).then(() => undefined))}
    >
      {locations.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </select>
  );
}
