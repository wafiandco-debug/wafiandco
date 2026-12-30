import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ChecklistManager from "@/components/staff/tasks/ChecklistManager";
import { getStaffContext } from "@/lib/staffAuth";
import { canManage, isSuper } from "@/lib/tasks/rules";

export const metadata: Metadata = { title: "Checklists | Staff" };

export default async function ChecklistsPage() {
  const ctx = await getStaffContext();
  if (!ctx || !canManage(ctx.role)) redirect("/staff/tasks");
  return <ChecklistManager canEdit={isSuper(ctx.role)} />;
}
