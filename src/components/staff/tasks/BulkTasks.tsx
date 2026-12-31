"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { BTN, BTN_QUIET, CARD } from "@/components/staff/ui";
import { markSeen } from "@/components/staff/notifications/seen";
import { readWorkbookFile } from "@/lib/gst/readWorkbook";
import { writeXlsx } from "@/lib/gst/writeXlsx";
import type { BulkResult } from "@/lib/tasks/bulk";
import {
  BULK_BATCH,
  BULK_MAX_ROWS,
  bulkTemplate,
  checkBulkRows,
  parseBulkSheets,
  type BulkRow,
  type CheckedRow,
} from "@/lib/tasks/bulkRules";
import { formatDate, todayIST, type Board } from "@/lib/tasks/rules";
import { call } from "./api";

type ClientRow = { code: string; name: string };

const allClients = async () => (await call<{ clients: ClientRow[] }>("/api/staff/clients?all=1")).clients;

export default function BulkTasks({ board, onClose, onCreated }: { board: Board; onClose: () => void; onCreated: () => void }) {
  const [checked, setChecked] = useState<CheckedRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [duplicatesToo, setDuplicatesToo] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ made: number; schedules: number; left: BulkResult[] } | null>(null);

  const counts = useMemo(() => {
    const rows = checked ?? [];
    const wrong = rows.filter((r) => r.errors.length).length;
    const duplicates = rows.filter((r) => r.task && r.duplicate).length;
    return { wrong, duplicates, ready: rows.length - wrong - duplicates };
  }, [checked]);
  const toCreate = (checked ?? []).filter((r) => r.task && (duplicatesToo || !r.duplicate));
  const shown = (checked ?? []).filter((r) => !onlyProblems || r.errors.length || r.warnings.length);

  // Rows that only set up a schedule make no task yet, and the button says so.
  const later = toCreate.filter((r) => r.task!.repeat && !r.task!.repeat.createNow).length;
  const now = toCreate.length - later;
  const s = (n: number) => (n === 1 ? "" : "s");
  const action = !toCreate.length
    ? "Nothing to create"
    : !later
      ? `Create ${now} task${s(now)}`
      : !now
        ? `Set up ${later} repeating task${s(later)}`
        : `Create ${now} task${s(now)} and set up ${later} for later`;

  async function template() {
    setBusy("Preparing the template…");
    setError("");
    try {
      const bytes = writeXlsx(bulkTemplate({ ...board, clients: await allClients() }));
      const url = URL.createObjectURL(
        new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "Task_upload_template.xlsx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy("");
  }

  async function chooseFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setDone(null);
    setChecked(null);
    setOnlyProblems(false);
    setDuplicatesToo(false);
    setBusy("Checking the file…");
    try {
      const book = await readWorkbookFile(file);
      const parsed = parseBulkSheets(book.sheets.filter((s) => !s.hidden));
      if (parsed.noHeader) throw new Error("The headings weren't found. Use the template to lay the file out.");
      if (book.sheets.some((s) => s.truncated)) throw new Error("That file is too long to read. Split it into smaller files.");
      if (!parsed.rows.length) throw new Error("There are no tasks in the file. Fill in the first sheet of the template.");
      if (parsed.rows.length > BULK_MAX_ROWS) throw new Error(`Upload at most ${BULK_MAX_ROWS} tasks at a time.`);
      // Checked against what is saved now, not when the page was opened.
      const [clients, fresh] = await Promise.all([allClients(), call<Board>("/api/staff/tasks")]);
      setChecked(
        checkBulkRows(
          parsed.rows,
          {
            clients,
            people: fresh.people,
            groups: fresh.groups,
            presets: fresh.presets,
            openTasks: fresh.tasks.filter((t) => t.status === "open"),
            repeats: fresh.repeats,
          },
          todayIST()
        )
      );
      setFileName(file.name);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy("");
  }

  async function create() {
    const rows: BulkRow[] = toCreate.map((r) => r.input);
    const results: BulkResult[] = [];
    setError("");
    try {
      for (let i = 0; i < rows.length; i += BULK_BATCH) {
        setBusy(`Creating ${i + 1} to ${Math.min(i + BULK_BATCH, rows.length)} of ${rows.length}…`);
        const res = await call<{ results: BulkResult[] }>("/api/staff/tasks/bulk", "POST", {
          rows: rows.slice(i, i + BULK_BATCH),
          allowDuplicates: duplicatesToo,
        });
        results.push(...res.results);
      }
      setDone({
        made: results.filter((r) => r.id).length,
        schedules: results.filter((r) => r.repeats).length,
        left: results.filter((r) => r.problem),
      });
      setChecked(null);
    } catch (err) {
      setError(
        `${(err as Error).message} ${results.filter((r) => !r.problem).length} row(s) were saved before it stopped. ` +
          "Upload the same file again: the ones already made are left out."
      );
      setChecked(null);
    }
    const ids = results.flatMap((r) => (r.id ? [r.id] : []));
    if (ids.length) {
      // Tasks you gave yourself shouldn't pop up.
      const mine = new Set(toCreate.filter((r) => r.task!.assigneeId === board.me.id).map((r) => r.input.row));
      for (const r of results) if (r.id && mine.has(r.row)) markSeen(board.me.id, r.id);
      call("/api/staff/tasks/bulk", "POST", { action: "announce", ids }).catch(() => {});
    }
    if (results.some((r) => !r.problem)) onCreated();
    setBusy("");
  }

  return (
    <section className={`${CARD} staff-appear`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-lg text-navy">Bulk task upload</h2>
          <p className="mt-1 max-w-2xl text-sm text-navy/70">
            One task per row. Client ID and Assign To are needed, with a Task Title or a Checklist. Fill Repeat and Due
            Day for repeating work. Every row is checked against your saved clients, staff and checklists before
            anything is created.
          </p>
        </div>
        <button type="button" className={BTN_QUIET} onClick={onClose} disabled={Boolean(busy)}>
          Close
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className={BTN_QUIET} onClick={template} disabled={Boolean(busy)}>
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
            {done.made} task{done.made === 1 ? "" : "s"} created.
            {done.schedules > 0 && ` ${done.schedules} repeating schedule${done.schedules === 1 ? "" : "s"} set up.`}
          </p>
          {done.left.length > 0 && (
            <ul className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {done.left.map((r) => (
                <li key={r.row}>
                  Row {r.row}: {r.problem}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {checked && (
        <div className="mt-5">
          <p className="break-words text-sm text-navy/70">{fileName}</p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs font-medium">
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-700">{counts.ready} ready</span>
            {counts.wrong > 0 && <span className="rounded-full bg-red-100 px-3 py-1 text-red-700">{counts.wrong} with errors</span>}
            {counts.duplicates > 0 && (
              <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">{counts.duplicates} already there</span>
            )}
          </div>
          {counts.wrong > 0 && (
            <p className="mt-2 text-sm text-navy/70">
              Rows with errors won&apos;t be created. Correct them in the file and upload it again; tasks already made are
              left out.
            </p>
          )}
          {checked.some((r) => r.errors.length || r.warnings.length) && (
            <label className="mt-3 flex items-center gap-2 text-sm text-navy">
              <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} className="h-4 w-4 accent-saffron" />
              Show only rows that need a look
            </label>
          )}
          <ul className="mt-3 max-h-[28rem] space-y-2 overflow-y-auto pr-1">
            {shown.map((r) => (
              <li
                key={r.input.row}
                className={`rounded-xl border border-l-4 border-navy/10 px-4 py-3 text-sm ${
                  r.errors.length ? "border-l-red-500" : r.warnings.length ? "border-l-amber-500" : "border-l-emerald-500"
                }`}
              >
                <p className="break-words font-medium text-navy">
                  <span className="mr-2 text-xs font-normal text-navy/50">Row {r.input.row}</span>
                  {r.task?.title || r.input.title || r.input.checklist || "(no title)"}
                </p>
                <p className="break-words text-navy/60">
                  {[r.client, r.where, r.assignee, r.task?.dueDate ? `Due ${formatDate(r.task.dueDate)}` : ""].filter(Boolean).join(" · ")}
                </p>
                {r.schedule && <p className="mt-1 break-words text-navy">↻ {r.schedule}</p>}
                {r.errors.map((m) => (
                  <p key={m} className="mt-1 break-words text-red-600">
                    ✕ {m}
                  </p>
                ))}
                {r.warnings.map((m) => (
                  <p key={m} className="mt-1 break-words text-amber-700">
                    ! {m}
                  </p>
                ))}
              </li>
            ))}
          </ul>
          {counts.duplicates > 0 && (
            <label className="mt-3 flex items-center gap-2 text-sm text-navy">
              <input type="checkbox" checked={duplicatesToo} onChange={(e) => setDuplicatesToo(e.target.checked)} className="h-4 w-4 accent-saffron" />
              Also create the {counts.duplicates} already there
            </label>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={BTN} disabled={Boolean(busy) || !toCreate.length} onClick={create}>
              {action}
            </button>
            <button type="button" className={BTN_QUIET} disabled={Boolean(busy)} onClick={() => setChecked(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
