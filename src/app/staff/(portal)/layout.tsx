import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import Notifications from "@/components/staff/notifications/Notifications";
import StaffHeader from "@/components/staff/StaffHeader";
import { getStaffContext } from "@/lib/staffAuth";
import { canManage, isSuper } from "@/lib/tasks/rules";

// Every signed-in staff page sits inside this layout, which re-checks the
// session and the account's status on each request (the proxy checks too).
export default async function StaffPortalLayout({ children }: { children: ReactNode }) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff/login");

  return (
    <div className="min-h-screen">
      <StaffHeader name={ctx.profile.full_name} showClients={canManage(ctx.role)} showTeam={isSuper(ctx.role)} />
      <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
      <Notifications userId={ctx.userId} />
    </div>
  );
}
