"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { CARD } from "@/components/staff/ui";
import { call } from "@/components/staff/tasks/api";
import type { Day } from "@/lib/tasks/day";

// "Your day": what needs attention, each number opening the matching list.
export default function DayPanel() {
  const [day, setDay] = useState<Day | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const load = () =>
      call<Day>("/api/staff/day").then(
        (d) => {
          setDay(d);
          setFailed(false);
        },
        () => setFailed(true)
      );
    const first = setTimeout(load, 0);
    const seen = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);

  const tiles = [
    { label: "Overdue tasks", value: day?.tasks?.overdue, href: "/staff/tasks?due=overdue", tone: "text-red-600" },
    { label: "Due today", value: day?.tasks?.today, href: "/staff/tasks?due=today", tone: "text-amber-700" },
    { label: "Waiting for your check", value: day?.tasks?.check, href: "/staff/tasks?due=check", tone: "text-navy" },
    { label: "Waiting for client", value: day?.tasks?.client, href: "/staff/tasks?due=client", tone: "text-sky-800" },
    { label: "DSCs out", value: day?.dsc?.out, href: "/staff/dsc?show=OUT", tone: "text-navy" },
    { label: "DSCs expiring in 30 days", value: day?.dsc?.soon, href: "/staff/dsc?show=soon", tone: "text-amber-700" },
    { label: "DSCs expired", value: day?.dsc?.expired, href: "/staff/dsc?show=expired", tone: "text-red-600" },
  ];

  return (
    <section>
      <h2 className="font-serif text-xl text-navy">Your day</h2>
      {failed && !day && <p className="mt-2 text-sm text-red-600">The figures couldn&apos;t be loaded.</p>}
      <div className="staff-stagger mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className={`${CARD} flex min-w-0 flex-col !p-4`}>
            {!day && !failed ? (
              <span className="staff-shimmer h-10 w-12 rounded-lg" />
            ) : t.value === undefined ? (
              <span className="font-serif text-4xl leading-10 text-navy/30">—</span>
            ) : (
              <span className={`font-serif text-4xl leading-10 ${t.value ? t.tone : "text-navy/30"}`}>
                {/* The number counts up in CSS; screen readers get it as is. */}
                <span aria-hidden="true" className="staff-count" style={{ "--to": t.value } as CSSProperties} />
                <span className="sr-only">{t.value}</span>
              </span>
            )}
            <span className="mt-1 text-xs text-navy/70">{t.label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
