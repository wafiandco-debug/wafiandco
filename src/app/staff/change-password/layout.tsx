import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Change Password" };

export default function ChangePasswordLayout({ children }: { children: ReactNode }) {
  return children;
}
