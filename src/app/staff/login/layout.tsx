import type { Metadata } from "next";
import type { ReactNode } from "react";

// The login page is a client component (it needs form state), and client
// components can't export their own metadata, so this layout supplies it.
export const metadata: Metadata = { title: "Staff Login" };

export default function StaffLoginLayout({ children }: { children: ReactNode }) {
  return children;
}
