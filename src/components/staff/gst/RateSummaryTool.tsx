"use client";

import { useMemo, useState } from "react";
import DataCheckDetails from "@/components/staff/gst/DataCheckDetails";
import FileWorkbench, { type WorkbenchContext } from "@/components/staff/gst/FileWorkbench";
import { BTN, CARD, INPUT } from "@/components/staff/ui";
import { formatRupees } from "@/lib/gst/numbers";
import { buildRateSummary, type Bucket } from "@/lib/gst/rateSummary";
import { STATES } from "@/lib/gst/states";

const money = (paise: number) => formatRupees(paise);
const fyLabel = (y: number) => `${y}-${String(y + 1).slice(2)}`;

function Row({ label, b, muted, bold }: { label: string; b: Bucket; muted?: boolean; bold?: boolean }) {
  const cls = `py-1.5 pr-3 text-right tabular-nums ${muted ? "text-navy/30" : ""} ${bold ? "font-semibold" : ""}`;
  return (
    <tr className={`border-t border-navy/5 ${bold ? "bg-mist/50" : ""}`}>
      <td className={`py-1.5 pr-3 ${bold ? "font-semibold" : ""} ${muted ? "text-navy/40" : ""}`}>{label}</td>
      <td className={cls}>{b.invoices}</td>
      <td className={cls}>{money(b.taxable)}</td>
      <td className={cls}>{money(b.igst)}</td>
      <td className={cls}>{money(b.cgst)}</td>
      <td className={cls}>{money(b.sgst)}</td>
      <td className={cls}>{money(b.cess)}</td>
      <td className={cls}>{money(b.tax)}</td>
    </tr>
  );
}

const HEAD = ["Invoices", "Taxable value", "IGST", "CGST", "SGST / UTGST", "Cess", "Total tax"];

function Results({ ctx, staffName }: { ctx: WorkbenchContext; staffName: string }) {
  const { prepared, mapping, kind } = ctx;
  const needsDerive = kind === "gstr1" && !(mapping.igst?.length || mapping.cgst?.length || mapping.sgst?.length);
  // No default: client work is for many states, so the staff member must choose.
  const [ownState, setOwnState] = useState("");
  const stateMissing = needsDerive && ownState === "";
  const [downloading, setDownloading] = useState(false);

  const summary = useMemo(
    () =>
      buildRateSummary(prepared.rows, {
        financialYear: ctx.financialYear,
        deriveTax: needsDerive && ownState ? { ownStateCode: ownState } : null,
      }),
    [prepared.rows, ctx.financialYear, needsDerive, ownState],
  );

  async function download() {
    setDownloading(true);
    try {
      const { buildRateSummaryReport, reportFileName } = await import("@/lib/gst/rateSummaryReport");
      const bytes = buildRateSummaryReport({
        firmName: "WAFI & CO., Chartered Accountants",
        preparedBy: staffName,
        generatedAt: new Date(),
        sourceFileName: ctx.fileName,
        sheetName: ctx.chosen.sheet.name,
        summary,
        prepared,
        columnsUsed: ctx.columnsUsed,
        ownStateCode: needsDerive ? ownState : undefined,
      });
      const blob = new Blob([bytes as BlobPart], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = reportFileName(summary);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      fetch("/api/staff/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "rate-wise-summary", event: "report_downloaded" }),
      }).catch(() => {});
    } finally {
      setDownloading(false);
    }
  }

  const t = summary.total;
  return (
    <>
      {needsDerive && (
        <div className={CARD}>
          <h2 className="font-serif text-lg text-navy">Our state</h2>
          <p className="mt-1 text-sm text-navy/70">
            This GSTR-1 file has taxable value and rate but no tax amounts. The tax is worked out as taxable value ×
            rate: CGST and SGST where the place of supply is our state, IGST elsewhere.
          </p>
          <label className="mt-3 block max-w-sm text-sm font-medium text-navy">
            State of registration of the business whose file this is
            <select value={ownState} onChange={(e) => setOwnState(e.target.value)} className={INPUT}>
              <option value="">Choose the state…</option>
              {STATES.map(([code, name]) => (
                <option key={code} value={code}>
                  {code} {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {stateMissing ? (
        <div className={`${CARD} text-sm text-navy/80`}>Choose the state above to see the summary.</div>
      ) : (
      <>
      <div className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-lg text-navy">Rate-wise Output Summary, FY {fyLabel(summary.financialYear)}</h2>
            <p className="mt-1 text-sm text-navy/70">
              {prepared.rows.length} rows used
              {summary.yearFromData ? ". The financial year was taken from the invoice dates." : "."} Months go by invoice
              date.
            </p>
          </div>
          <button type="button" onClick={download} disabled={downloading || !summary.tieOut.ok} className={BTN}>
            {downloading ? "Preparing…" : "Download Excel report"}
          </button>
        </div>

        <div
          className={`mt-4 rounded-lg px-4 py-3 text-sm ${
            summary.tieOut.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
          }`}
        >
          {summary.tieOut.ok
            ? "Tie-out passed: the rate-wise, month-wise and rate-by-month totals all agree to the paisa."
            : `Tie-out FAILED. Do not use these figures. ${summary.tieOut.differences.join("; ")}`}
        </div>
        {prepared.counts.review > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {prepared.counts.review} item{prepared.counts.review === 1 ? "" : "s"} in the file are marked Review above.
            They are included in these figures. The report lists them on its Data checks sheet.
          </p>
        )}
        {summary.negative.rows > 0 && (
          <p className="mt-3 text-sm text-navy/70">
            {summary.negative.rows} credit note or negative row{summary.negative.rows === 1 ? "" : "s"} reduce the
            totals by ₹{money(Math.abs(summary.negative.taxable))} of taxable value.
          </p>
        )}
        {summary.derivedTaxRows > 0 && (
          <p className="mt-3 text-sm text-navy/70">Tax was worked out from the rate for {summary.derivedTaxRows} rows.</p>
        )}
        {summary.unsplitRows.length > 0 && (
          <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {summary.unsplitRows.length} rows have no place of supply or GSTIN, so their tax could not be split and is not
            included. Source rows: {summary.unsplitRows.slice(0, 15).join(", ")}
            {summary.unsplitRows.length > 15 ? " …" : ""}
          </p>
        )}

        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            ["Taxable value", t.taxable],
            ["IGST", t.igst],
            ["CGST + SGST", t.cgst + t.sgst],
            ["Cess", t.cess],
            ["Total tax", t.tax],
          ].map(([label, v]) => (
            <div key={label as string} className="rounded-xl border border-navy/10 p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-navy/60">{label as string}</dt>
              <dd className="mt-1 font-serif text-xl tabular-nums text-navy">₹ {money(v as number)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className={CARD}>
        <h2 className="font-serif text-lg text-navy">By GST rate</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
              <tr>
                <th className="py-1 pr-3">Rate</th>
                {HEAD.map((h) => (
                  <th key={h} className="py-1 pr-3 text-right">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.rates.map((r) => (
                <Row key={r.key} label={r.standard || r.rate === null ? r.label : `${r.label} (non-standard)`} b={r} />
              ))}
              <Row label="Total" b={t} bold />
            </tbody>
          </table>
        </div>
      </div>

      <div className={CARD}>
        <h2 className="font-serif text-lg text-navy">By month</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
              <tr>
                <th className="py-1 pr-3">Month</th>
                {HEAD.map((h) => (
                  <th key={h} className="py-1 pr-3 text-right">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.months.map((m) => (
                <Row key={m.key} label={m.label} b={m} muted={m.rows === 0} />
              ))}
              <Row label="Total" b={t} bold />
            </tbody>
          </table>
        </div>
      </div>

      <div className={CARD}>
        <h2 className="font-serif text-lg text-navy">Taxable value by rate and month</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
              <tr>
                <th className="py-1 pr-3">Rate</th>
                {summary.months.map((m) => (
                  <th key={m.key} className="py-1 pr-3 text-right whitespace-nowrap">{m.label}</th>
                ))}
                <th className="py-1 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {summary.rates.map((r) => (
                <tr key={r.key} className="border-t border-navy/5">
                  <td className="py-1.5 pr-3">{r.label}</td>
                  {summary.months.map((m) => {
                    const c = summary.matrix[r.key]?.[m.key];
                    return (
                      <td key={m.key} className="py-1.5 pr-3 text-right tabular-nums">
                        {c && c.rows > 0 ? money(c.taxable) : <span className="text-navy/25">–</span>}
                      </td>
                    );
                  })}
                  <td className="py-1.5 text-right font-semibold tabular-nums">{money(r.taxable)}</td>
                </tr>
              ))}
              <tr className="border-t border-navy/10 bg-mist/50 font-semibold">
                <td className="py-1.5 pr-3">Total</td>
                {summary.months.map((m) => (
                  <td key={m.key} className="py-1.5 pr-3 text-right tabular-nums">{money(m.taxable)}</td>
                ))}
                <td className="py-1.5 text-right tabular-nums">{money(t.taxable)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-navy/60">
          The Excel report also has the same grid for tax, and a Cleaned data sheet where every row shows its row number
          in your file.
        </p>
      </div>

      </>
      )}

      <details className={CARD}>
        <summary className="cursor-pointer font-serif text-lg text-navy">Full data check details</summary>
        <div className="mt-4 space-y-6">
          <DataCheckDetails prepared={prepared} />
        </div>
      </details>
    </>
  );
}

export default function RateSummaryTool({ staffName }: { staffName: string }) {
  return (
    <FileWorkbench tool="rate-wise-summary" kinds={["sales", "gstr1"]} defaultKind="sales">
      {(ctx) =>
        ctx.prepared.ready ? (
          <Results ctx={ctx} staffName={staffName} />
        ) : (
          <div className={`${CARD} text-sm text-navy/80`}>
            The summary will appear here once the items marked <strong>Must fix</strong> above are corrected in the
            source file and the file is loaded again.
          </div>
        )
      }
    </FileWorkbench>
  );
}
