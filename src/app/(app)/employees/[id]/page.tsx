import { notFound } from "next/navigation";
import { getContext } from "@/lib/session";
import { dayLabel, money, time, hours } from "@/lib/format";
import { EmployeeForm } from "../employee-form";
import { TimeEntryRow, AddShift } from "./time-entry";

export const dynamic = "force-dynamic";

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, location, isOwner } = await getContext();
  const tz = location.timezone;
  const { data: emp } = await supabase.from("employees").select("*").eq("id", id).maybeSingle();
  if (!emp) notFound();
  const since = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
  const [{ data: rates }, { data: entries }] = await Promise.all([
    supabase.from("employee_pay_rates").select("*").eq("employee_id", id).order("effective_from", { ascending: false }),
    supabase.from("time_entries").select("*").eq("employee_id", id).gte("business_date", since).order("clock_in_at", { ascending: false }),
  ]);
  const rateOn = (d: string) => (rates ?? []).find((r) => r.effective_from <= d)?.hourly_rate ?? 0;
  const live = (entries ?? []).filter((e) => !e.voided_at);
  const ms = live.reduce((s, e) => s + ((e.clock_out_at ? new Date(e.clock_out_at).getTime() : Date.now()) - new Date(e.clock_in_at).getTime()), 0);
  const pay = live.reduce(
    (s, e) => s + (((e.clock_out_at ? new Date(e.clock_out_at).getTime() : Date.now()) - new Date(e.clock_in_at).getTime()) / 3600000) * Number(rateOn(e.business_date)),
    0,
  );

  return (
    <>
      <h1 className="h1">{emp.full_name}</h1>
      <EmployeeForm emp={emp} rate={rates?.[0]?.hourly_rate ? Number(rates[0].hourly_rate) : null} />
      {rates && rates.length > 1 && (
        <div className="card text-sm">
          <h2 className="h2 mb-1">Pay history</h2>
          {rates.map((r) => (
            <p key={r.id}>
              {money(r.hourly_rate)}/hr from {dayLabel(r.effective_from)}
            </p>
          ))}
        </div>
      )}
      <div className="card">
        <div className="mb-2 flex items-end justify-between">
          <h2 className="h2">Last 3 weeks</h2>
          <p className="text-right text-sm">
            <span className="font-bold">{hours(ms)} h</span> · {money(pay)}
          </p>
        </div>
        {isOwner ? (
          <AddShift employeeId={id} />
        ) : (
          <p className="text-xs text-zinc-500">Only the owner can fix clock times.</p>
        )}
        <div className="mt-2 divide-y divide-zinc-100">
          {(entries ?? []).map((e) => (
            <TimeEntryRow key={e.id} entry={e} tz={tz} canEdit={isOwner} label={`${dayLabel(e.business_date)} · ${time(e.clock_in_at, tz)} – ${e.clock_out_at ? time(e.clock_out_at, tz) : "still in"}`} />
          ))}
        </div>
      </div>
    </>
  );
}
