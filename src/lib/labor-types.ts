export type LaborRange = {
  from: string;
  to: string;
  includes_wages: boolean;
  target_pct: number;
  totals: {
    sales: number;
    cars: number;
    labor_hours: number;
    labor_pct: number | null;
    labor_cost?: number;
    cars_per_labor_hour: number | null;
    sales_per_labor_hour: number | null;
  };
  days: {
    date: string;
    closed: boolean;
    sales: number;
    cars: number;
    people: number;
    labor_hours: number;
    labor_pct: number | null;
    labor_cost?: number;
  }[];
  employees: {
    employee_id: string;
    name: string;
    hours: number;
    days_worked: number;
    shifts: number;
    edited_shifts: number;
    still_clocked_in: boolean;
    hourly_rate?: number | null;
    pay?: number;
  }[];
};

const add = (d: string, n: number) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n, 12)).toISOString().slice(0, 10);
};
export const addDays = add;

/** Monday of the week that holds `d` */
export function weekStart(d: string) {
  const [y, m, day] = d.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, day, 12)).getUTCDay(); // 0 = Sunday
  return add(d, -((dow + 6) % 7));
}

export function laborRangeFromParams(sp: { from?: string; to?: string; range?: string }, today: string) {
  const ok = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (ok(sp.from) && ok(sp.to) && sp.from! <= sp.to!) return { from: sp.from!, to: sp.to!, preset: "custom" };
  const ws = weekStart(today);
  switch (sp.range) {
    case "last-week":
      return { from: add(ws, -7), to: add(ws, -1), preset: "last-week" };
    case "2-weeks":
      return { from: add(ws, -7), to: today, preset: "2-weeks" };
    case "month":
      return { from: today.slice(0, 8) + "01", to: today, preset: "month" };
    default:
      return { from: ws, to: today, preset: "this-week" };
  }
}
