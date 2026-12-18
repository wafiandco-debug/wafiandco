import type { ReactNode } from "react";
import Link from "next/link";
import LogoutButton from "@/components/admin/LogoutButton";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-mist/20">
      <header className="border-b border-navy/10 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/admin/insights" className="font-serif text-lg text-navy">
            WAFI & CO. Admin
          </Link>
          <div className="flex items-center gap-6">
            <Link href="/admin/staff" className="text-sm font-medium text-navy/60 transition-colors hover:text-saffron">
              Staff
            </Link>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
    </div>
  );
}
