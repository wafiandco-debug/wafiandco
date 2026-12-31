import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ClientOverview from "@/components/staff/tasks/ClientOverview";
import { getStaffContext } from "@/lib/staffAuth";
import { canManage } from "@/lib/tasks/rules";

export const metadata: Metadata = { title: "Client | Staff" };

export default async function ClientViewPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const ctx = await getStaffContext();
  if (!ctx || !canManage(ctx.role)) redirect("/staff");
  const { code } = await searchParams;
  if (typeof code !== "string" || !code) redirect("/staff/clients");
  return <ClientOverview code={code} />;
}
