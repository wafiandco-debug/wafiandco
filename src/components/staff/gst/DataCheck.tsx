"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { formatIsoDate } from "@/lib/gst/dates";
import { FIELDS, KIND_LABELS, requiredFields } from "@/lib/gst/fields";
import { guessMapping } from "@/lib/gst/mapping";
import { formatRupees } from "@/lib/gst/numbers";
import { prepareTable } from "@/lib/gst/prepare";
import { readWorkbookFile, UnsupportedFileError } from "@/lib/gst/readWorkbook";
import { columnLetter, rankSheets } from "@/lib/gst/table";
import type { ColumnMapping, FieldKey, FileKind, RawWorkbook, Severity } from "@/lib/gst/types";

const SEVERITY_STYLE: Record<Severity, { label: string; chip: string; ring: string }> = {
  must: { label: "Must fix", chip: "bg-red-100 text-red-700", ring: "border-red-200" },
  review: { label: "Review", chip: "bg-amber-100 text-amber-800", ring: "border-amber-200" },
  info: { label: "Information", chip: "bg-sky-100 text-sky-800", ring: "border-sky-200" },
};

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

function financialYears(): number[] {
  const now = new Date();
  const current = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return [current, current - 1, current - 2, current - 3];
}

export default function DataCheck() {
  const [kind, setKind] = useState<FileKind>("gstr2b");
  const [fy, setFy] = useState<number | undefined>(undefined);
  const [workbook, setWorkbook] = useState<RawWorkbook | null>(null);
  const [sheetChoice, setSheetChoice] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<{ key: string; mapping: ColumnMapping } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const candidates = useMemo(() => (workbook ? rankSheets(workbook, kind) : []), [workbook, kind]);
  const chosen = useMemo(
    () => candidates.find((c) => c.sheet.name === sheetChoice) ?? candidates[0] ?? null,
    [candidates, sheetChoice],
  );
  const mappingKey = chosen ? `${workbook?.fileName}|${chosen.sheet.name}|${kind}` : "";
  const guessed = useMemo(() => (chosen ? guessMapping(chosen.table.headers) : {}), [chosen]);
  const mapping: ColumnMapping = overrides?.key === mappingKey ? overrides.mapping : guessed;

  const prepared = useMemo(
    () => (chosen ? prepareTable(chosen.sheet, chosen.table, mapping, { kind, financialYear: fy }) : null),
    [chosen, mapping, kind, fy],
  );

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setLoading(true);
    setOverrides(null);
    setSheetChoice(null);
    try {
      const wb = await readWorkbookFile(file);
      setWorkbook(wb);
      // A bare note of use. No file name, client or figure is sent.
      fetch("/api/staff/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "data-check", event: "file_checked" }),
      }).catch(() => {});
    } catch (err) {
      setWorkbook(null);
      setError(err instanceof UnsupportedFileError ? err.message : "This file could not be read. Check that it opens in Excel.");
    } finally {
      setLoading(false);
    }
  }

  function setColumns(field: FieldKey, cols: number[]) {
    const next: ColumnMapping = { ...mapping, [field]: cols };
    if (cols.length === 0) delete next[field];
    setOverrides({ key: mappingKey, mapping: next });
  }

  const needed = new Set<FieldKey>(requiredFields(kind));
  const sortedFields = [...FIELDS].sort((a, b) => Number(needed.has(b.key)) - Number(needed.has(a.key)));
  const taxFields: FieldKey[] = ["igst", "cgst", "sgst"];

  return (
    <div className="space-y-6">
      <div className={CARD}>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="text-sm font-medium text-navy">
            What kind of file is it?
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as FileKind);
                setSheetChoice(null);
              }}
              className={INPUT}
            >
              {(Object.keys(KIND_LABELS) as FileKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-navy">
            Financial year (optional)
            <select
              value={fy ?? ""}
              onChange={(e) => setFy(e.target.value ? Number(e.target.value) : undefined)}
              className={INPUT}
            >
              <option value="">Do not check dates</option>
              {financialYears().map((y) => (
                <option key={y} value={y}>
                  {y}-{String(y + 1).slice(2)}
                </option>
              ))}
            </select>
          </label>
          <div className="text-sm font-medium text-navy">
            Choose the file
            <label className={`${BTN_QUIET} mt-1.5 block cursor-pointer text-center`}>
              {loading ? "Reading…" : workbook ? "Choose a different file" : "Choose Excel or CSV file"}
              <input type="file" accept=".xlsx,.xlsm,.csv" onChange={onFile} className="sr-only" disabled={loading} />
            </label>
          </div>
        </div>
        <p className="mt-4 text-xs text-navy/60">
          The file is read on this computer. It is not uploaded, and nothing from it is stored. Old .xls files must be
          saved as .xlsx first.
        </p>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      </div>

      {workbook && !chosen && (
        <div className={`${CARD} text-sm text-navy/80`}>
          No table of invoices was found in <strong>{workbook.fileName}</strong>. Check that you chose the right kind of
          file, and that the sheet has column headings such as Invoice Number, Invoice Date and Taxable Value.
        </div>
      )}

      {workbook && chosen && prepared && (
        <>
          <div className={CARD}>
            <h2 className="font-serif text-lg text-navy">{workbook.fileName}</h2>
            <p className="mt-1 text-sm text-navy/70">
              Table found on sheet <strong>{chosen.sheet.name}</strong>: headings on row{" "}
              {chosen.table.headerRows.length > 1
                ? `${chosen.table.headerRows[0]}–${chosen.table.headerRows[chosen.table.headerRows.length - 1]}`
                : chosen.table.headerRows[0]}
              , data from row {chosen.table.firstDataRow}.
            </p>
            {candidates.length > 1 && (
              <label className="mt-3 block max-w-sm text-sm font-medium text-navy">
                Use a different sheet
                <select value={chosen.sheet.name} onChange={(e) => setSheetChoice(e.target.value)} className={INPUT}>
                  {candidates.map((c) => (
                    <option key={c.sheet.name} value={c.sheet.name}>
                      {c.sheet.name}
                      {c.sheet.hidden ? " (hidden)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {chosen.sheet.truncated && (
              <p className="mt-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
                This sheet is very long. Only the first rows were read, so totals will be incomplete.
              </p>
            )}
          </div>

          <div className={CARD}>
            <h2 className="font-serif text-lg text-navy">Step 1: Confirm the columns</h2>
            <p className="mt-1 text-sm text-navy/70">
              The tool guessed which column is which from the headings. Correct anything that looks wrong. Where an
              accounts export has a column for each sales or purchase ledger, add them all under the same name.
            </p>
            <div className="mt-4 divide-y divide-navy/10">
              {sortedFields.map((f) => {
                const isNeeded = needed.has(f.key) || (taxFields.includes(f.key) && prepared.missingColumns.some((m) => /Tax amounts/.test(m)));
                const cols = mapping[f.key] ?? [];
                const options = chosen.table.headers.map((h, i) => ({ i, text: `${columnLetter(i)}: ${h || "(no heading)"}` }));
                return (
                  <div key={f.key} className="grid gap-2 py-3 md:grid-cols-[14rem_1fr]">
                    <div>
                      <p className="text-sm font-medium text-navy">
                        {f.label}
                        {isNeeded && <span className="ml-1 text-xs font-normal text-red-600">needed</span>}
                      </p>
                      <p className="text-xs text-navy/50">{f.help}</p>
                    </div>
                    <div className="flex flex-wrap items-start gap-2">
                      {cols.map((c, idx) => (
                        <span key={c} className="flex items-center gap-1 rounded-lg bg-mist px-3 py-1.5 text-sm text-navy">
                          {options[c]?.text ?? `Column ${columnLetter(c)}`}
                          <button
                            type="button"
                            aria-label={`Remove ${options[c]?.text}`}
                            className="ml-1 text-navy/50 hover:text-red-600"
                            onClick={() => setColumns(f.key, cols.filter((_, j) => j !== idx))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      {(f.multi || cols.length === 0) && (
                        <select
                          aria-label={`Add a column for ${f.label}`}
                          value=""
                          onChange={(e) => {
                            if (e.target.value === "") return;
                            setColumns(f.key, [...cols, Number(e.target.value)].sort((a, b) => a - b));
                          }}
                          className="rounded-lg border border-navy/20 px-3 py-1.5 text-sm text-navy"
                        >
                          <option value="">{cols.length ? "+ add another column" : "— not in this file —"}</option>
                          {options
                            .filter((o) => !cols.includes(o.i))
                            .map((o) => (
                              <option key={o.i} value={o.i}>
                                {o.text}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={CARD}>
            <h2 className="font-serif text-lg text-navy">Step 2: Data check</h2>
            {prepared.missingColumns.length > 0 ? (
              <p className="mt-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Choose these columns first: <strong>{prepared.missingColumns.join(", ")}</strong>.
              </p>
            ) : (
              <>
                <div
                  className={`mt-3 rounded-lg px-4 py-3 text-sm ${
                    prepared.counts.must > 0
                      ? "bg-red-50 text-red-700"
                      : prepared.counts.review > 0
                        ? "bg-amber-50 text-amber-800"
                        : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {prepared.counts.must > 0
                    ? `Not ready: ${prepared.counts.must} item${prepared.counts.must === 1 ? "" : "s"} must be fixed in the source file before reconciling. Correct them and load the file again.`
                    : prepared.counts.review > 0
                      ? `Ready to reconcile. ${prepared.counts.review} item${prepared.counts.review === 1 ? "" : "s"} to review first.`
                      : "Ready to reconcile. No problems found."}
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {(["must", "review", "info"] as Severity[]).map((s) => (
                    <div key={s} className={`rounded-xl border ${SEVERITY_STYLE[s].ring} p-4`}>
                      <p className="text-2xl font-serif text-navy">{prepared.counts[s]}</p>
                      <p className="text-xs font-medium uppercase tracking-wide text-navy/60">{SEVERITY_STYLE[s].label}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-5 space-y-3">
                  {prepared.issues.map((g) => (
                    <details key={g.code} className={`rounded-xl border ${SEVERITY_STYLE[g.severity].ring} p-4`}>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm font-medium text-navy">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs ${SEVERITY_STYLE[g.severity].chip}`}>
                          {SEVERITY_STYLE[g.severity].label}
                        </span>
                        {g.title}
                        <span className="text-navy/50">({g.rows.length})</span>
                      </summary>
                      <p className="mt-3 text-sm text-navy/80">{g.explain}</p>
                      <p className="mt-1 text-sm text-navy/80">
                        <strong>What to do:</strong> {g.action}
                      </p>
                      <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto text-sm text-navy/80">
                        {g.rows.slice(0, 100).map((r, i) => (
                          <li key={i}>
                            Row {r.row}
                            {r.detail ? <span className="text-navy/60"> — {r.detail}</span> : null}
                          </li>
                        ))}
                        {g.rows.length > 100 && <li className="text-navy/50">…and {g.rows.length - 100} more</li>}
                      </ul>
                    </details>
                  ))}
                </div>
              </>
            )}
          </div>

          {prepared.missingColumns.length === 0 && (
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
                      <tr><th className="py-1 pr-4">Total of rows used</th><th className="py-1 pr-4 text-right">₹</th>{prepared.controls.sourceTotal && <th className="py-1 text-right">File's own total row ₹</th>}</tr>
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
                    <p className="mt-3 text-sm text-emerald-700">The file's own total agrees with the rows used.</p>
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
          )}
        </>
      )}
    </div>
  );
}
