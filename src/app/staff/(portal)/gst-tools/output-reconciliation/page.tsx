import type { Metadata } from "next";
import Link from "next/link";
import OutputReconTool from "@/components/staff/gst/OutputReconTool";
import { getStaffContext } from "@/lib/staffAuth";

export const metadata: Metadata = { title: "Output Reconciliation" };

export default async function OutputReconciliationPage() {
  const ctx = await getStaffContext();
  return (
    <div>
      <Link href="/staff/gst-tools" className="text-sm font-medium text-navy/60 hover:text-saffron">
        ← GST Tools
      </Link>
      <h1 className="mt-2 font-serif text-2xl text-navy">Output Reconciliation</h1>
      <p className="mt-2 max-w-2xl text-sm text-navy/70">
        Load the GSTR-1 files and the sales register from the accounts. The tool tidies them, matches the invoices, compares
        sales without GSTIN in total, and proposes near-matches for you to confirm. Then download the Excel report, with a
        month-wise table.
      </p>
      <div className="mt-6">
        <OutputReconTool staffName={ctx?.profile.full_name ?? "Staff"} />
      </div>
    </div>
  );
}
