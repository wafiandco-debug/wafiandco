"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Avatar from "@/components/staff/Avatar";
import StaffLogoutButton from "@/components/staff/StaffLogoutButton";
import ThemeToggle from "@/components/staff/ThemeToggle";

const links = [
  { label: "Dashboard", href: "/staff" },
  { label: "Tasks", href: "/staff/tasks" },
  { label: "DSC", href: "/staff/dsc" },
  { label: "GST Tools", href: "/staff/gst-tools" },
  { label: "Profile", href: "/staff/profile" },
];

// Same look as the public site's header: brand bar, logo, underlined links.
export default function StaffHeader({
  userId,
  name,
  showClients,
  showTeam,
}: {
  userId: string;
  name: string;
  showClients?: boolean;
  showTeam?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const items = links.flatMap((link) => {
    if (link.label === "Tasks" && showClients) return [link, { label: "Clients", href: "/staff/clients" }];
    if (link.label === "Profile" && showTeam) return [{ label: "Team", href: "/staff/team" }, link];
    return [link];
  });

  return (
    <header className="sticky top-0 z-50 border-b border-navy/10 bg-white/95 backdrop-blur">
      <div className="h-[3px] bg-gradient-brand" />
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-3 sm:py-2 lg:gap-6">
        <Link href="/staff" className="flex shrink-0 items-center transition-transform duration-300 hover:scale-[1.03]" onClick={() => setOpen(false)}>
          <Image
            src="/wafi-logo.png"
            alt="WAFI & CO. Chartered Accountants"
            width={532}
            height={130}
            priority
            className="h-[52px] w-auto min-[360px]:h-[60px] sm:h-[80px]"
          />
        </Link>

        <nav className="hidden items-center gap-5 whitespace-nowrap lg:flex xl:gap-6">
          {/* Two rows, in aligned columns, to leave room beside the logo. */}
          <div className="grid gap-x-7 gap-y-1.5 xl:gap-x-9" style={{ gridTemplateColumns: `repeat(${Math.ceil(items.length / 2)}, auto)` }}>
            {items.map((link) => {
              const active = link.href === "/staff" ? pathname === "/staff" : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`group relative justify-self-start py-1 text-sm font-medium tracking-wide transition-colors hover:text-saffron ${active ? "text-saffron" : "text-navy"}`}
                >
                  {link.label}
                  <span
                    className={`absolute -bottom-0.5 left-0 h-0.5 w-full origin-left bg-gradient-brand transition-transform duration-300 ${
                      active ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
                    }`}
                  />
                </Link>
              );
            })}
          </div>
          <span className="h-10 w-px bg-navy/15" aria-hidden="true" />
          <span className="hidden items-center gap-2 xl:flex">
            <Avatar id={userId} name={name} className="h-8 w-8 text-[11px]" />
            <span className="max-w-[7rem] truncate text-sm text-navy/60">{name}</span>
          </span>
          <ThemeToggle />
          <StaffLogoutButton />
        </nav>

        <div className="ml-auto lg:hidden">
          <ThemeToggle />
        </div>

        <button
          type="button"
          className="relative h-6 w-6 shrink-0 text-navy lg:hidden"
          aria-label="Toggle menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className={`absolute left-0 h-0.5 w-6 rounded-full bg-current transition-all duration-300 ${open ? "top-1/2 -translate-y-1/2 rotate-45" : "top-1"}`} />
          <span className={`absolute left-0 top-1/2 h-0.5 w-6 -translate-y-1/2 rounded-full bg-current transition-opacity duration-200 ${open ? "opacity-0" : "opacity-100"}`} />
          <span className={`absolute left-0 h-0.5 w-6 rounded-full bg-current transition-all duration-300 ${open ? "top-1/2 -translate-y-1/2 -rotate-45" : "bottom-1"}`} />
        </button>
      </div>

      <div className={`overflow-hidden border-navy/10 bg-white transition-[max-height,border-color] duration-300 ease-out lg:hidden ${open ? "max-h-[500px] border-t" : "max-h-0 border-t-0"}`}>
        <nav className="flex flex-col gap-4 px-6 py-4" aria-hidden={!open}>
          {items.map((link) => (
            <Link key={link.href} href={link.href} tabIndex={open ? 0 : -1} className="text-base font-medium text-navy transition-colors hover:text-saffron" onClick={() => setOpen(false)}>
              {link.label}
            </Link>
          ))}
          <div className="flex items-center justify-between border-t border-navy/10 pt-4">
            <span className="flex min-w-0 items-center gap-2">
              <Avatar id={userId} name={name} className="h-8 w-8 text-[11px]" />
              <span className="min-w-0 truncate text-sm text-navy/60">{name}</span>
            </span>
            <StaffLogoutButton />
          </div>
        </nav>
      </div>
    </header>
  );
}
