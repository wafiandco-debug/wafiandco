import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { PhotoProvider } from "@/components/staff/Avatar";
import Notifications from "@/components/staff/notifications/Notifications";
import StaffHeader from "@/components/staff/StaffHeader";
import { getStaffContext } from "@/lib/staffAuth";
import { loadPhotos, NO_PHOTOS } from "@/lib/staffPhotos";
import { supabaseAdmin } from "@/lib/supabase";
import { canManage, isSuper } from "@/lib/tasks/rules";

// Every signed-in staff page sits inside this layout, which re-checks the
// session and the account's status on each request (the proxy checks too).
export default async function StaffPortalLayout({ children }: { children: ReactNode }) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff/login");

  // Without photos everyone simply shows their initials.
  const photos = supabaseAdmin ? await loadPhotos(supabaseAdmin).catch(() => NO_PHOTOS) : NO_PHOTOS;

  return (
    <PhotoProvider photos={photos}>
      <div className="min-h-screen">
        <StaffHeader userId={ctx.userId} name={ctx.profile.full_name} showClients={canManage(ctx.role)} showTeam={isSuper(ctx.role)} />
        <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
        <Notifications userId={ctx.userId} />
      </div>
    </PhotoProvider>
  );
}
