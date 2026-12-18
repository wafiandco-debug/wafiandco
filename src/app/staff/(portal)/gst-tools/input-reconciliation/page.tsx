import type { Metadata } from "next";
import Link from "next/link";
import InputReconTool from "@/components/staff/gst/InputReconTool";
import { getStaffContext } from "@/lib/staffAuth";

export const metadata: Metadata = { title: "Input Reconciliation" };

export default async function InputReconciliationPage() {
  const ctx = await getStaffContext();
  return (
    <div>
      <Link href="/staff/gst-tools" className="text-sm font-medium text-navy/60 hover:text-saffron">
        ← GST Tools
      </Link>
      <h1 className="mt-2 font-serif text-2xl text-navy">Input Reconciliation</h1>
      <p className="mt-2 max-w-2xl text-sm text-navy/70">
        Load the GSTR-2B file and the purchase register from the accounts. The tool tidies both, matches the invoices, and
        proposes near-matches for you to confirm. Then download the Excel report, with a month-wise table.
      </p>
      <div className="mt-6">
        <InputReconTool staffName={ctx?.profile.full_name ?? "Staff"} />
      </div>
    </div>
  );
}
