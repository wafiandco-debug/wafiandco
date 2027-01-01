"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Avatar from "@/components/staff/Avatar";
import StaffLogoutButton from "@/components/staff/StaffLogoutButton";
import ThemeToggle from "@/components/staff/ThemeToggle";

const links = [
  { label: "Dashboard", href: "/staff" },
  { label: "Tasks", href: "/staff/tasks" },
  { label: "DSC", href: "/staff/dsc" },
  { label: "GST Tools", href: "/staff/gst-tools" },
];

// Profile and Sign out sit under the person's own name.
const ITEM = "block w-full px-4 py-2.5 text-left text-sm font-medium text-navy transition-colors hover:bg-saffron/10 hover:text-saffron";

const Chevron = ({ open }: { open: boolean }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);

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
  const [menu, setMenu] = useState(false);
  const pathname = usePathname();
  const onProfile = pathname.startsWith("/staff/profile");

  // The name's menu closes on a click elsewhere or the Escape key.
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest("[data-user-menu]")) setMenu(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);
  const items = links.flatMap((link) => {
    if (link.label === "Tasks" && showClients) return [link, { label: "Clients", href: "/staff/clients" }];
    if (link.label === "GST Tools" && showTeam) return [link, { label: "Team", href: "/staff/team" }];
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
          {items.map((link) => {
            const active = link.href === "/staff" ? pathname === "/staff" : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`group relative py-1 text-sm font-medium tracking-wide transition-colors hover:text-saffron ${active ? "text-saffron" : "text-navy"}`}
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
          <span className="h-5 w-px bg-navy/15" aria-hidden="true" />
          <div data-user-menu className="relative">
            <button
              type="button"
              aria-expanded={menu}
              aria-label={`${name}: profile and sign out`}
              onClick={() => setMenu((v) => !v)}
              className={`flex items-center gap-2 rounded-full py-1 pr-1 text-sm font-medium transition-colors hover:text-saffron ${onProfile || menu ? "text-saffron" : "text-navy/70"}`}
            >
              <Avatar id={userId} name={name} className="h-8 w-8 text-[11px]" />
              <span className="hidden max-w-[11rem] truncate xl:block">{name}</span>
              <Chevron open={menu} />
            </button>
            {menu && (
              <div className="staff-appear absolute right-0 top-full z-10 mt-2 w-44 overflow-hidden rounded-2xl border border-navy/10 bg-white py-1 shadow-xl">
                <Link href="/staff/profile" className={ITEM} onClick={() => setMenu(false)}>
                  Profile
                </Link>
                <StaffLogoutButton className={ITEM} />
              </div>
            )}
          </div>
          <ThemeToggle />
        </nav>

        <div className="ml-auto lg:hidden">
          <ThemeToggle />
        </div>

        <button
          type="button"
          className="relative h-6 w-6 shrink-0 text-navy lg:hidden"
          aria-label="Toggle menu"
          aria-expanded={open}
          onClick={() => {
            setMenu(false);
            setOpen((v) => !v);
          }}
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
          <div data-user-menu className="border-t border-navy/10 pt-3">
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              aria-expanded={menu}
              onClick={() => setMenu((v) => !v)}
              className="flex w-full items-center gap-2 py-1 text-left text-sm font-medium text-navy"
            >
              <Avatar id={userId} name={name} className="h-8 w-8 text-[11px]" />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <Chevron open={menu} />
            </button>
            {menu && (
              <div className="staff-appear mt-2 overflow-hidden rounded-xl border border-navy/10">
                <Link
                  href="/staff/profile"
                  tabIndex={open ? 0 : -1}
                  className={ITEM}
                  onClick={() => {
                    setMenu(false);
                    setOpen(false);
                  }}
                >
                  Profile
                </Link>
                <StaffLogoutButton className={ITEM} />
              </div>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
