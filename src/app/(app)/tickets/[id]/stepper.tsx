const STEPS = [
  ["before_photos", "Before"],
  ["package", "Package"],
  ["service", "Work"],
  ["after_photos", "After"],
  ["closing", "Finish"],
] as const;

export function Stepper({ status }: { status: string }) {
  const idx = STEPS.findIndex(([s]) => s === status);
  return (
    <ol className="grid grid-cols-5 gap-1">
      {STEPS.map(([s, label], i) => (
        <li key={s} className="text-center">
          <div
            className={`mx-auto mb-1 flex h-8 w-8 items-center justify-center rounded-full text-sm font-black ${
              i < idx ? "bg-emerald-500 text-white" : i === idx ? "bg-black text-brand ring-4 ring-brand" : "bg-zinc-200 text-zinc-500"
            }`}
          >
            {i < idx ? "✓" : i + 1}
          </div>
          <span className={`text-xs font-bold ${i === idx ? "text-black" : "text-zinc-500"}`}>{label}</span>
        </li>
      ))}
    </ol>
  );
}
