import { requireOwner } from "@/lib/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireOwner();
  return <>{children}</>;
}
