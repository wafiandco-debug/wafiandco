import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import StaffEffects from "@/components/staff/StaffEffects";
import { ACCENTS, WALLS, chosen } from "@/lib/home/appearance";

// The staff area is private: kept out of search results and never cached.
export const metadata: Metadata = {
  title: { default: "Staff | WAFI & CO.", template: "%s | WAFI & CO. Staff" },
  robots: { index: false, follow: false },
  // So that "Add to Home Screen" from here installs the portal, not the public site.
  manifest: "/staff.webmanifest",
  appleWebApp: { capable: true, title: "WAFI Staff", statusBarStyle: "default" },
};

export default async function StaffRootLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const dark = jar.get("staff_theme")?.value === "dark";
  return (
    <div
      className="staff relative isolate min-h-screen bg-[#f4f2ed]"
      data-theme={dark ? "dark" : undefined}
      data-accent={chosen(ACCENTS, jar.get("staff_accent")?.value)}
      data-wall={chosen(WALLS, jar.get("staff_wall")?.value)}
    >
      <div className="staff-wallpaper" aria-hidden="true" />
      {children}
      <StaffEffects />
    </div>
  );
}
