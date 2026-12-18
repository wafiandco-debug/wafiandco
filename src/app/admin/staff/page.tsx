import type { Metadata } from "next";
import StaffManager from "@/components/admin/StaffManager";

export const metadata: Metadata = { title: "Staff Accounts | WAFI & CO." };

export default function AdminStaffPage() {
  return <StaffManager />;
}
