import Link from "next/link";
import NotificationSetting from "@/components/staff/notifications/NotificationSetting";
import { getStaffContext } from "@/lib/staffAuth";
import { CARD, initials } from "@/components/staff/ui";

export default async function StaffDashboardPage() {
  const ctx = await getStaffContext();
  if (!ctx) return null; // the layout has already redirected
  const { profile } = ctx;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="min-w-0 space-y-4 lg:col-span-1">
        <section className={CARD}>
          <div className="flex items-center gap-4">
            <div
              aria-hidden="true"
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-navy font-serif text-xl text-white"
            >
              {initials(profile.full_name)}
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-xl text-navy">{profile.full_name}</h1>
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
                  ? new Date(profile.joined_on).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })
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
        <Link
          href="/staff/tasks"
          className={`${CARD} mt-4 block transition-colors hover:border-saffron`}
        >
          <h3 className="font-serif text-lg text-navy">Tasks</h3>
          <p className="mt-1 text-sm text-navy/70">
            Your work with its checklists and due dates. Tick items, transfer a task or mark it
            completed.
          </p>
        </Link>
        <Link href="/staff/dsc" className={`${CARD} mt-4 block transition-colors hover:border-saffron`}>
          <h3 className="font-serif text-lg text-navy">DSC Register</h3>
          <p className="mt-1 text-sm text-navy/70">
            Which digital signature tokens are in the office and which are out, with expiry dates.
          </p>
        </Link>
        <Link
          href="/staff/gst-tools"
          className={`${CARD} mt-4 block transition-colors hover:border-saffron`}
        >
          <h3 className="font-serif text-lg text-navy">GST Tools</h3>
          <p className="mt-1 text-sm text-navy/70">
            Reconcile GSTR-1 and GSTR-2B against the accounts, and see rate-wise and month-wise
            summaries. Files are processed on your computer and are never uploaded.
          </p>
        </Link>
      </section>
    </div>
  );
}
