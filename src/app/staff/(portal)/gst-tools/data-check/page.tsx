import type { Metadata } from "next";
import Link from "next/link";
import DataCheck from "@/components/staff/gst/DataCheck";

export const metadata: Metadata = { title: "Data check" };

export default function DataCheckPage() {
  return (
    <div>
      <Link href="/staff/gst-tools" className="text-sm font-medium text-navy/60 hover:text-saffron">
        ← GST Tools
      </Link>
      <h1 className="mt-2 font-serif text-2xl text-navy">Data check</h1>
      <p className="mt-2 max-w-2xl text-sm text-navy/70">
        Load a GSTR-1, GSTR-2B or accounts register to see how clean it is before reconciling. The tool finds the real
        table, sets aside totals and notes, tidies GSTINs, dates and amounts, and lists anything that looks wrong.
      </p>
      <div className="mt-6">
        <DataCheck />
      </div>
    </div>
  );
}
