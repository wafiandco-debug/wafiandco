import type { Metadata } from "next";
import Link from "next/link";
import RateSummaryTool from "@/components/staff/gst/RateSummaryTool";
import { getStaffContext } from "@/lib/staffAuth";

export const metadata: Metadata = { title: "Rate-wise Output Summary" };

export default async function RateSummaryPage() {
  const ctx = await getStaffContext();
  return (
    <div>
      <Link href="/staff/gst-tools" className="text-sm font-medium text-navy/60 hover:text-saffron">
        ← GST Tools
      </Link>
      <h1 className="mt-2 font-serif text-2xl text-navy">Rate-wise Output Summary</h1>
      <p className="mt-2 max-w-2xl text-sm text-navy/70">
        Load the sales register from the accounts, or a GSTR-1 file. The tool tidies it, checks it, and gives taxable
        value and tax by GST rate and by month, with an Excel report to download.
      </p>
      <div className="mt-6">
        <RateSummaryTool staffName={ctx?.profile.full_name ?? "Staff"} />
      </div>
    </div>
  );
}
