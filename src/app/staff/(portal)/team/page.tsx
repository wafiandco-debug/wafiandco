import type { Metadata } from "next";
import { redirect } from "next/navigation";
import StaffManager from "@/components/admin/StaffManager";
import { getStaffContext } from "@/lib/staffAuth";
import { isSuper } from "@/lib/tasks/rules";

export const metadata: Metadata = { title: "Team | Staff" };

export default async function TeamPage() {
  const ctx = await getStaffContext();
  if (!ctx || !isSuper(ctx.role)) redirect("/staff");
  return <StaffManager endpoint="/api/staff/team" accountActions={false} selfId={ctx.userId} />;
}
