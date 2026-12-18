import type { Metadata } from "next";
import type { ReactNode } from "react";

// The staff area is private: kept out of search results and never cached.
export const metadata: Metadata = {
  title: { default: "Staff | WAFI & CO.", template: "%s | WAFI & CO. Staff" },
  robots: { index: false, follow: false },
};

export default function StaffRootLayout({ children }: { children: ReactNode }) {
  return <div className="relative min-h-screen bg-[#f4f2ed]">{children}</div>;
}
