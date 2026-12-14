import { time } from "@/lib/format";

export function ClockedInBar({
  people,
  tz,
}: {
  people: { id: string; name: string; since: string }[];
  tz: string;
}) {
  return (
    <div className="card">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="h2">Clocked in now</h2>
        <span className="chip bg-emerald-100 text-emerald-800">{people.length}</span>
      </div>
      {people.length === 0 ? (
        <p className="text-sm text-zinc-500">Nobody is clocked in.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {people.map((p) => (
            <span key={p.id} className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">
              {p.name} <span className="font-normal text-emerald-700">since {time(p.since, tz)}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
