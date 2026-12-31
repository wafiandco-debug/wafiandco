"use client";

import { useState, type ChangeEvent } from "react";
import { BTN, BTN_QUIET, CARD } from "@/components/staff/ui";
import { call } from "@/components/staff/tasks/api";
import { readWorkbookFile } from "@/lib/gst/readWorkbook";
import {
  DSC_BATCH,
  DSC_MAX_ROWS,
  checkDscRows,
  parseDscSheets,
  type CheckedDsc,
  type DscRecord,
} from "@/lib/dsc/rules";
import { formatDate } from "@/lib/tasks/rules";
import { downloadRegister } from "./download";
import SimilarPopup from "./SimilarPopup";

type Result = { added: number; updated: number; problems: { row: number; problem: string }[] };

// The file is read here in the browser. Only the register's own columns are
// sent; anything else in it, such as PAN or phone numbers, stays on this computer.
export default function DscUpload({
  records,
  today,
  onClose,
  onUploaded,
}: {
  records: DscRecord[];
  today: string;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [checked, setChecked] = useState<CheckedDsc[] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<Result | null>(null);
  const [asking, setAsking] = useState(false);

  const rows = checked ?? [];
  const good = rows.filter((r) => r.fields);
  const fresh = good.filter((r) => !r.existingId).length;
  const wrong = rows.length - good.length;
  const alike = good.filter((r) => r.similar);

  async function chooseFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setDone(null);
    setChecked(null);
    setBusy("Checking the file…");
    try {
      const book = await readWorkbookFile(file);
      const parsed = parseDscSheets(book.sheets.filter((s) => !s.hidden));
      if (parsed.noHeader) throw new Error("The headings weren't found. A Party Name column and an Expiry Date column are needed.");
      if (book.sheets.some((s) => s.truncated) || parsed.rows.length > DSC_MAX_ROWS) {
        throw new Error(`Upload at most ${DSC_MAX_ROWS} rows at a time.`);
      }
      if (!parsed.rows.length) throw new Error("There are no rows under the headings.");
      if (parsed.order === "mixed") throw new Error("Some dates have the day first and others the month first. Make them all DD-MM-YYYY.");
      const { clients } = await call<{ clients: { code: string; name: string }[] }>("/api/staff/dsc?clients=1&all=1");
      setNote(
        parsed.order === "month-first"
          ? "Dates in this file are month first (12/19/2027 is 19 Dec 2027)."
          : parsed.order === "unsure"
            ? "Dates are read as day first. Check the expiry dates below."
            : ""
      );
      setChecked(checkDscRows(parsed.rows, { clients, records, today }));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy("");
  }

  async function upload() {
    const send = good.map((r) => r.input);
    const total: Result = { added: 0, updated: 0, problems: [] };
    setError("");
    try {
      for (let i = 0; i < send.length; i += DSC_BATCH) {
        setBusy(`Uploading ${i + 1} to ${Math.min(i + DSC_BATCH, send.length)} of ${send.length}…`);
        const res = await call<Result>("/api/staff/dsc", "POST", { action: "import", rows: send.slice(i, i + DSC_BATCH) });
        total.added += res.added;
        total.updated += res.updated;
        total.problems.push(...res.problems);
      }
      setDone(total);
      setChecked(null);
    } catch (err) {
      setError(`${(err as Error).message} Upload the same file again to finish.`);
      setChecked(null);
    }
    setBusy("");
    onUploaded();
  }

  return (
    <section className={`${CARD} staff-appear`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-lg text-navy">Bulk upload</h2>
          <p className="mt-1 max-w-2xl text-sm text-navy/70">
            One DSC per row, with at least Party Name. Entity Name must be in your client list, or None. DSC numbers are
            given automatically. A DSC already in the register has its details filled in, but stays IN or OUT as
            recorded here.
          </p>
        </div>
        <button type="button" className={BTN_QUIET} onClick={onClose} disabled={Boolean(busy)}>
          Close
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className={BTN_QUIET} onClick={() => downloadRegister([], "DSC_upload_template.xlsx", {})} disabled={Boolean(busy)}>
          Download template
        </button>
        <label className={`${BTN} cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
          Choose file
          <input type="file" accept=".xlsx,.csv" onChange={chooseFile} disabled={Boolean(busy)} className="sr-only" />
        </label>
        <span role="status" className="text-sm text-navy/60">
          {busy}
        </span>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      {done && (
        <div className="mt-4">
          <p className="text-sm font-medium text-emerald-700">
            {done.added} added, {done.updated} updated.
          </p>
          {done.problems.length > 0 && (
            <ul className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {done.problems.map((p) => (
                <li key={p.row}>
                  Row {p.row}: {p.problem}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {checked && (
        <div className="mt-5">
          <div className="flex flex-wrap gap-2 text-xs font-medium">
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-700">{fresh} new</span>
            {good.length > fresh && <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">{good.length - fresh} already registered</span>}
            {wrong > 0 && <span className="rounded-full bg-red-100 px-3 py-1 text-red-700">{wrong} with errors</span>}
          </div>
          {note && <p className="mt-2 text-sm text-navy/70">{note}</p>}
          <ul className="mt-3 max-h-[26rem] space-y-2 overflow-y-auto pr-1">
            {rows.map((r) => (
              <li
                key={r.input.row}
                className={`rounded-xl border border-l-4 border-navy/10 px-4 py-3 text-sm ${
                  r.errors.length ? "border-l-red-500" : r.warnings.length ? "border-l-amber-500" : "border-l-emerald-500"
                }`}
              >
                <p className="break-words font-medium text-navy">
                  <span className="mr-2 text-xs font-normal text-navy/50">Row {r.input.row}</span>
                  {r.fields ? `${r.fields.entityName || "None"} · ` : ""}
                  {r.input.partyName || "(no name)"}
                </p>
                {r.fields && (
                  <p className="break-words text-navy/60">
                    {[
                      r.fields.dscNo || "New number",
                      r.fields.entityCode,
                      r.existingId ? "" : r.fields.status,
                      r.fields.expiryDate ? `Expires ${formatDate(r.fields.expiryDate)}` : "",
                      r.fields.pin ? "PIN included" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {r.errors.map((m) => (
                  <p key={m} className="mt-1 break-words text-red-600">✕ {m}</p>
                ))}
                {r.warnings.map((m) => (
                  <p key={m} className="mt-1 break-words text-amber-700">! {m}</p>
                ))}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={BTN} disabled={Boolean(busy) || !good.length} onClick={() => (alike.length ? setAsking(true) : upload())}>
              {good.length ? `Upload ${good.length} row${good.length === 1 ? "" : "s"}` : "Nothing to upload"}
            </button>
            <button type="button" className={BTN_QUIET} disabled={Boolean(busy)} onClick={() => setChecked(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {asking && (
        <SimilarPopup
          title="Similar names found"
          confirmLabel="Upload anyway"
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            upload();
          }}
        >
          <p>
            {alike.length} new row{alike.length === 1 ? " has a name" : "s have names"} close to one already there. Check they are not
            the same DSC.
          </p>
          <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto">
            {alike.map((r) => (
              <li key={r.input.row} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
                <span className="block break-words font-medium">
                  Row {r.input.row}: {r.input.partyName}
                </span>
                {r.warnings
                  .filter((w) => w.startsWith("Similar name"))
                  .map((w) => (
                    <span key={w} className="block break-words text-xs text-navy/60">
                      {w}
                    </span>
                  ))}
              </li>
            ))}
          </ul>
        </SimilarPopup>
      )}
    </section>
  );
}
