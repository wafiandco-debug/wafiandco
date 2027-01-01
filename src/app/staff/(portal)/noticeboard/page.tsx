import type { Metadata } from "next";
import { redirect } from "next/navigation";
import NoticeManager from "@/components/staff/home/NoticeManager";
import { CARD } from "@/components/staff/ui";
import { listNotices } from "@/lib/home/server";
import { getStaffContext } from "@/lib/staffAuth";
import { supabaseAdmin } from "@/lib/supabase";
import { isSuper, todayIST } from "@/lib/tasks/rules";

export const metadata: Metadata = { title: "Noticeboard" };

export default async function NoticeboardPage() {
  const ctx = await getStaffContext();
  if (!ctx || !supabaseAdmin) return null;
  if (!isSuper(ctx.role)) redirect("/staff");

  const result = await listNotices(supabaseAdmin).then(
    (notices) => ({ notices, error: "" }),
    (err) => ({ notices: null, error: err instanceof Error ? err.message : "Could not read the noticeboard." })
  );

  return (
    <div>
      <h1 className="font-serif text-2xl text-navy">Noticeboard</h1>
      <p className="mt-2 text-sm text-navy/60">Announcements, holidays and greetings shown on everyone&apos;s dashboard.</p>
      {result.notices ? (
        <NoticeManager initial={result.notices} today={todayIST()} />
      ) : (
        <p className={`${CARD} mt-6 text-sm text-navy/70`}>{result.error}</p>
      )}
    </div>
  );
}
