import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Workload from "@/components/staff/tasks/Workload";
import { getStaffContext } from "@/lib/staffAuth";
import { canManage } from "@/lib/tasks/rules";

export const metadata: Metadata = { title: "Team workload | Staff" };

export default async function WorkloadPage() {
  const ctx = await getStaffContext();
  if (!ctx || !canManage(ctx.role)) redirect("/staff/tasks");
  return <Workload />;
}
