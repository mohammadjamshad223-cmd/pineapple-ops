import { getContext } from "@/lib/session";
import { CatalogItemEditor, DiscountEditor } from "./editors";

export const dynamic = "force-dynamic";

export default async function MenuPage() {
  const { supabase, location } = await getContext();
  const [{ data: items }, { data: prices }, { data: discounts }] = await Promise.all([
    supabase.from("catalog_items").select("*").eq("location_id", location.id).order("kind").order("sort"),
    supabase.from("catalog_prices").select("catalog_item_id, vehicle_class, price").eq("location_id", location.id),
    supabase.from("discounts").select("*").eq("location_id", location.id).order("sort"),
  ]);
  const withPrices = (items ?? []).map((i) => ({
    ...i,
    prices: Object.fromEntries((prices ?? []).filter((p) => p.catalog_item_id === i.id).map((p) => [p.vehicle_class, Number(p.price)])),
  }));
  const section = (kind: string, title: string, note: string) => (
    <section className="space-y-2">
      <h2 className="h2">{title}</h2>
      <p className="text-sm text-zinc-500">{note}</p>
      {withPrices.filter((i) => i.kind === kind).map((i) => (
        <CatalogItemEditor key={i.id} item={i} />
      ))}
      <CatalogItemEditor kind={kind} />
    </section>
  );
  return (
    <>
      <h1 className="h1">Menu & prices</h1>
      <p className="text-sm text-zinc-500">Price changes apply to new cars. Closed tickets keep the price they were sold at.</p>
      {section("package", "Packages", "Min. minutes = fastest believable time for this package (used for flags in Phase 2).")}
      {section("addon", "Add-ons", "")}
      {section("membership", "Membership", "Monthly price by vehicle size, sold on a car ticket.")}
      <section className="space-y-2">
        <h2 className="h2">Discounts</h2>
        <p className="text-sm text-zinc-500">The MOD can also enter a custom amount. A reason is always required.</p>
        {(discounts ?? []).map((d) => (
          <DiscountEditor key={d.id} d={d} />
        ))}
        <DiscountEditor />
      </section>
    </>
  );
}
