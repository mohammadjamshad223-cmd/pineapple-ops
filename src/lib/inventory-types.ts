export type InventoryItemDay = {
  id: string;
  name: string;
  category: string;
  unit: string;
  low_level: number | null;
  opening: number | null;
  closing: number | null;
  used: number | null;
  restocked_during_day: number | null;
  restocked_overnight: number | null;
  missing_overnight: number | null;
  previous_closing: number | null;
  avg_used_14d: number | null;
  avg_days: number;
  is_low: boolean;
};

export type InventoryDay = {
  date: string;
  opening_counted_at: string | null;
  opening_by: string | null;
  closing_counted_at: string | null;
  closing_by: string | null;
  items_total: number;
  opening_counted: number;
  closing_counted: number;
  low: string[];
  items: InventoryItemDay[];
};

/** "2.5" not "2.50"; "3" not "3.00" */
export function qty(n: number | string | null | undefined) {
  if (n === null || n === undefined || n === "") return "—";
  return String(Number(n));
}
