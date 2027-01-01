import Link from "next/link";
import type { ReactNode } from "react";
import Avatar from "@/components/staff/Avatar";
import DayPanel from "@/components/staff/DayPanel";
import { Appreciations, Greetings, Noticeboard, ProgressRing } from "@/components/staff/home/HomePanels";
import { loadHome } from "@/lib/home/server";
import { supabaseAdmin } from "@/lib/supabase";
import NotificationSetting from "@/components/staff/notifications/NotificationSetting";
import { getStaffContext } from "@/lib/staffAuth";
import { CARD } from "@/components/staff/ui";
import { canManage, isSuper } from "@/lib/tasks/rules";

const icon = (paths: ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
    {paths}
  </svg>
);

const tools = [
  {
    href: "/staff/tasks",
    title: "Tasks",
    body: "Your work with its checklists and due dates. Tick items, transfer a task or mark it completed.",
    icon: icon(
      <>
        <rect x="4" y="4" width="16" height="17" rx="3" />
        <path d="M9 2.500h6v3H9zM8.500 12l2.200 2.200L15.500 10" />
      </>
    ),
  },
  {
    href: "/staff/dsc",
    title: "DSC Register",
    body: "Which digital signature tokens are in the office and which are out, with expiry dates.",
    icon: icon(
      <>
        <circle cx="8" cy="12" r="4" />
        <path d="M12 12h9M17.500 12v3.500M21 12v3" />
      </>
    ),
  },
  {
    href: "/staff/gst-tools",
    title: "GST Tools",
    body: "Reconcile GSTR-1 and GSTR-2B against the accounts, and see rate-wise and month-wise summaries. Files are processed on your computer and are never uploaded.",
    icon: icon(
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </>
    ),
  },
];

// For Super Admins and Managers only.
const workload = {
  href: "/staff/tasks/workload",
  title: "Team workload",
  body: "Open, overdue and completed work for each person.",
  icon: icon(
    <>
      <circle cx="9" cy="8" r="3.500" />
      <path d="M3 20c0-3.500 2.700-6 6-6s6 2.500 6 6M16 4.800a3.500 3.500 0 0 1 0 6.400M17.500 14.400c2.100.8 3.500 2.900 3.500 5.600" />
    </>
  ),
};

export default async function StaffDashboardPage() {
  const ctx = await getStaffContext();
  if (!ctx) return null; // the layout has already redirected
  const { profile } = ctx;
  const home = supabaseAdmin ? await loadHome(supabaseAdmin, { id: ctx.userId, name: profile.full_name, role: ctx.role }) : null;

  // The office is in India, whatever the server's clock says.
  const zone = { timeZone: "Asia/Kolkata" } as const;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { ...zone, hour: "2-digit", hourCycle: "h23" }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const today = now.toLocaleDateString("en-IN", { ...zone, weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="space-y-6">
      <section className="staff-hero flex flex-wrap-reverse items-center justify-between gap-4 rounded-3xl px-6 py-8 text-white sm:px-10">
        <div className="min-w-0">
        <p className="text-sm text-white/70">{today}</p>
        <h1 className="no-rule mt-1 break-words font-serif text-2xl sm:text-3xl">
          {greeting}, {profile.full_name}
        </h1>
        <p className="mt-2 text-sm text-white/70">{profile.designation || "Staff"} · WAFI & CO.</p>
        </div>
        <Avatar id={ctx.userId} name={profile.full_name} className="h-20 w-20 border-2 border-white/20 text-2xl sm:h-24 sm:w-24" />
      </section>

      {home && <Greetings home={home} userId={ctx.userId} name={profile.full_name} />}

      <DayPanel />

      {home && (
        <div className="staff-stagger grid gap-6 lg:grid-cols-3">
          <div className={`min-w-0 space-y-6 ${home.ready || isSuper(ctx.role) ? "lg:col-span-2" : "hidden"}`}>
            <Noticeboard home={home} manage={isSuper(ctx.role)} />
            <Appreciations home={home} />
          </div>
          <div className="min-w-0 space-y-6">
            <ProgressRing home={home} />
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="staff-stagger min-w-0 space-y-4 lg:col-span-1">
          <section className={CARD}>
            <div className="flex items-center gap-4">
              <div className="staff-avatar h-16 w-16 shrink-0 rounded-full">
                <Avatar id={ctx.userId} name={profile.full_name} className="h-16 w-16 text-xl" />
              </div>
              <div className="min-w-0">
                <h2 className="break-words font-serif text-xl text-navy">{profile.full_name}</h2>
                <p className="text-sm text-navy/60">{profile.designation || "Staff"}</p>
              </div>
            </div>
            <dl className="mt-5 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-navy/50">Email</dt>
                <dd className="min-w-0 truncate text-navy">{ctx.email}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-navy/50">Phone</dt>
                <dd className="text-navy">{profile.phone || "Not added"}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-navy/50">Joined</dt>
                <dd className="text-navy">
                  {profile.joined_on
                    ? new Date(profile.joined_on).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
                    : "—"}
                </dd>
              </div>
            </dl>
            <Link
              href="/staff/profile"
              className="mt-5 inline-block text-sm font-medium text-navy underline-offset-2 hover:text-saffron hover:underline"
            >
              View profile →
            </Link>
          </section>
          <NotificationSetting />
        </div>

        <section className="min-w-0 lg:col-span-2">
          <h2 className="font-serif text-xl text-navy">Your tools</h2>
          <div className="staff-stagger mt-4 space-y-4">
            {(canManage(ctx.role) ? [tools[0], workload, ...tools.slice(1)] : tools).map((tool) => (
              <Link key={tool.href} href={tool.href} className={`${CARD} flex items-center gap-4 !p-5 sm:gap-5`}>
                <span className="staff-icon flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-navy">{tool.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-lg text-navy">{tool.title}</span>
                  <span className="mt-1 block text-sm text-navy/70">{tool.body}</span>
                </span>
                <span aria-hidden="true" className="staff-arrow shrink-0 text-xl text-navy/30">
                  →
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
