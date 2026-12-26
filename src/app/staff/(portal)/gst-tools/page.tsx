import type { Metadata } from "next";
import Link from "next/link";
import { CARD } from "@/components/staff/ui";

export const metadata: Metadata = { title: "GST Tools" };

const tools = [
  {
    title: "Output Reconciliation",
    subtitle: "GSTR-1 vs Accounts",
    body: "Match GSTR-1 against the sales register, confirm near-matches, and get a month-wise Excel report.",
    href: "/staff/gst-tools/output-reconciliation",
  },
  {
    title: "Input Reconciliation",
    subtitle: "GSTR-2B vs Accounts",
    body: "Match ITC in GSTR-2B against the purchase register, confirm near-matches, and get a month-wise Excel report.",
    href: "/staff/gst-tools/input-reconciliation",
  },
  {
    title: "Rate-wise Output Summary",
    subtitle: "Month-wise, by tax rate",
    body: "Taxable value and tax by rate slab, with a month-wise table and an Excel report.",
    href: "/staff/gst-tools/rate-summary",
  },
];

export default function GstToolsPage() {
  return (
    <div>
      <h1 className="font-serif text-2xl text-navy">GST Tools</h1>
      <p className="mt-2 max-w-2xl text-sm text-navy/70">
        Your files are read and processed on this computer. They are not uploaded to the website.
      </p>
      <Link
        href="/staff/gst-tools/data-check"
        className={`${CARD} mt-6 block transition-colors hover:border-saffron`}
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-saffron">Before you reconcile</p>
        <h2 className="mt-1 font-serif text-lg text-navy">Data check</h2>
        <p className="mt-2 text-sm text-navy/70">
          Load a GSTR-1, GSTR-2B or accounts register. The tool tidies it, sets aside totals and notes, and lists
          anything that needs fixing before you reconcile.
        </p>
      </Link>
      <div className="mt-5 grid gap-5 md:grid-cols-3">
        {tools.map((t) => {
          const inner = (
            <>
              <p className="text-xs font-semibold uppercase tracking-wider text-saffron">{t.subtitle}</p>
              <h2 className="mt-1 font-serif text-lg text-navy">{t.title}</h2>
              <p className="mt-2 text-sm text-navy/70">{t.body}</p>
              {!t.href && (
                <p className="mt-4 inline-block rounded-full bg-mist px-3 py-1 text-xs font-medium text-navy/60">
                  Coming soon
                </p>
              )}
            </>
          );
          return t.href ? (
            <Link key={t.title} href={t.href} className={`${CARD} block transition-colors hover:border-saffron`}>
              {inner}
            </Link>
          ) : (
            <div key={t.title} className={CARD}>
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}
