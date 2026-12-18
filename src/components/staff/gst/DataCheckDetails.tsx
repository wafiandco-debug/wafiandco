"use client";

import { CARD } from "@/components/staff/ui";
import { formatIsoDate } from "@/lib/gst/dates";
import { formatRupees } from "@/lib/gst/numbers";
import type { PreparedTable } from "@/lib/gst/types";

const CHANGE_LABELS: Record<string, string> = {
  "gstin-cleaned": "GSTINs tidied (capitals, spaces and dashes removed)",
  "invoice-no-cleaned": "Invoice numbers tidied (extra spaces removed)",
  "date-converted": "Dates converted to one format",
  "amount-converted": "Amounts converted from text to numbers",
  "text-cleaned": "Names tidied",
};

const REASON_LABELS: Record<string, string> = {
  total: "Total or sub-total rows",
  "repeated-header": "Repeated column headings",
  note: "Headings or notes (for example a month name)",
  "no-data": "Rows with no invoice number and no amounts",
};

const money = (paise: number) => formatRupees(paise);

/** Control totals, changes made, rows set aside and the cleaned table. Shared by every GST tool. */
export default function DataCheckDetails({ prepared }: { prepared: PreparedTable }) {
  return (
    <>
          <div className={CARD}>
            <h2 className="font-serif text-lg text-navy">Control totals</h2>
            <p className="mt-1 text-sm text-navy/70">
              These let you check that nothing was lost: every row below the headings is either used or set aside.
            </p>
            <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
              <div className="flex justify-between"><dt className="text-navy/60">Rows read</dt><dd>{prepared.controls.rowsRead}</dd></div>
              <div className="flex justify-between"><dt className="text-navy/60">Rows used</dt><dd className="font-medium">{prepared.controls.rowsUsed}</dd></div>
              {(Object.keys(REASON_LABELS) as (keyof typeof REASON_LABELS)[]).map((r) => (
                <div key={r} className="flex justify-between">
                  <dt className="text-navy/60">Set aside: {REASON_LABELS[r].toLowerCase()}</dt>
                  <dd>{prepared.controls.excluded[r as keyof typeof prepared.controls.excluded]}</dd>
                </div>
              ))}
              <div className="flex justify-between"><dt className="text-navy/60">Blank rows skipped</dt><dd>{prepared.controls.blankRows}</dd></div>
            </dl>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
                  <tr><th className="py-1 pr-4">Total of rows used</th><th className="py-1 pr-4 text-right">₹</th>{prepared.controls.sourceTotal && <th className="py-1 text-right">File&apos;s own total row ₹</th>}</tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["taxable", "Taxable value"],
                      ["igst", "IGST"],
                      ["cgst", "CGST"],
                      ["sgst", "SGST / UTGST"],
                      ["cess", "Cess"],
                      ["invoiceValue", "Invoice value"],
                    ] as const
                  ).map(([k, label]) => {
                    const theirs = prepared.controls.sourceTotal?.totals[k];
                    const differs = theirs !== undefined && Math.abs(theirs - prepared.controls.used[k]) > 100;
                    return (
                      <tr key={k} className="border-t border-navy/5">
                        <td className="py-1.5 pr-4">{label}</td>
                        <td className="py-1.5 pr-4 text-right tabular-nums">{money(prepared.controls.used[k])}</td>
                        {prepared.controls.sourceTotal && (
                          <td className={`py-1.5 text-right tabular-nums ${differs ? "font-semibold text-red-600" : ""}`}>
                            {theirs === undefined ? "—" : money(theirs)}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {prepared.controls.totalsAgree === true && (
                <p className="mt-3 text-sm text-emerald-700">The file&apos;s own total agrees with the rows used.</p>
              )}
              {prepared.controls.totalsAgree === null && (
                <p className="mt-3 text-sm text-navy/60">This file has no total row to compare with.</p>
              )}
            </div>
          </div>

          <div className={CARD}>
            <h2 className="font-serif text-lg text-navy">What the tool changed and set aside</h2>
            <ul className="mt-3 space-y-1 text-sm text-navy/80">
              {Object.entries(prepared.changeCounts)
                .filter(([, n]) => n > 0)
                .map(([k, n]) => (
                  <li key={k}>
                    {n} — {CHANGE_LABELS[k]}
                  </li>
                ))}
              {Object.values(prepared.changeCounts).every((n) => n === 0) && <li>Nothing needed changing.</li>}
            </ul>
            {prepared.changes.length > 0 && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-navy">Show each change (up to {prepared.changes.length})</summary>
                <div className="mt-3 max-h-72 overflow-auto">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
                      <tr><th className="py-1 pr-3">Row</th><th className="py-1 pr-3">Field</th><th className="py-1 pr-3">Was</th><th className="py-1">Now</th></tr>
                    </thead>
                    <tbody>
                      {prepared.changes.map((c, i) => (
                        <tr key={i} className="border-t border-navy/5">
                          <td className="py-1 pr-3">{c.row}</td>
                          <td className="py-1 pr-3">{c.field}</td>
                          <td className="py-1 pr-3 text-navy/60">{c.from}</td>
                          <td className="py-1">{c.to}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
            {prepared.excluded.length > 0 && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-navy">Show rows set aside ({prepared.excluded.length})</summary>
                <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto text-sm text-navy/80">
                  {prepared.excluded.map((r, i) => (
                    <li key={i}>
                      Row {r.row} — {REASON_LABELS[r.reason]}
                      <span className="text-navy/50"> — {r.preview}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          <div className={CARD}>
            <h2 className="font-serif text-lg text-navy">Cleaned table (sorted by date)</h2>
            <p className="mt-1 text-sm text-navy/70">
              First {Math.min(prepared.rows.length, 25)} of {prepared.rows.length} rows. “Source row” is the row in your
              file, so every figure can be traced back.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
                  <tr>
                    <th className="py-1 pr-3">Source row</th><th className="py-1 pr-3">Date</th><th className="py-1 pr-3">Invoice no.</th>
                    <th className="py-1 pr-3">GSTIN</th><th className="py-1 pr-3">Party</th>
                    <th className="py-1 pr-3 text-right">Taxable</th><th className="py-1 pr-3 text-right">IGST</th>
                    <th className="py-1 pr-3 text-right">CGST</th><th className="py-1 pr-3 text-right">SGST</th>
                    <th className="py-1 text-right">Invoice value</th>
                  </tr>
                </thead>
                <tbody>
                  {prepared.rows.slice(0, 25).map((r) => (
                    <tr key={r.srcRow} className="border-t border-navy/5">
                      <td className="py-1.5 pr-3 text-navy/60">{r.srcRow}</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{formatIsoDate(r.date)}</td>
                      <td className="py-1.5 pr-3">{r.invoiceNo}</td>
                      <td className="py-1.5 pr-3 font-mono text-xs">{r.gstin}</td>
                      <td className="py-1.5 pr-3">{r.partyName}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{money(r.taxable)}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{money(r.igst)}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{money(r.cgst)}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{money(r.sgst)}</td>
                      <td className="py-1.5 text-right tabular-nums">{r.invoiceValue === null ? "—" : money(r.invoiceValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
    </>
  );
}
