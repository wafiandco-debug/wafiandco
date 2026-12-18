"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import Header from "@/components/Header";
import ScrollToTop from "@/components/ScrollToTop";
import WhatsAppButton from "@/components/WhatsAppButton";
import ImageProtection from "@/components/ImageProtection";

// The public site's header, footer and floating buttons. The private staff
// area has its own layout, so none of this is drawn there.
export default function SiteShell({
  footer,
  children,
}: {
  footer: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();

  if (pathname.startsWith("/staff")) {
    return <main className="flex-1">{children}</main>;
  }

  return (
    <>
      <Header />
      <main className="flex-1">{children}</main>
      {footer}
      <ScrollToTop />
      <WhatsAppButton />
      <ImageProtection />
    </>
  );
}
