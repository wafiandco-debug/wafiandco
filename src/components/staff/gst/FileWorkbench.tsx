"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import ColumnEditor from "@/components/staff/gst/ColumnEditor";
import IssueList, { SEVERITY_STYLE } from "@/components/staff/gst/IssueList";
import { BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { FIELDS, KIND_LABELS } from "@/lib/gst/fields";
import { guessMapping } from "@/lib/gst/mapping";
import { prepareTable } from "@/lib/gst/prepare";
import { readWorkbookFile, UnsupportedFileError } from "@/lib/gst/readWorkbook";
import { columnLetter, rankSheets } from "@/lib/gst/table";
import type { ColumnMapping, FieldKey, FileKind, PreparedTable, RawWorkbook, Severity } from "@/lib/gst/types";
import type { SheetCandidate } from "@/lib/gst/table";

function financialYears(): number[] {
  const now = new Date();
  const current = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return [current, current - 1, current - 2, current - 3];
}

export interface WorkbenchContext {
  kind: FileKind;
  /** Financial year chosen by the staff member, if any. */
  financialYear: number | undefined;
  fileName: string;
  chosen: SheetCandidate;
  mapping: ColumnMapping;
  prepared: PreparedTable;
  /** Plain-language lines describing which column was used for what. */
  columnsUsed: string[];
}

interface Props {
  /** Name recorded in the activity log. Must be one the server accepts. */
  tool: string;
  kinds: FileKind[];
  defaultKind: FileKind;
  /** Shown below the data check once the file is ready to use (no missing columns). */
  children?: (ctx: WorkbenchContext) => ReactNode;
  /** A row without a GSTIN need not have an invoice number. */
  numberOptionalWithoutGstin?: boolean;
  /** Called with the loaded file once it has no missing columns and no Must-fix items, and with null otherwise. */
  onReady?: (ctx: WorkbenchContext | null) => void;
}

/** Loads a file in the browser, finds the table, confirms the columns and runs the data check. */
export default function FileWorkbench({ tool, kinds, defaultKind, children, onReady, numberOptionalWithoutGstin }: Props) {
  const [kind, setKind] = useState<FileKind>(defaultKind);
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
    () => (chosen ? prepareTable(chosen.sheet, chosen.table, mapping, { kind, financialYear: fy, numberOptionalWithoutGstin }) : null),
    [chosen, mapping, kind, fy, numberOptionalWithoutGstin],
  );

  const columnsUsed = useMemo(
    () =>
      chosen
        ? FIELDS.filter((f) => mapping[f.key]?.length).map(
            (f) =>
              `${f.label}  ←  ${mapping[f.key]!.map((c) => `${columnLetter(c)}: ${chosen.table.headers[c] || "(no heading)"}`).join(" + ")}`,
          )
        : [],
    [chosen, mapping],
  );
  const ctx = useMemo<WorkbenchContext | null>(
    () =>
      workbook && chosen && prepared
        ? { kind, financialYear: fy, fileName: workbook.fileName, chosen, mapping, prepared, columnsUsed }
        : null,
    [workbook, chosen, prepared, kind, fy, mapping, columnsUsed],
  );
  const readyCtx = ctx && ctx.prepared.ready && ctx.prepared.missingColumns.length === 0 ? ctx : null;
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });
  useEffect(() => {
    onReadyRef.current?.(readyCtx);
  }, [readyCtx]);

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
        body: JSON.stringify({ tool, event: "file_checked" }),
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

  return (
    <div className="space-y-6">
      <div className={CARD}>
        <div className="grid gap-4 md:grid-cols-3">
          <label className={`text-sm font-medium text-navy ${kinds.length > 1 ? "" : "hidden"}`}>
            What kind of file is it?
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as FileKind);
                setSheetChoice(null);
              }}
              className={INPUT}
            >
              {kinds.map((k) => (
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
            <ColumnEditor headers={chosen.table.headers} kind={kind} mapping={mapping} missing={prepared.missingColumns} onChange={setColumns} />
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

                <IssueList issues={prepared.issues} />
              </>
            )}
          </div>

          {children && ctx && prepared.missingColumns.length === 0 && children(ctx)}
        </>
      )}
    </div>
  );
}
