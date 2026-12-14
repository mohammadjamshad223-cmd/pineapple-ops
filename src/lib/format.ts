export const TZ = "America/Chicago";

export function money(n: number | string | null | undefined) {
  const v = Number(n ?? 0);
  return v.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function time(ts: string | null | undefined, tz = TZ) {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
}

export function timeSec(ts: string | null | undefined, tz = TZ) {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function dateTime(ts: string | null | undefined, tz = TZ) {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("en-US", {
    timeZone: tz,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function dayLabel(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day, 12)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Today's date (YYYY-MM-DD) in the location's time zone. */
export function todayIn(tz = TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

export function minutesBetween(a: string, b: string | null | undefined) {
  const end = b ? new Date(b).getTime() : Date.now();
  return Math.max(0, Math.round((end - new Date(a).getTime()) / 60000));
}

export function duration(mins: number) {
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export function hours(ms: number) {
  return (ms / 3600000).toFixed(2);
}

/** "2026-12-13T14:05" in the given zone, for <input type="datetime-local"> */
export function toLocalInput(ts: string | null | undefined, tz = TZ) {
  if (!ts) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ts));
  const g = (t: string) => parts.find((p) => p.type === t)?.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

/** Interpret "2026-12-13T14:05" as wall-clock time in tz; return ISO string. */
export function fromLocalInput(v: string, tz = TZ) {
  if (!v) return null;
  const [d, t] = v.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  // offset of tz at that instant
  const asTz = new Date(new Date(guess).toLocaleString("en-US", { timeZone: tz }));
  const asUtc = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "UTC" }));
  const offset = asUtc.getTime() - asTz.getTime();
  return new Date(guess + offset).toISOString();
}

export const VEHICLE_CLASSES = [
  { value: "sedan", label: "Sedan / Compact" },
  { value: "mid_suv", label: "Mid-Size SUV" },
  { value: "minivan", label: "Minivan" },
  { value: "truck_large_suv", label: "Truck / Large SUV" },
] as const;

export function vehicleClassLabel(v: string) {
  return VEHICLE_CLASSES.find((c) => c.value === v)?.label ?? v;
}

export const STATUS_LABEL: Record<string, string> = {
  before_photos: "Before photos",
  package: "Package",
  service: "Working",
  after_photos: "After photos",
  closing: "Closing",
  closed: "Closed",
  void: "Void",
};
