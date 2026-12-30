import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ClientsManager from "@/components/staff/tasks/ClientsManager";
import { getStaffContext } from "@/lib/staffAuth";
import { canManage, isSuper } from "@/lib/tasks/rules";

export const metadata: Metadata = { title: "Clients | Staff" };

export default async function ClientsPage() {
  const ctx = await getStaffContext();
  if (!ctx || !canManage(ctx.role)) redirect("/staff");
  return <ClientsManager canDelete={isSuper(ctx.role)} />;
}
