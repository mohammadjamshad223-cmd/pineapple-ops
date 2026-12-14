"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { acknowledgeLaborAlert, checkLabor, type LaborStatus } from "@/app/actions/ops";

/**
 * Runs on every screen. Checks labor vs. sales every 2 minutes and pops up a
 * corner alert when the projected end-of-day labor % is over the target.
 * The alert stays until the MOD taps "Got it" (timestamped for the owner).
 */
export function LaborWatcher() {
  const path = usePathname();
  const [s, setS] = useState<LaborStatus | null>(null);
  const [acking, setAcking] = useState(false);

  const refresh = useCallback(async () => {
    const r = await checkLabor().catch(() => null);
    if (r) setS(r);
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 120000);
    const onFocus = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    refresh();
  }, [path, refresh]);

  useEffect(() => {
    if (s?.alert && navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }, [s?.alert?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!s?.alert) return null;
  const pct = s.projected_pct ?? s.alert.projected_pct;
  return (
    <div className="fixed right-3 top-[calc(env(safe-area-inset-top)+4.5rem)] z-40 w-[min(22rem,calc(100vw-1.5rem))] animate-[pop_.25s_ease-out] rounded-2xl bg-red-600 p-4 text-white shadow-2xl ring-4 ring-red-300">
      <p className="text-xs font-bold uppercase tracking-widest text-red-100">Labor alert</p>
      <p className="mt-1 text-xl font-black leading-tight">
        {s.sales > 0 ? `Labor heading to ${pct ?? "?"}% of sales` : "Staff clocked in, no sales yet"}
      </p>
      <p className="mt-1 text-sm text-red-50">
        Target is {s.target_pct}% or less. {s.clocked_in} people clocked in
        {s.current_pct != null ? `, ${s.current_pct}% right now` : ""}. Consider sending someone home or pushing upsells.
      </p>
      <button
        disabled={acking}
        onClick={async () => {
          setAcking(true);
          await acknowledgeLaborAlert(s.alert!.id);
          setAcking(false);
          refresh();
        }}
        className="mt-3 min-h-12 w-full rounded-xl bg-white text-lg font-black text-red-700 active:scale-[0.98]"
      >
        {acking ? "…" : "Got it"}
      </button>
    </div>
  );
}

/** Small labor card for the home screen. */
export function LaborCard({ initial }: { initial: LaborStatus | null }) {
  if (!initial || initial.is_closed) return null;
  const s = initial;
  const over = (p: number | null) => p != null && p > s.target_pct;
  const color = (p: number | null) => (p == null ? "text-zinc-400" : over(p) ? "text-red-600" : "text-emerald-600");
  return (
    <div className={`card ${s.over ? "ring-2 ring-red-400" : ""}`}>
      <div className="flex items-center justify-between">
        <h2 className="h2">Labor vs. sales</h2>
        <span className="text-xs font-semibold text-zinc-500">target ≤ {s.target_pct}%</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-zinc-50 p-2">
          <p className={`text-3xl font-black ${color(s.current_pct)}`}>{s.current_pct != null ? `${s.current_pct}%` : "—"}</p>
          <p className="text-xs text-zinc-500">so far today</p>
        </div>
        <div className="rounded-xl bg-zinc-50 p-2">
          <p className={`text-3xl font-black ${color(s.projected_pct)}`}>{s.projected_pct != null ? `${s.projected_pct}%` : "—"}</p>
          <p className="text-xs text-zinc-500">projected by close</p>
        </div>
      </div>
      {s.labor_cost !== undefined && (
        <p className="mt-2 text-center text-xs text-zinc-500">
          Owner view: labor ${Number(s.labor_cost).toFixed(2)} so far · projected ${Number(s.projected_labor ?? 0).toFixed(2)} on
          ${Number(s.projected_sales ?? 0).toFixed(2)} sales
        </p>
      )}
    </div>
  );
}
