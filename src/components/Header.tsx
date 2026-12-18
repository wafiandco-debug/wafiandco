"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { navLinks } from "@/lib/site";

export default function Header() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-navy/10">
      <div className="h-[3px] bg-gradient-brand" />
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3 sm:py-2">
        <Link href="/" className="flex items-center transition-transform duration-300 hover:scale-[1.03]" onClick={() => setOpen(false)}>
          <Image
            src="/wafi-logo.png"
            alt="WAFI & CO. Chartered Accountants"
            width={532}
            height={130}
            priority
            className="h-[60px] w-auto sm:h-[80px]"
          />
        </Link>

        <nav className="hidden lg:flex items-center gap-6 whitespace-nowrap xl:gap-8">
          {navLinks.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`group relative py-1 text-sm font-medium tracking-wide transition-colors hover:text-saffron ${
                  active ? "text-saffron" : "text-navy"
                }`}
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
          <div className="flex items-center gap-2 xl:gap-3">
            <Link
              href="/contact"
              className="rounded-full bg-gradient-navy bg-[length:150%_150%] bg-left px-5 py-2 text-sm font-medium text-white shadow-sm transition-[background-position,box-shadow] duration-300 hover:bg-right hover:shadow-md"
            >
              Get in touch
            </Link>
            <Link
              href="/staff/login"
              aria-label="Staff login"
              title="Staff login"
              className="inline-flex items-center gap-1.5 rounded-full border border-navy/20 p-2.5 text-sm font-medium text-navy transition-colors duration-300 hover:border-saffron hover:text-saffron xl:px-4 xl:py-2"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
              <span className="hidden xl:inline">Staff login</span>
            </Link>
          </div>
        </nav>

        <button
          type="button"
          className="relative h-6 w-6 shrink-0 text-navy lg:hidden"
          aria-label="Toggle menu"
          onClick={() => setOpen((v) => !v)}
        >
          <span
            className={`absolute left-0 h-0.5 w-6 rounded-full bg-current transition-all duration-300 ${
              open ? "top-1/2 -translate-y-1/2 rotate-45" : "top-1"
            }`}
          />
          <span
            className={`absolute left-0 top-1/2 h-0.5 w-6 -translate-y-1/2 rounded-full bg-current transition-opacity duration-200 ${
              open ? "opacity-0" : "opacity-100"
            }`}
          />
          <span
            className={`absolute left-0 h-0.5 w-6 rounded-full bg-current transition-all duration-300 ${
              open ? "top-1/2 -translate-y-1/2 -rotate-45" : "bottom-1"
            }`}
          />
        </button>
      </div>

      <div
        className={`lg:hidden overflow-hidden border-navy/10 bg-white transition-[max-height,border-color] duration-300 ease-out ${
          open ? "max-h-[560px] border-t" : "max-h-0 border-t-0"
        }`}
      >
        <nav className="flex flex-col gap-4 px-6 py-4">
          {navLinks.map((link, i) => (
            <Link
              key={link.href}
              href={link.href}
              className={`text-base font-medium text-navy transition-all duration-300 hover:text-saffron ${
                open ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"
              }`}
              style={{ transitionDelay: open ? `${i * 40}ms` : "0ms" }}
              onClick={() => setOpen(false)}
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/contact"
            className="rounded-full bg-gradient-navy px-5 py-2 text-center text-sm font-medium text-white transition-transform duration-300 hover:scale-[1.02]"
            onClick={() => setOpen(false)}
          >
            Get in touch
          </Link>
          <Link
            href="/staff/login"
            className="rounded-full border border-navy/20 px-5 py-2 text-center text-sm font-medium text-navy transition-colors duration-300 hover:border-saffron hover:text-saffron"
            onClick={() => setOpen(false)}
          >
            Staff login
          </Link>
        </nav>
      </div>
    </header>
  );
}
