import type { Metadata } from "next";
import { redirect } from "next/navigation";
import DscRegister from "@/components/staff/dsc/DscRegister";
import { getStaffContext } from "@/lib/staffAuth";
import { canManage, isSuper } from "@/lib/tasks/rules";

export const metadata: Metadata = { title: "DSC Register | Staff" };

export default async function DscPage() {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  return <DscRegister canExportPins={canManage(ctx.role)} canDelete={isSuper(ctx.role)} />;
}
