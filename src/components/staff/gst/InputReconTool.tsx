"use client";

import { useMemo, useState } from "react";
import FileWorkbench, { type WorkbenchContext } from "@/components/staff/gst/FileWorkbench";
import ReviewWindow from "@/components/staff/gst/ReviewWindow";
import { BTN, CARD, INPUT } from "@/components/staff/ui";
import { formatIsoDate } from "@/lib/gst/dates";
import { formatRupees } from "@/lib/gst/numbers";
import { buildDocs, finalize, reconcile, type Decision, type Doc, type Pair } from "@/lib/gst/reconcile";

const money = (paise: number) => formatRupees(paise);
const signed = (paise: number) => (paise > 0 ? "+" : "") + money(paise);

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-navy/10 p-4">
      <dt className="text-xs font-medium uppercase tracking-wide text-navy/60">{label}</dt>
      <dd className="mt-1 font-serif text-xl tabular-nums text-navy">{value}</dd>
      {sub && <p className="mt-0.5 text-xs text-navy/50">{sub}</p>}
    </div>
  );
}

function DocRows({ docs, limit = 100 }: { docs: Doc[]; limit?: number }) {
  const sorted = [...docs].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
          <tr>
            <th className="py-1 pr-3">Date</th>
            <th className="py-1 pr-3">GSTIN</th>
            <th className="py-1 pr-3">Invoice no.</th>
            <th className="py-1 pr-3 text-right">Taxable</th>
            <th className="py-1 text-right">Tax</th>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((d) => (
            <tr key={d.id} className="border-t border-navy/5">
              <td className="py-1.5 pr-3">{d.date ? formatIsoDate(d.date) : "–"}</td>
              <td className="py-1.5 pr-3 font-mono text-xs">{d.gstin}</td>
              <td className="py-1.5 pr-3 font-mono">{d.invoiceNo}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{money(d.taxable)}</td>
              <td className="py-1.5 text-right tabular-nums">{money(d.tax)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {docs.length > limit && <p className="mt-2 text-xs text-navy/50">Showing the first {limit} of {docs.length}. The Excel report has all of them.</p>}
    </div>
  );
}

function PairRows({ pairs, limit = 100 }: { pairs: Pair[]; limit?: number }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
          <tr>
            <th className="py-1 pr-3">GSTIN</th>
            <th className="py-1 pr-3">Invoice no.</th>
            <th className="py-1 pr-3 text-right">Taxable difference</th>
            <th className="py-1 text-right">Tax difference</th>
          </tr>
        </thead>
        <tbody>
          {pairs.slice(0, limit).map((p) => (
            <tr key={p.id} className="border-t border-navy/5">
              <td className="py-1.5 pr-3 font-mono text-xs">{p.a.gstin}</td>
              <td className="py-1.5 pr-3 font-mono">{p.a.invoiceNo}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{signed(p.taxableDiff)}</td>
              <td className="py-1.5 text-right tabular-nums">{signed(p.taxDiff)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pairs.length > limit && <p className="mt-2 text-xs text-navy/50">Showing the first {limit} of {pairs.length}.</p>}
    </div>
  );
}

function Reconciliation({ f2b, books, staffName }: { f2b: WorkbenchContext; books: WorkbenchContext; staffName: string }) {
  const [tolerance, setTolerance] = useState(100);
  const [decisions, setDecisions] = useState<Record<string, Decision | undefined>>({});
  const [downloading, setDownloading] = useState(false);

  const docs2b = useMemo(() => buildDocs(f2b.prepared.rows, "gstr2b"), [f2b.prepared.rows]);
  const docsBooks = useMemo(() => buildDocs(books.prepared.rows, "books"), [books.prepared.rows]);
  const recon = useMemo(() => reconcile(docs2b, docsBooks, tolerance), [docs2b, docsBooks, tolerance]);
  const today = todayIso();
  const final = useMemo(() => finalize(recon, decisions, { name: staffName, on: today }), [recon, decisions, staffName, today]);

  async function download() {
    setDownloading(true);
    try {
      const { buildReconReport, reconReportFileName } = await import("@/lib/gst/reconcileReport");
      const bytes = buildReconReport({
        firmName: "WAFI & CO., Chartered Accountants",
        preparedBy: staffName,
        generatedAt: new Date(),
        final,
        file2b: { name: f2b.fileName, sheetName: f2b.chosen.sheet.name, prepared: f2b.prepared, columnsUsed: f2b.columnsUsed },
        fileBooks: { name: books.fileName, sheetName: books.chosen.sheet.name, prepared: books.prepared, columnsUsed: books.columnsUsed },
        reviewFinished: final.pending.length === 0,
      });
      const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = reconReportFileName(final);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      fetch("/api/staff/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "input-reconciliation", event: "report_downloaded" }),
      }).catch(() => {});
    } finally {
      setDownloading(false);
    }
  }

  const t = final.totals;
  const c = final.counts;
  const e = final.explanation;
  const causes: [string, number, number][] = [
    ["In GSTR-2B, not in books", e.only2b, c.only2b],
    ["In books, not in GSTR-2B", e.onlyBooks, c.onlyBooks],
    ["Same invoice, amounts differ", e.differences, c.differences],
    ["Proposed pairs not yet decided", e.pending, c.pending],
    ["Pairs you confirmed", e.manual, c.manual],
    ["Small differences within the tolerance", e.withinTolerance, c.auto],
  ];

  return (
    <>
      <div className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-lg text-navy">Input Reconciliation: GSTR-2B vs Books</h2>
            <p className="mt-1 text-sm text-navy/70">
              {t.docs2b} invoices in GSTR-2B and {t.docsBooks} in the books. Invoice numbers are compared after removing spaces, punctuation and leading zeros.
            </p>
          </div>
          <button type="button" onClick={download} disabled={downloading || !final.tieOut.ok} className={BTN}>
            {downloading ? "Preparing…" : "Download Excel report"}
          </button>
        </div>

        <label className="mt-4 block max-w-xs text-sm font-medium text-navy">
          Tolerance for rounding differences
          <select value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className={INPUT}>
            {[0, 100, 500, 1000].map((v) => (
              <option key={v} value={v}>
                {v === 0 ? "None, amounts must be exact" : `Up to ₹${v / 100}`}
              </option>
            ))}
          </select>
        </label>

        <div className={`mt-4 rounded-lg px-4 py-3 text-sm ${final.tieOut.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
          {final.tieOut.ok
            ? "Tie-out passed: every invoice is in exactly one group, the months add up, and the ITC difference is fully explained below."
            : `Tie-out FAILED. Do not use these figures. ${final.tieOut.differences.join("; ")}`}
        </div>
        {c.pending > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {c.pending} proposed pair{c.pending === 1 ? " is" : "s are"} not decided yet. You can still download; the report says the review is not finished and lists them.
          </p>
        )}
        {final.multiRow.length > 0 && (
          <p className="mt-3 text-sm text-navy/70">
            {final.multiRow.length} invoice{final.multiRow.length === 1 ? "" : "s"} appear on more than one row in a file. The rows were added together and are marked in the report.
          </p>
        )}

        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          <Stat label="ITC per GSTR-2B" value={`₹ ${money(t.tax2b)}`} sub={`${t.docs2b} invoices`} />
          <Stat label="ITC per books" value={`₹ ${money(t.taxBooks)}`} sub={`${t.docsBooks} invoices`} />
          <Stat label="Difference" value={`₹ ${signed(t.tax2b - t.taxBooks)}`} sub="GSTR-2B minus books" />
        </dl>
        {t.itcNotAvailable.docs > 0 && (
          <p className="mt-3 text-sm text-navy/70">
            {t.itcNotAvailable.docs} GSTR-2B invoice{t.itcNotAvailable.docs === 1 ? " is" : "s are"} marked ITC not available (₹{money(t.itcNotAvailable.tax)} of tax). The tool shows this and does not decide eligibility.
          </p>
        )}
      </div>

      <div className={CARD}>
        <h2 className="font-serif text-lg text-navy">Why the two differ</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
              <tr>
                <th className="py-1 pr-3">Cause</th>
                <th className="py-1 pr-3 text-right">Invoices</th>
                <th className="py-1 text-right">Effect (₹)</th>
              </tr>
            </thead>
            <tbody>
              {causes.map(([label, amount, n]) => (
                <tr key={label} className="border-t border-navy/5">
                  <td className="py-1.5 pr-3">{label}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{n}</td>
                  <td className="py-1.5 text-right tabular-nums">{signed(amount)}</td>
                </tr>
              ))}
              <tr className="border-t border-navy/10 font-semibold">
                <td className="py-1.5 pr-3">Unexplained</td>
                <td />
                <td className={`py-1.5 text-right tabular-nums ${e.unexplained === 0 ? "text-emerald-700" : "text-red-700"}`}>{money(e.unexplained)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-navy/60">
          Matched exactly by the tool: {c.auto}. Matched with differences: {c.differences}. Confirmed by you: {c.manual}.
        </p>
      </div>

      <ReviewWindow proposals={recon.proposals} decisions={decisions} onChange={setDecisions} />

      <div className={CARD}>
        <h2 className="font-serif text-lg text-navy">Month by month</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
              <tr>
                <th className="py-1 pr-3">Month</th>
                <th className="py-1 pr-3 text-right">Invoices in 2B</th>
                <th className="py-1 pr-3 text-right">ITC per 2B</th>
                <th className="py-1 pr-3 text-right">Invoices in books</th>
                <th className="py-1 pr-3 text-right">ITC per books</th>
                <th className="py-1 pr-3 text-right">Difference</th>
                <th className="py-1 pr-3 text-right">Only in 2B</th>
                <th className="py-1 pr-3 text-right">Only in books</th>
                <th className="py-1 pr-3 text-right">Differences on pairs</th>
                <th className="py-1 text-right">Pending</th>
              </tr>
            </thead>
            <tbody>
              {final.months.map((m) => (
                <tr key={m.key} className="border-t border-navy/5">
                  <td className="py-1.5 pr-3">{m.label}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{m.docs2b}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{money(m.tax2b)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{m.docsBooks}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{money(m.taxBooks)}</td>
                  <td className={`py-1.5 pr-3 text-right tabular-nums font-medium ${m.diff === 0 ? "text-emerald-700" : "text-amber-700"}`}>{signed(m.diff)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{money(m.only2b)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{money(m.onlyBooks)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{money(m.pairDiff)}</td>
                  <td className="py-1.5 text-right tabular-nums">{m.pending}</td>
                </tr>
              ))}
              <tr className="border-t border-navy/10 bg-mist/50 font-semibold">
                <td className="py-1.5 pr-3">Total</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{t.docs2b}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{money(t.tax2b)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{t.docsBooks}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{money(t.taxBooks)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{signed(t.tax2b - t.taxBooks)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{money(e.only2b)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{money(e.onlyBooks)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{money(final.months.reduce((s, m) => s + m.pairDiff, 0))}</td>
                <td className="py-1.5 text-right tabular-nums">{c.pending}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-navy/60">
          Each matched invoice sits in the month of its GSTR-2B date. Invoices only in the books sit in the month of the books date. Where a matched invoice is dated in a different month in the books, the report counts it as a timing difference.
        </p>
      </div>

      {[
        { title: `Only in GSTR-2B (${c.only2b})`, body: <DocRows docs={final.only2b} />, n: c.only2b },
        { title: `Only in books (${c.onlyBooks})`, body: <DocRows docs={final.onlyBooks} />, n: c.onlyBooks },
        { title: `Same invoice, amounts differ (${c.differences})`, body: <PairRows pairs={final.differences} />, n: c.differences },
      ]
        .filter((g) => g.n > 0)
        .map((g) => (
          <details key={g.title} className={CARD}>
            <summary className="cursor-pointer font-serif text-lg text-navy">{g.title}</summary>
            {g.body}
          </details>
        ))}
    </>
  );
}

export default function InputReconTool({ staffName }: { staffName: string }) {
  const [f2b, setF2b] = useState<WorkbenchContext | null>(null);
  const [books, setBooks] = useState<WorkbenchContext | null>(null);

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h2 className="font-serif text-xl text-navy">1. GSTR-2B file</h2>
        <FileWorkbench tool="input-reconciliation" kinds={["gstr2b"]} defaultKind="gstr2b" onReady={setF2b} />
      </section>
      <section className="space-y-4">
        <h2 className="font-serif text-xl text-navy">2. Purchase register from the accounts</h2>
        <FileWorkbench tool="input-reconciliation" kinds={["purchase"]} defaultKind="purchase" onReady={setBooks} />
      </section>
      <section className="space-y-6">
        <h2 className="font-serif text-xl text-navy">3. Reconcile</h2>
        {f2b && books ? (
          <Reconciliation key={`${f2b.fileName}|${books.fileName}`} f2b={f2b} books={books} staffName={staffName} />
        ) : (
          <div className={`${CARD} text-sm text-navy/80`}>
            Load both files above. The reconciliation appears here once each file has no items marked <strong>Must fix</strong>.
          </div>
        )}
      </section>
    </div>
  );
}
