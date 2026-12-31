import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import StaffEffects from "@/components/staff/StaffEffects";

// The staff area is private: kept out of search results and never cached.
export const metadata: Metadata = {
  title: { default: "Staff | WAFI & CO.", template: "%s | WAFI & CO. Staff" },
  robots: { index: false, follow: false },
  // So that "Add to Home Screen" from here installs the portal, not the public site.
  manifest: "/staff.webmanifest",
  appleWebApp: { capable: true, title: "WAFI Staff", statusBarStyle: "default" },
};

export default async function StaffRootLayout({ children }: { children: ReactNode }) {
  const dark = (await cookies()).get("staff_theme")?.value === "dark";
  return (
    <div className="staff relative isolate min-h-screen bg-[#f4f2ed]" data-theme={dark ? "dark" : undefined}>
      <div className="staff-wallpaper" aria-hidden="true" />
      {children}
      <StaffEffects />
    </div>
  );
}
