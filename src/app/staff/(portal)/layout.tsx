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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-4">
          <Link href="/staff" className="whitespace-nowrap font-serif text-lg text-navy">
            WAFI &amp; CO. Staff
          </Link>
          <div className="order-2 flex items-center gap-4 md:order-3">
            <span className="hidden text-sm text-navy/60 sm:inline">{ctx.profile.full_name}</span>
            <StaffLogoutButton />
          </div>
          <nav className="order-3 flex w-full items-center gap-5 whitespace-nowrap text-sm font-medium text-navy/70 md:order-2 md:w-auto md:flex-1">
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
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
    </div>
  );
}
