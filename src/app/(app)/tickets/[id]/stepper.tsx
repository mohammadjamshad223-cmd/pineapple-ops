import { CheckIcon } from "@heroicons/react/24/solid";

const STEPS = [
  ["before_photos", "Before"],
  ["package", "Package"],
  ["service", "Work"],
  ["after_photos", "After"],
  ["closing", "Finish"],
] as const;

/** Five steps of a car. The orange track fills as the car moves along. */
export function Stepper({ status }: { status: string }) {
  const idx = status === "closed" ? STEPS.length : STEPS.findIndex(([s]) => s === status);
  const fill = Math.max(0, Math.min(1, idx / (STEPS.length - 1)));
  return (
    <div className="relative">
      <div className="absolute inset-x-[10%] top-4 h-1 rounded-full bg-zinc-200" aria-hidden>
        <div
          className="h-full rounded-full bg-brand transition-[width] duration-700 ease-out"
          style={{ width: `${fill * 100}%` }}
        />
      </div>
      <ol className="relative grid grid-cols-5 gap-1">
        {STEPS.map(([s, label], i) => (
          <li key={s} className="text-center">
            <div
              className={`mx-auto mb-1 flex size-8 items-center justify-center rounded-full text-sm font-black transition-all duration-500 ${
                i < idx
                  ? "bg-emerald-500 text-white"
                  : i === idx
                    ? "scale-110 bg-black text-brand shadow-[0_0_0_4px_#f2a305,0_6px_16px_-4px_rgba(242,163,5,0.8)]"
                    : "bg-white text-zinc-400 ring-2 ring-zinc-200"
              }`}
            >
              {i < idx ? <CheckIcon className="size-4" /> : i + 1}
            </div>
            <span className={`text-xs font-bold ${i === idx ? "text-black" : "text-zinc-500"}`}>{label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
