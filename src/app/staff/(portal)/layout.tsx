import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import StaffLogoutButton from "@/components/staff/StaffLogoutButton";
import { getStaffContext } from "@/lib/staffAuth";

// Every signed-in staff page sits inside this layout, which re-checks the
// session and the account's status on each request (the proxy checks too).
export default async function StaffPortalLayout({ children }: { children: ReactNode }) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff/login");

  return (
    <div className="min-h-screen">
      <header className="border-b border-navy/10 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-6 py-4">
          <div className="flex items-center gap-8">
            <Link href="/staff" className="font-serif text-lg text-navy">
              WAFI & CO. Staff
            </Link>
            <nav className="flex items-center gap-5 text-sm font-medium text-navy/70">
              <Link href="/staff" className="transition-colors hover:text-saffron">
                Dashboard
              </Link>
              <Link href="/staff/gst-tools" className="transition-colors hover:text-saffron">
                GST Tools
              </Link>
              <Link href="/staff/profile" className="transition-colors hover:text-saffron">
                Profile
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-navy/60">{ctx.profile.full_name}</span>
            <StaffLogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
    </div>
  );
}
