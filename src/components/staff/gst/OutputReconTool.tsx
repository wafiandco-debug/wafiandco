"use client";

import { useCallback, useMemo, useState } from "react";
import FileWorkbench, { type WorkbenchContext } from "@/components/staff/gst/FileWorkbench";
import Gstr1Loader from "@/components/staff/gst/Gstr1Loader";
import { DocRows, money, PairRows, signed, Stat } from "@/components/staff/gst/ResultTables";
import ReviewWindow from "@/components/staff/gst/ReviewWindow";
import { BTN, CARD, INPUT } from "@/components/staff/ui";
import {
  OUTPUT_REASON_TEXT,
  buildBookRows,
  buildReturnRows,
  finalizeOutput,
  reconcileOutput,
  type Amounts,
  type Gstr1Part,
  type OutputMonth,
} from "@/lib/gst/outputRecon";
import type { Decision } from "@/lib/gst/reconcile";
import { STATES } from "@/lib/gst/states";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function MonthTable({ months, totals }: { months: OutputMonth[]; totals: { ret: Amounts; books: Amounts } }) {
  const th = "py-1 pr-3 text-right";
  const td = "py-1.5 pr-3 text-right tabular-nums";
  const diff = (v: number) => <td className={`${td} font-medium ${v === 0 ? "text-emerald-700" : "text-amber-700"}`}>{signed(v)}</td>;
  const line = (label: string, ret: Amounts, books: Amounts) => (
    <>
      <td className="py-1.5 pr-3">{label}</td>
      <td className={td}>{money(ret.taxable)}</td>
      <td className={td}>{money(books.taxable)}</td>
      {diff(ret.taxable - books.taxable)}
      <td className={td}>{money(ret.tax)}</td>
      <td className={td}>{money(books.tax)}</td>
      {diff(ret.tax - books.tax)}
    </>
  );
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
          <tr>
            <th className="py-1 pr-3">Month</th>
            <th className={th}>Taxable GSTR-1</th>
            <th className={th}>Taxable books</th>
            <th className={th}>Difference</th>
            <th className={th}>Tax GSTR-1</th>
            <th className={th}>Tax books</th>
            <th className={th}>Difference</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.key} className="border-t border-navy/5">
              {line(m.label, m.ret, m.books)}
            </tr>
          ))}
          <tr className="border-t border-navy/10 bg-mist/50 font-semibold">{line("Total", totals.ret, totals.books)}</tr>
        </tbody>
      </table>
    </div>
  );
}

interface ReconProps {
  parts: Gstr1Part[];
  books: WorkbenchContext;
  ownState: string;
  staffName: string;
}

function Reconciliation({ parts, books, ownState, staffName }: ReconProps) {
  const [tolerance, setTolerance] = useState(100);
  const [decisions, setDecisions] = useState<Record<string, Decision | undefined>>({});
  const [downloading, setDownloading] = useState(false);

  const info = useMemo(() => buildReturnRows(parts, ownState), [parts, ownState]);
  const bookRows = useMemo(() => buildBookRows(books.prepared.rows), [books.prepared.rows]);
  const base = useMemo(() => reconcileOutput(info.rows, bookRows, tolerance), [info, bookRows, tolerance]);
  const today = todayIso();
  const result = useMemo(() => finalizeOutput(base, decisions, { name: staffName, on: today }), [base, decisions, staffName, today]);

  if (info.blockers.length) {
    return (
      <ul className="space-y-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
        {info.blockers.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
    );
  }

  async function download() {
    setDownloading(true);
    try {
      const { buildOutputReport, outputReportFileName } = await import("@/lib/gst/outputReconReport");
      const bytes = buildOutputReport({
        firmName: "WAFI & CO., Chartered Accountants",
        preparedBy: staffName,
        generatedAt: new Date(),
        result,
        parts,
        returnInfo: info,
        bookRows,
        books: { name: books.fileName, sheetName: books.chosen.sheet.name, prepared: books.prepared, columnsUsed: books.columnsUsed },
        ownState,
        tolerance,
      });
      const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = outputReportFileName(result);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      fetch("/api/staff/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "output-reconciliation", event: "report_downloaded" }),
      }).catch(() => {});
    } finally {
      setDownloading(false);
    }
  }

  const { final, totals, unregistered } = result;
  const pairs = [...final.matched, ...final.differences, ...final.manual, ...final.pending];
  const head = new Set(result.headMismatch);
  const headPairs = pairs.filter((p) => head.has(p.id));
  const unregTax = unregistered.ret.tax - unregistered.books.tax;

  return (
    <>
      <div className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="font-serif text-lg text-navy">Output Reconciliation: GSTR-1 vs Books</h3>
            <p className="mt-1 text-sm text-navy/70">
              Sales to registered customers are matched invoice by invoice. Sales without a GSTIN are compared in total.
            </p>
          </div>
          <button type="button" onClick={download} disabled={downloading || !result.tieOut.ok} className={BTN}>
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

        <div className={`mt-4 rounded-lg px-4 py-3 text-sm ${result.tieOut.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
          {result.tieOut.ok
            ? "Tie-out passed: every row is counted once, the months add up, and the difference is fully explained below."
            : `Tie-out FAILED. Do not use these figures. ${result.tieOut.differences.join("; ")}`}
        </div>
        {final.pending.length > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {final.pending.length} proposed pair{final.pending.length === 1 ? " is" : "s are"} not decided yet. You can still
            download; the report says the review is not finished and lists them.
          </p>
        )}
        {headPairs.length > 0 && (
          <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {headPairs.length} invoice{headPairs.length === 1 ? " shows" : "s show"} IGST on one side and CGST/SGST on the
            other. Check the place of supply.
          </p>
        )}
        {info.headUnknown.length > 0 && (
          <p className="mt-3 text-sm text-navy/70">
            {info.headUnknown.length} GSTR-1 row(s) have no place of supply. Their tax is counted as IGST; the total is not
            affected.
          </p>
        )}
        {info.reverseCharge > 0 && (
          <p className="mt-3 text-sm text-navy/70">
            {info.reverseCharge} reverse charge row(s): no tax is counted for the seller.
          </p>
        )}

        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          <Stat label="Output tax per GSTR-1" value={`₹ ${money(totals.ret.tax)}`} sub={`Taxable ₹ ${money(totals.ret.taxable)}`} />
          <Stat label="Output tax per books" value={`₹ ${money(totals.books.tax)}`} sub={`Taxable ₹ ${money(totals.books.taxable)}`} />
          <Stat label="Tax difference" value={`₹ ${signed(totals.ret.tax - totals.books.tax)}`} sub={`GSTR-1 minus books. Taxable ${signed(totals.ret.taxable - totals.books.taxable)}`} />
        </dl>
      </div>

      <div className={CARD}>
        <h3 className="font-serif text-lg text-navy">Why the two differ</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
              <tr>
                <th className="py-1 pr-3">Cause</th>
                <th className="py-1 pr-3 text-right">Entries</th>
                <th className="py-1 pr-3 text-right">Taxable (₹)</th>
                <th className="py-1 text-right">Tax (₹)</th>
              </tr>
            </thead>
            <tbody>
              {result.causes.map((c) => (
                <tr key={c.key} className="border-t border-navy/5">
                  <td className="py-1.5 pr-3">{c.label}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{c.count}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{signed(c.taxable)}</td>
                  <td className="py-1.5 text-right tabular-nums">{signed(c.tax)}</td>
                </tr>
              ))}
              <tr className="border-t border-navy/10 font-semibold">
                <td className="py-1.5 pr-3">Unexplained</td>
                <td />
                <td className={`py-1.5 pr-3 text-right tabular-nums ${result.unexplained.taxable === 0 ? "text-emerald-700" : "text-red-700"}`}>{money(result.unexplained.taxable)}</td>
                <td className={`py-1.5 text-right tabular-nums ${result.unexplained.tax === 0 ? "text-emerald-700" : "text-red-700"}`}>{money(result.unexplained.tax)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-navy/60">
          Matched by the tool: {final.matched.length}. Matched with differences: {final.differences.length}. Confirmed by you:{" "}
          {final.manual.length}.
        </p>
      </div>

      <ReviewWindow proposals={base.recon.proposals} decisions={decisions} onChange={setDecisions} returnName="GSTR-1" party="Customer" reasons={OUTPUT_REASON_TEXT} />

      <div className={CARD}>
        <h3 className="font-serif text-lg text-navy">Month by month</h3>
        <MonthTable months={result.months} totals={totals} />
        <p className="mt-3 text-xs text-navy/60">
          GSTR-1 figures are in their return month and books figures in the month of the invoice date.
          {result.timing > 0 && ` ${result.timing} matched invoice(s) are reported in a different month from the books.`} The
          Excel report also splits each month into IGST, CGST, SGST and cess.
        </p>
      </div>

      {(unregistered.retRows > 0 || unregistered.bookRows > 0) && (
        <div className={CARD}>
          <h3 className="font-serif text-lg text-navy">Sales without a customer GSTIN</h3>
          <p className="mt-1 text-sm text-navy/70">
            Unregistered customers and exports: {unregistered.retRows} row(s) in GSTR-1 and {unregistered.bookRows} in the
            books. Tax difference ₹ {signed(unregTax)}.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
                <tr>
                  <th className="py-1 pr-3">Tax rate</th>
                  <th className="py-1 pr-3 text-right">Taxable GSTR-1</th>
                  <th className="py-1 pr-3 text-right">Taxable books</th>
                  <th className="py-1 pr-3 text-right">Tax GSTR-1</th>
                  <th className="py-1 pr-3 text-right">Tax books</th>
                  <th className="py-1 text-right">Tax difference</th>
                </tr>
              </thead>
              <tbody>
                {unregistered.byRate.map((l) => (
                  <tr key={l.key} className="border-t border-navy/5">
                    <td className="py-1.5 pr-3">{l.label}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(l.ret.taxable)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(l.books.taxable)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(l.ret.tax)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(l.books.tax)}</td>
                    <td className="py-1.5 text-right tabular-nums">{signed(l.ret.tax - l.books.tax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {[
        { title: `Only in GSTR-1 (${final.only2b.length})`, body: <DocRows docs={final.only2b} />, n: final.only2b.length },
        { title: `Only in books (${final.onlyBooks.length})`, body: <DocRows docs={final.onlyBooks} />, n: final.onlyBooks.length },
        { title: `Same invoice, amounts differ (${final.differences.length})`, body: <PairRows pairs={final.differences} />, n: final.differences.length },
        { title: `Tax head differs (${headPairs.length})`, body: <PairRows pairs={headPairs} />, n: headPairs.length },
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

export default function OutputReconTool({ staffName }: { staffName: string }) {
  const [ownState, setOwnState] = useState("");
  const [parts, setParts] = useState<Gstr1Part[] | null>(null);
  const [books, setBooks] = useState<WorkbenchContext | null>(null);
  const onParts = useCallback((p: Gstr1Part[] | null) => setParts(p), []);
  const key = parts && books ? `${parts.map((p) => `${p.fileName}:${p.sheetName}`).join("|")}|${books.fileName}` : "";

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h2 className="font-serif text-xl text-navy">1. GSTR-1 files</h2>
        <div className={CARD}>
          <label className="block max-w-sm text-sm font-medium text-navy">
            State of the business whose return this is
            <select value={ownState} onChange={(e) => setOwnState(e.target.value)} className={INPUT}>
              <option value="">Choose the state</option>
              {STATES.map(([code, name]) => (
                <option key={code} value={code}>
                  {code} - {name}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-xs text-navy/60">
            The GSTR-1 file has no tax amounts, so the tool works them out from the rate and place of supply: CGST and SGST for
            this state, IGST for any other.
          </p>
        </div>
        <Gstr1Loader onReady={onParts} />
      </section>
      <section className="space-y-4">
        <h2 className="font-serif text-xl text-navy">2. Sales register from the accounts</h2>
        <p className="text-sm text-navy/70">
          Include sales returns and credit notes, and cover the same months as the GSTR-1 files.
        </p>
        <FileWorkbench tool="output-reconciliation" kinds={["sales"]} defaultKind="sales" onReady={setBooks} numberOptionalWithoutGstin />
      </section>
      <section className="space-y-6">
        <h2 className="font-serif text-xl text-navy">3. Reconcile</h2>
        {parts && books && ownState ? (
          <Reconciliation key={key} parts={parts} books={books} ownState={ownState} staffName={staffName} />
        ) : (
          <div className={`${CARD} text-sm text-navy/80`}>
            Choose the state and load both sides above. The reconciliation appears here once nothing is marked{" "}
            <strong>Must fix</strong>.
          </div>
        )}
      </section>
    </div>
  );
}
