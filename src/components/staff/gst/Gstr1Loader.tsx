"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import ColumnEditor from "@/components/staff/gst/ColumnEditor";
import IssueList from "@/components/staff/gst/IssueList";
import { BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { FIELDS } from "@/lib/gst/fields";
import { BY_DATE, SECTION_LABELS, guessReturnMonth, monthLabel, prepareGstr1Sheet, readGstr1Sheets, type Gstr1Part, type Gstr1Section, type Gstr1Sheet } from "@/lib/gst/outputRecon";
import { readWorkbookFile, UnsupportedFileError } from "@/lib/gst/readWorkbook";
import { cellText, columnLetter } from "@/lib/gst/table";
import type { ColumnMapping, FieldKey } from "@/lib/gst/types";

interface LoadedFile {
  id: number;
  name: string;
  sheets: Gstr1Sheet[];
  sections: Record<string, Gstr1Section>;
  mappings: Record<string, ColumnMapping>;
  /** Null until the staff member chooses; the guess is used until then. */
  month: string | null;
}

/** The months offered for a return: this month back five years. */
function monthOptions(): string[] {
  const now = new Date();
  return Array.from({ length: 60 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
}

const hasData = (s: Gstr1Sheet) => s.sheet.rows.slice(s.table.firstDataRow - 1).some((row) => row.some((c) => cellText(c) !== ""));

function analyse(file: LoadedFile) {
  const sheets = file.sheets.map((s) => {
    const section = file.sections[s.sheet.name] ?? s.section;
    const empty = !hasData(s);
    const done = section === "skip" || empty ? null : prepareGstr1Sheet(s, section, file.mappings[s.sheet.name]);
    return { s, section, empty, done };
  });
  const guess = guessReturnMonth(sheets.flatMap((x) => (x.done ? [x.done.prepared] : [])));
  return { file, sheets, month: file.month ?? guess };
}

interface Props {
  /** The parts to reconcile, or null while something still needs attention. */
  onReady: (parts: Gstr1Part[] | null) => void;
}

/** Loads one or more GSTR-1 files in the browser and says what each sheet is. */
export default function Gstr1Loader({ onReady }: Props) {
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const nextId = useRef(1);
  const months = useMemo(() => monthOptions(), []);
  const analysed = useMemo(() => files.map(analyse), [files]);

  const { parts, waiting } = useMemo(() => {
    const parts: Gstr1Part[] = [];
    const waiting: string[] = [];
    for (const a of analysed) {
      const included = a.sheets.filter((x) => x.done);
      if (!included.length) waiting.push(`${a.file.name}: no sheet with invoices is included.`);
      else if (!a.month) waiting.push(`${a.file.name}: choose the return month.`);
      for (const x of included) {
        const { prepared, mapping, hasTaxColumns } = x.done!;
        if (prepared.missingColumns.length) waiting.push(`${a.file.name}, sheet ${x.s.sheet.name}: choose the columns for ${prepared.missingColumns.join(", ")}.`);
        else if (!prepared.ready) waiting.push(`${a.file.name}, sheet ${x.s.sheet.name}: ${prepared.counts.must} item(s) must be fixed.`);
        parts.push({
          fileName: a.file.name,
          sheetName: x.s.sheet.name,
          section: x.section as Gstr1Part["section"],
          month: a.month,
          hasTaxColumns,
          prepared,
          columnsUsed: FIELDS.filter((f) => mapping[f.key]?.length).map(
            (f) => `${f.label}  ←  ${mapping[f.key]!.map((c) => `${columnLetter(c)}: ${x.s.table.headers[c] || "(no heading)"}`).join(" + ")}`,
          ),
        });
      }
    }
    return { parts, waiting };
  }, [analysed]);

  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });
  useEffect(() => {
    onReadyRef.current(parts.length && !waiting.length ? parts : null);
  }, [parts, waiting]);

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!chosen.length) return;
    setError("");
    setLoading(true);
    const problems: string[] = [];
    const added: LoadedFile[] = [];
    const names = new Set(files.map((f) => f.name));
    for (const file of chosen) {
      if (names.has(file.name)) {
        problems.push(`${file.name} is already loaded, so it was not added again.`);
        continue;
      }
      try {
        const sheets = readGstr1Sheets(await readWorkbookFile(file));
        if (!sheets.length) {
          problems.push(`${file.name}: no table of invoices was found.`);
          continue;
        }
        names.add(file.name);
        added.push({ id: nextId.current++, name: file.name, sheets, sections: {}, mappings: {}, month: null });
        // A bare note of use. No file name, client or figure is sent.
        fetch("/api/staff/activity", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tool: "output-reconciliation", event: "file_checked" }),
        }).catch(() => {});
      } catch (err) {
        problems.push(`${file.name}: ${err instanceof UnsupportedFileError ? err.message : "could not be read. Check that it opens in Excel."}`);
      }
    }
    setFiles((current) => [...current, ...added]);
    setError(problems.join(" "));
    setLoading(false);
  }

  const update = (id: number, change: (f: LoadedFile) => LoadedFile) => setFiles((current) => current.map((f) => (f.id === id ? change(f) : f)));

  const monthCounts = new Map<string, number>();
  for (const a of analysed) if (a.month && a.month !== BY_DATE) monthCounts.set(a.month, (monthCounts.get(a.month) ?? 0) + 1);
  const repeated = [...monthCounts].filter(([, n]) => n > 1).map(([m]) => monthLabel(m));

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <p className="text-sm text-navy/80">
          Add the GSTR-1 Excel file for each month you are reconciling. You can choose several at once. The files are read on
          this computer and are not uploaded.
        </p>
        <label className={`${BTN_QUIET} mt-3 inline-block cursor-pointer`}>
          {loading ? "Reading…" : files.length ? "Add more GSTR-1 files" : "Choose GSTR-1 files"}
          <input type="file" accept=".xlsx,.xlsm,.csv" multiple onChange={onFiles} className="sr-only" disabled={loading} />
        </label>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {repeated.length > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
            More than one file is set to {repeated.join(", ")}. If they hold the same invoices, the figures will be counted
            twice.
          </p>
        )}
      </div>

      {analysed.map((a) => (
        <div key={a.file.id} className={CARD}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className="min-w-0 break-all font-serif text-lg text-navy">{a.file.name}</h3>
            <button type="button" onClick={() => setFiles((c) => c.filter((f) => f.id !== a.file.id))} className={BTN_QUIET}>
              Remove
            </button>
          </div>
          <label className="mt-3 block max-w-xs text-sm font-medium text-navy">
            Return month of this file
            <select value={a.month} onChange={(e) => update(a.file.id, (f) => ({ ...f, month: e.target.value }))} className={INPUT}>
              <option value="">Choose the month</option>
              <option value={BY_DATE}>Several months: use each invoice date</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>

          <div className="mt-4 divide-y divide-navy/10">
            {a.sheets.map((x) => {
              const name = x.s.sheet.name;
              const p = x.done?.prepared;
              const chip =
                x.section === "skip"
                  ? ["bg-mist text-navy/60", "Not included"]
                  : x.empty
                    ? ["bg-mist text-navy/60", "No rows"]
                    : p!.missingColumns.length
                      ? ["bg-amber-100 text-amber-800", "Choose columns"]
                      : p!.counts.must
                        ? ["bg-red-100 text-red-700", `${p!.counts.must} to fix`]
                        : p!.counts.review
                          ? ["bg-amber-100 text-amber-800", `${p!.rows.length} rows, ${p!.counts.review} to review`]
                          : ["bg-emerald-100 text-emerald-700", `${p!.rows.length} row${p!.rows.length === 1 ? "" : "s"} ready`];
              return (
                <div key={name} className="py-3">
                  <div className="grid gap-2 md:grid-cols-[12rem_1fr_auto] md:items-center">
                    <p className="break-all text-sm font-medium text-navy">{name}</p>
                    <select
                      aria-label={`What sheet ${name} holds`}
                      value={x.section}
                      onChange={(e) => update(a.file.id, (f) => ({ ...f, sections: { ...f.sections, [name]: e.target.value as Gstr1Section } }))}
                      className="min-w-0 rounded-lg border border-navy/20 px-3 py-1.5 text-sm text-navy"
                    >
                      {(Object.keys(SECTION_LABELS) as Gstr1Section[]).map((k) => (
                        <option key={k} value={k}>
                          {SECTION_LABELS[k]}
                        </option>
                      ))}
                    </select>
                    <span className={`justify-self-start rounded-full px-2.5 py-0.5 text-xs font-medium ${chip[0]}`}>{chip[1]}</span>
                  </div>
                  {x.s.amendment && !x.empty && (
                    <p className="mt-2 text-xs text-amber-800">This is an amendment table. It is not included; check these changes by hand.</p>
                  )}
                  {x.done && (
                    <details className="mt-2" open={x.done.prepared.missingColumns.length > 0 || x.done.prepared.counts.must > 0}>
                      <summary className="cursor-pointer text-xs font-medium text-navy/60">Columns and data check</summary>
                      <ColumnEditor
                        headers={x.s.table.headers}
                        kind="gstr1"
                        mapping={x.done.mapping}
                        missing={x.done.prepared.missingColumns}
                        onChange={(field: FieldKey, cols: number[]) => {
                          const next: ColumnMapping = { ...x.done!.mapping, [field]: cols };
                          if (!cols.length) delete next[field];
                          update(a.file.id, (f) => ({ ...f, mappings: { ...f.mappings, [name]: next } }));
                        }}
                      />
                      <IssueList issues={x.done.prepared.issues} />
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {waiting.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {waiting.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
