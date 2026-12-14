"use client";
import { useEffect, useState } from "react";
import { VEHICLE_CLASSES } from "@/lib/format";

export const MAKES = [
  "Toyota", "Honda", "Ford", "Chevrolet", "Nissan", "Tesla", "Jeep", "Hyundai",
  "Kia", "GMC", "Ram", "Dodge", "BMW", "Mercedes-Benz", "Lexus", "Other",
];

const MODELS: Record<string, string[]> = {
  Toyota: ["Camry", "Corolla", "RAV4", "Tacoma", "Tundra", "Highlander", "4Runner", "Sienna", "Prius"],
  Honda: ["Accord", "Civic", "CR-V", "Pilot", "Odyssey", "HR-V"],
  Ford: ["F-150", "F-250", "Explorer", "Escape", "Expedition", "Mustang", "Bronco", "Transit"],
  Chevrolet: ["Silverado", "Tahoe", "Suburban", "Equinox", "Malibu", "Traverse", "Camaro"],
  Nissan: ["Altima", "Sentra", "Rogue", "Pathfinder", "Frontier", "Titan", "Murano"],
  Tesla: ["Model 3", "Model Y", "Model S", "Model X", "Cybertruck"],
  Jeep: ["Grand Cherokee", "Wrangler", "Cherokee", "Compass", "Gladiator"],
  Hyundai: ["Elantra", "Sonata", "Tucson", "Santa Fe", "Palisade"],
  Kia: ["Forte", "K5", "Sorento", "Sportage", "Telluride", "Soul"],
  GMC: ["Sierra", "Yukon", "Acadia", "Terrain"],
  Ram: ["1500", "2500", "3500", "ProMaster"],
  Dodge: ["Charger", "Challenger", "Durango", "Grand Caravan"],
  BMW: ["3 Series", "5 Series", "X3", "X5", "X7"],
  "Mercedes-Benz": ["C-Class", "E-Class", "GLC", "GLE", "Sprinter"],
  Lexus: ["RX", "ES", "NX", "GX", "IS"],
};

export const COLORS: [string, string][] = [
  ["Black", "#111"], ["White", "#fff"], ["Silver", "#c0c0c0"], ["Gray", "#6b7280"], ["Red", "#dc2626"],
  ["Blue", "#2563eb"], ["Dark Blue", "#1e3a8a"], ["Green", "#15803d"], ["Brown", "#78350f"],
  ["Beige", "#d6c7a1"], ["Gold", "#d4a017"], ["Orange", "#f97316"],
];

const CLASS_ICON: Record<string, string> = { sedan: "🚗", mid_suv: "🚙", minivan: "🚐", truck_large_suv: "🛻" };

export type VehicleDefaults = {
  vehicle_class?: string;
  heavy?: boolean;
  make?: string;
  model?: string;
  color?: string;
  plate?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
};

/** Vehicle type, make, model, color with big tap targets and as little typing as possible. */
export function VehicleFields({
  defaults = {},
  onChange,
}: {
  defaults?: VehicleDefaults;
  onChange?: (missing: string | null) => void;
}) {
  const [vclass, setVclass] = useState(defaults.vehicle_class ?? "");
  const [make, setMake] = useState(
    defaults.make ? (MAKES.includes(defaults.make) ? defaults.make : "Other") : "",
  );
  const [otherMake, setOtherMake] = useState(defaults.make && !MAKES.includes(defaults.make) ? defaults.make : "");
  const [model, setModel] = useState(defaults.model ?? "");
  const [color, setColor] = useState(defaults.color ?? "");
  const [more, setMore] = useState(!!(defaults.customer_name || defaults.customer_phone));
  const finalMake = make === "Other" ? otherMake : make;
  const missing = !vclass ? "vehicle type" : !finalMake.trim() ? "make" : !model.trim() ? "model" : !color ? "color" : null;
  useEffect(() => onChange?.(missing), [missing, onChange]);

  return (
    <div className="space-y-5">
      <input type="hidden" name="vehicle_class" value={vclass} />
      <input type="hidden" name="make" value={finalMake} />
      <input type="hidden" name="color" value={color} />

      <section>
        <p className="label">1. Vehicle type</p>
        <div className="grid grid-cols-2 gap-2">
          {VEHICLE_CLASSES.map((c) => (
            <button
              type="button"
              key={c.value}
              onClick={() => setVclass(c.value)}
              className={`btn btn-lg flex-col gap-0 ${vclass === c.value ? "bg-black text-brand ring-4 ring-brand" : "btn-ghost"}`}
            >
              <span className="text-2xl">{CLASS_ICON[c.value]}</span>
              <span className="text-sm">{c.label}</span>
            </button>
          ))}
        </div>
        <label className="mt-2 flex min-h-12 items-center gap-3 rounded-xl bg-white px-3 ring-1 ring-zinc-200">
          <input type="checkbox" name="heavy" defaultChecked={defaults.heavy} className="h-6 w-6 accent-brand" />
          <span className="font-semibold">Wrecker / Dually / Sprinter (+$4.99)</span>
        </label>
      </section>

      <section>
        <p className="label">2. Make</p>
        <div className="grid grid-cols-4 gap-2">
          {MAKES.map((m) => (
            <button
              type="button"
              key={m}
              onClick={() => {
                setMake(m);
                setModel("");
              }}
              className={`min-h-12 rounded-xl px-1 text-sm font-bold ${make === m ? "bg-black text-brand ring-4 ring-brand" : "bg-white ring-1 ring-zinc-300"}`}
            >
              {m === "Mercedes-Benz" ? "Mercedes" : m}
            </button>
          ))}
        </div>
        {make === "Other" && (
          <input className="input mt-2" placeholder="Type the make" value={otherMake} onChange={(e) => setOtherMake(e.target.value)} />
        )}
      </section>

      {finalMake && (
        <section>
          <p className="label">3. Model</p>
          {MODELS[make] && (
            <div className="mb-2 flex flex-wrap gap-2">
              {MODELS[make].map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setModel(m)}
                  className={`min-h-11 rounded-xl px-3 text-sm font-bold ${model === m ? "bg-black text-brand ring-4 ring-brand" : "bg-white ring-1 ring-zinc-300"}`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}
          <input name="model" className="input" placeholder="Or type the model" value={model} onChange={(e) => setModel(e.target.value)} />
        </section>
      )}

      <section>
        <p className="label">4. Color</p>
        <div className="grid grid-cols-4 gap-2">
          {COLORS.map(([name, hex]) => (
            <button
              type="button"
              key={name}
              onClick={() => setColor(name)}
              className={`flex min-h-12 items-center gap-2 rounded-xl bg-white px-2 text-sm font-bold ${color === name ? "ring-4 ring-brand" : "ring-1 ring-zinc-300"}`}
            >
              <span className="h-5 w-5 shrink-0 rounded-full ring-1 ring-zinc-400" style={{ background: hex }} />
              {name}
            </button>
          ))}
        </div>
      </section>

      <section>
        <p className="label">License plate (optional)</p>
        <input name="plate" defaultValue={defaults.plate ?? ""} className="input uppercase" autoCapitalize="characters" />
      </section>

      {more ? (
        <section className="grid gap-3">
          <div>
            <p className="label">Customer name (optional)</p>
            <input name="customer_name" defaultValue={defaults.customer_name ?? ""} className="input" />
          </div>
          <div>
            <p className="label">Customer phone (optional)</p>
            <input name="customer_phone" type="tel" defaultValue={defaults.customer_phone ?? ""} className="input" />
          </div>
        </section>
      ) : (
        <button type="button" className="text-sm font-semibold text-zinc-500 underline" onClick={() => setMore(true)}>
          + Add customer name / phone
        </button>
      )}
    </div>
  );
}
