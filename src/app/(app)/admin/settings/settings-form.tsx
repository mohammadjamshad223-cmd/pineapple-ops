"use client";
import { useState } from "react";
import { ActionForm } from "@/components/actions";
import { saveFlagSettings, saveLaborSettings, saveLocationSettings } from "@/app/actions/admin";

type Loc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function SettingsForm({ loc }: { loc: Loc }) {
  const [saved, setSaved] = useState(false);
  const t = (v: string) => String(v ?? "").slice(0, 5);
  return (
    <ActionForm action={saveLocationSettings} onSuccess={() => setSaved(true)} className="card space-y-4">
      <div>
        <h2 className="h2">Hours: Daylight Saving Time (March to November)</h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div>
            <label className="label">Open</label>
            <input type="time" name="hours_dst_open" defaultValue={t(loc.hours_dst_open)} className="input" />
          </div>
          <div>
            <label className="label">Close</label>
            <input type="time" name="hours_dst_close" defaultValue={t(loc.hours_dst_close)} className="input" />
          </div>
        </div>
      </div>
      <div>
        <h2 className="h2">Hours: Standard Time (November to March)</h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div>
            <label className="label">Open</label>
            <input type="time" name="hours_std_open" defaultValue={t(loc.hours_std_open)} className="input" />
          </div>
          <div>
            <label className="label">Close</label>
            <input type="time" name="hours_std_close" defaultValue={t(loc.hours_std_close)} className="input" />
          </div>
        </div>
        <p className="mt-1 text-xs text-zinc-500">The app switches automatically with the clock change. Checklist due times follow these hours.</p>
      </div>
      <div>
        <label className="label">Google review link</label>
        <input name="google_review_url" type="url" defaultValue={loc.google_review_url ?? ""} placeholder="https://g.page/r/..." className="input" />
        <p className="mt-1 text-xs text-zinc-500">
          Google Business Profile → &quot;Ask for reviews&quot; → copy link. Shown to customers as a QR code at the end of every car.
        </p>
      </div>
      <button className="btn btn-dark w-full" onClick={() => setSaved(false)}>
        Save settings
      </button>
      {saved && <p className="text-center text-sm font-semibold text-emerald-700">Saved ✓ (new hours apply from tomorrow)</p>}
    </ActionForm>
  );
}

export function LaborSettingsForm({ loc }: { loc: Loc }) {
  const [saved, setSaved] = useState(false);
  return (
    <ActionForm action={saveLaborSettings} onSuccess={() => setSaved(true)} className="card space-y-3">
      <h2 className="h2">Labor alert</h2>
      <p className="text-sm text-zinc-500">
        The MOD gets a pop-up when projected labor for the day goes over this % of sales. The MOD sees percentages only,
        never wages.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Max labor % of sales</label>
          <input name="labor_target_pct" type="number" step="0.5" min="1" max="100" defaultValue={loc.labor_target_pct} className="input" />
        </div>
        <div>
          <label className="label">Quiet minutes after opening</label>
          <input name="labor_alert_grace_min" type="number" min="0" defaultValue={loc.labor_alert_grace_min} className="input" />
        </div>
      </div>
      <button className="btn btn-dark w-full" onClick={() => setSaved(false)}>
        Save labor alert
      </button>
      {saved && <p className="text-center text-sm font-semibold text-emerald-700">Saved ✓</p>}
    </ActionForm>
  );
}

const FLAG_FIELDS: [string, string, string][] = [
  ["flag_rapid_count", "Rushed list: this many check-offs…", "items"],
  ["flag_rapid_window_sec", "…within this many seconds", "seconds"],
  ["flag_photo_gap_sec", "Car photos closer together than", "seconds"],
  ["flag_photo_span_sec", "Whole photo set faster than", "seconds"],
  ["flag_reuse_bits", "Reused photo sensitivity (0 = exact copies only)", "0–16"],
  ["flag_labor_ack_min", "Labor alert ignored for", "minutes"],
];

export function FlagSettingsForm({ loc }: { loc: Loc }) {
  const [saved, setSaved] = useState(false);
  return (
    <ActionForm action={saveFlagSettings} onSuccess={() => setSaved(true)} className="card space-y-3">
      <h2 className="h2">Flag sensitivity</h2>
      <p className="text-sm text-zinc-500">
        When the system flags something for you to check. Getting too many flags for normal work? Raise the numbers.
        &quot;Too fast&quot; for each package is the minimum minutes in Menu &amp; prices.
      </p>
      <div className="grid grid-cols-2 gap-3">
        {FLAG_FIELDS.map(([name, label, unit]) => (
          <div key={name}>
            <label className="label" htmlFor={name}>{label}</label>
            <div className="relative">
              <input id={name} name={name} type="number" min="0" defaultValue={loc[name]} className="input pr-16" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">{unit}</span>
            </div>
          </div>
        ))}
      </div>
      <button className="btn btn-dark w-full" onClick={() => setSaved(false)}>
        Save flag settings
      </button>
      {saved && <p className="text-center text-sm font-semibold text-emerald-700">Saved ✓</p>}
    </ActionForm>
  );
}
