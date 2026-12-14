import Link from "next/link";
import { getContext } from "@/lib/session";
import { money } from "@/lib/format";
import { EmployeeForm } from "./employee-form";

export const dynamic = "force-dynamic";

export default async function EmployeesPage() {
  const { supabase, location } = await getContext();
  const [{ data: emps }, { data: rates }] = await Promise.all([
    supabase.from("employees").select("*").eq("location_id", location.id).order("active", { ascending: false }).order("full_name"),
    supabase.from("employee_pay_rates").select("employee_id, hourly_rate, effective_from").eq("location_id", location.id).order("effective_from", { ascending: false }),
  ]);
  const rateOf = (id: string) => rates?.find((r) => r.employee_id === id)?.hourly_rate;
  return (
    <>
      <h1 className="h1">Employees & wages</h1>
      <EmployeeForm />
      <div className="card divide-y divide-zinc-100 p-0">
        {(emps ?? []).map((e) => (
          <Link key={e.id} href={`/admin/employees/${e.id}`} className="flex items-center justify-between p-4">
            <span>
              <span className={`font-bold ${e.active ? "" : "text-zinc-400"}`}>{e.full_name}</span>
              {!e.active && <span className="chip ml-2 bg-zinc-200">inactive</span>}
              <span className="block text-sm text-zinc-500">{e.phone}</span>
            </span>
            <span className="font-bold">{rateOf(e.id) ? `${money(rateOf(e.id))}/hr` : "no rate"}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
