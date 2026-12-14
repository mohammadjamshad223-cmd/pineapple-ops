import { requireOwner } from "@/lib/session";
import { FlagsView } from "./flags-view";
import type { Flag } from "../report/report-view";

export const dynamic = "force-dynamic";

export default async function FlagsPage() {
  const { supabase, location } = await requireOwner();
  const { data } = await supabase
    .from("flags")
    .select("id, kind, severity, title, ticket_id, run_id, detected_at, business_date, reviewed_at, reviewed_by_label, flag_comments(body, author_label, created_at)")
    .eq("location_id", location.id)
    .is("reviewed_at", null)
    .order("business_date", { ascending: false })
    .order("detected_at")
    .limit(200);
  type Row = Omit<Flag, "comments" | "reviewed_by"> & {
    business_date: string;
    reviewed_by_label: string | null;
    flag_comments: { body: string; author_label: string; created_at: string }[];
  };
  const flags = ((data ?? []) as Row[]).map((f) => ({
    ...f,
    reviewed_by: f.reviewed_by_label,
    comments: f.flag_comments.map((c) => ({ body: c.body, by: c.author_label, at: c.created_at })),
  }));
  return <FlagsView flags={flags} />;
}
