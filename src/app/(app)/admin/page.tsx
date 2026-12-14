import Link from "next/link";

const LINKS = [
  ["/admin/employees", "👷", "Employees & wages", "Add staff, set pay, fix clock times"],
  ["/admin/menu", "💲", "Menu & prices", "Packages, add-ons, membership, discounts"],
  ["/admin/checklists", "✅", "Checklists", "Opening, mid-shift, closing and per-car lists"],
  ["/admin/photos", "📷", "Photo angles", "Which photos are required on every car"],
  ["/members", "⭐", "Members", "Membership list"],
  ["/admin/settings", "⚙️", "Location settings", "Hours and Google review link"],
  ["/admin/audit", "📜", "Audit log", "Every change: who, what, when, old and new value"],
];

export default function AdminHome() {
  return (
    <>
      <h1 className="h1">Owner</h1>
      <div className="grid gap-2">
        {LINKS.map(([href, icon, title, sub]) => (
          <Link key={href} href={href} className="card flex items-center gap-4">
            <span className="text-3xl">{icon}</span>
            <span>
              <span className="block text-lg font-bold">{title}</span>
              <span className="block text-sm text-zinc-500">{sub}</span>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
