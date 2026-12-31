"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { buildTaskWorkbook } from "@/lib/tasks/exportXlsx";
import {
  bucketOf,
  taskSections,
  FREQUENCIES,
  ROLE_LABELS,
  canManage,
  formatDate,
  formatDateTime,
  groupPath,
  isWithin,
  todayIST,
  type Board,
  type ExportRow,
  type TaskDetail,
  type TaskSummary,
} from "@/lib/tasks/rules";
import Avatar from "@/components/staff/Avatar";
import { markSeen } from "@/components/staff/notifications/seen";
import { call } from "./api";
import BulkTasks from "./BulkTasks";
import GroupPicker from "./GroupPicker";
import RepeatList from "./RepeatList";
import TaskForm from "./TaskForm";

export default function TaskBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [view, setView] = useState<"open" | "completed">("open");
  const [personId, setPersonId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);
  const [undoing, setUndoing] = useState("");
  const [focus, setFocus] = useState<"" | "overdue" | "today" | "check" | "client">("");

  const load = useCallback(async () => {
    try {
      setBoard(await call<Board>("/api/staff/tasks"));
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // The Clients page links here with a name already in the search box.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (q) setSearch(q);
    const due = params.get("due");
    if (due === "overdue" || due === "today" || due === "check" || due === "client") setFocus(due);
    // Team workload links here for one person's tasks.
    const person = params.get("person");
    if (person) setPersonId(person);
  }, []);

  if (!board) {
    return (
      <div>
        <h1 className="font-serif text-2xl text-navy">Tasks</h1>
        <p className={`mt-4 text-sm ${error ? "text-red-600" : "text-navy/60"}`}>{error || "Loading…"}</p>
      </div>
    );
  }

  const manager = canManage(board.me.role);
  const names = new Map(board.people.map((p) => [p.id, p.name + (p.active ? "" : " (deactivated)")]));
  const needle = search.trim().toLowerCase();
  const shown = board.tasks.filter(
    (t) =>
      t.status === view &&
      (!personId || (personId === "none" ? !t.assigneeId : t.assigneeId === personId)) &&
      (!groupId || isWithin(board.groups, t.groupId, groupId)) &&
      (!needle || `${t.title} ${t.clientName}`.toLowerCase().includes(needle))
  );
  const openCount = board.tasks.filter((t) => t.status === "open").length;

  const split = taskSections(shown, board.me, board.today);
  const away = split.isAway;
  // Opened from a dashboard counter: just that list, and only your own tasks.
  const own = (list: TaskSummary[]) => (focus && !personId ? list.filter((t) => t.assigneeId === board.me.id) : list);
  const sections =
    view === "completed"
      ? [{ name: "Recently completed", tone: "text-navy", list: shown }]
      : [
          { key: "check", name: "Waiting for your check", tone: "text-navy", list: split.forMe },
          { key: "overdue", name: "Overdue", tone: "text-red-600", list: own(split.overdue) },
          { key: "today", name: "Due today", tone: "text-amber-700", list: own(split.today) },
          { key: "upcoming", name: "Upcoming", tone: "text-navy", list: own(split.upcoming) },
          { key: "client", name: "Waiting for client", tone: "text-sky-800", list: own(split.client) },
          { key: "away", name: "With someone else for checking", tone: "text-navy/70", list: own(split.away) },
        ].filter((s) => !focus || s.key === focus);
  const nothing = sections.every((s) => !s.list.length);

  async function undoTick(t: TaskSummary) {
    setUndoing(t.id);
    setError("");
    try {
      const { task } = await call<{ task: TaskDetail }>(`/api/staff/tasks/${t.id}`, "PATCH", { action: "tick", itemId: t.undo!.itemId, done: false });
      if (task.assigneeId === board!.me.id) markSeen(board!.me.id, task.id);
      await load();
    } catch (err) {
      // Reload first, since loading clears the message.
      await load();
      setError((err as Error).message);
    }
    setUndoing("");
  }

  async function exportExcel() {
    setExporting(true);
    setError("");
    try {
      const { tasks } = await call<{ tasks: ExportRow[] }>("/api/staff/tasks/export");
      const bytes = buildTaskWorkbook(tasks, board!.me.name);
      const url = URL.createObjectURL(
        new Blob([bytes as BlobPart], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        })
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `Tasks_${todayIST()}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((err as Error).message);
    }
    setExporting(false);
  }

  const row = (t: TaskSummary) => (
    <li key={t.id} className="staff-card staff-lift rounded-xl border border-navy/10 bg-white">
      <Link
        href={`/staff/tasks/${t.id}`}
        className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
      >
        <span className="flex min-w-0 items-start gap-3">
          {t.assigneeId && <Avatar id={t.assigneeId} name={names.get(t.assigneeId) ?? ""} />}
          <span className="min-w-0">
          <span className="block break-words font-medium text-navy">{t.title}</span>
          <span className="block break-words text-sm text-navy/60">
            {[t.clientName, groupPath(board.groups, t.groupId), manager ? (t.assigneeId ? names.get(t.assigneeId) : "Unassigned") : away(t) && t.assigneeId !== board.me.id && t.assigneeId ? `With ${names.get(t.assigneeId)}` : "", t.waitingFor ? `Waiting for any ${ROLE_LABELS[t.waitingFor]}` : ""]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {t.waitingClient && (
            <span className="mt-1 block break-words text-xs text-sky-800">
              Waiting for client since {formatDate(t.waitingClient.since)} · {t.waitingClient.note}
            </span>
          )}
          {t.total > 0 && (
            <span aria-hidden="true" className="mt-1.5 block h-1.5 w-40 max-w-full overflow-hidden rounded-full bg-navy/10">
              <span className={`staff-progress block h-full rounded-full ${t.done === t.total ? "bg-emerald-600" : "bg-gradient-brand"}`} style={{ width: `${(t.done / t.total) * 100}%` }} />
            </span>
          )}
          </span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
          {t.repeat && <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-sky-800">{FREQUENCIES[t.repeat].label}</span>}
          {t.total > 0 && (
            <span className={`rounded-full px-2.5 py-0.5 ${t.done === t.total ? "bg-emerald-100 text-emerald-700" : "bg-navy/5 text-navy/70"}`}>
              {t.done}/{t.total} ticked
            </span>
          )}
          <span className={view === "open" && bucketOf(t.dueDate, board.today) === "overdue" ? "font-semibold text-red-600" : "text-navy/70"}>
            {view === "completed" && t.completedAt ? `Done ${formatDateTime(t.completedAt)}` : formatDate(t.dueDate)}
          </span>
        </span>
      </Link>
      {t.undo && (
        <div className="border-t border-navy/10 px-4 py-2">
          <button
            type="button"
            disabled={undoing !== ""}
            onClick={() => undoTick(t)}
            className="block w-full break-words text-left text-xs font-medium text-navy/70 hover:text-saffron disabled:opacity-50"
          >
            {undoing === t.id ? "Undoing…" : <>↶ Undo last tick: <span className="font-normal">{t.undo.label}</span></>}
          </button>
        </div>
      )}
    </li>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-2xl text-navy">{manager ? "Tasks" : "My tasks"}</h1>
        <div className="flex flex-wrap gap-2">
          {manager && (
            <Link href="/staff/tasks/workload" className={BTN_QUIET}>
              Team workload
            </Link>
          )}
          {manager && (
            <Link href="/staff/tasks/checklists" className={BTN_QUIET}>
              Checklists
            </Link>
          )}
          <button type="button" onClick={exportExcel} disabled={exporting} className={BTN_QUIET}>
            {exporting ? "Preparing…" : "Export to Excel"}
          </button>
          {manager && !bulk && (
            <button
              type="button"
              onClick={() => {
                setBulk(true);
                setAdding(false);
              }}
              className={BTN_QUIET}
            >
              Bulk upload
            </button>
          )}
          {manager && !adding && (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setBulk(false);
              }}
              className={BTN}
            >
              New task
            </button>
          )}
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {bulk && (
        <div className="mt-5">
          <BulkTasks
            board={board}
            onClose={() => setBulk(false)}
            onCreated={() => {
              setView("open");
              load();
            }}
          />
        </div>
      )}

      {adding && (
        <div className="mt-5">
          <TaskForm
            board={board}
            onCancel={() => setAdding(false)}
            onDone={() => {
              setAdding(false);
              setView("open");
              load();
            }}
          />
        </div>
      )}

      {manager && board.transfers.length > 0 && (
        <details className={`${CARD} mt-5 !p-4`}>
          <summary className="cursor-pointer text-sm font-medium text-navy">
            Transfers in the last 7 days ({board.transfers.length})
          </summary>
          <ul className="mt-3 space-y-2 text-sm">
            {board.transfers.map((x, i) => (
              <li key={i} className="break-words text-navy/70">
                <Link href={`/staff/tasks/${x.taskId}`} className="font-medium text-navy underline-offset-2 hover:underline">
                  {x.title}
                </Link>
                : {x.detail} <span className="text-navy/40">({x.who}, {formatDateTime(x.at)})</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {manager && board.repeats.length > 0 && <RepeatList board={board} onChanged={load} />}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="flex rounded-full border border-navy/15 bg-white p-1 text-sm">
          {(["open", "completed"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`rounded-full px-4 py-1.5 font-medium ${view === v ? "bg-navy text-white" : "text-navy"}`}
            >
              {v === "open" ? `Open (${openCount})` : "Completed"}
            </button>
          ))}
        </div>
        <input
          aria-label="Search tasks"
          placeholder="Search task or client"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${INPUT} !mt-0 !w-full !py-2 text-sm sm:!w-56`}
        />
        {manager && (
          <select aria-label="Filter by person" value={personId} onChange={(e) => setPersonId(e.target.value)} className={`${INPUT} !mt-0 !w-full !py-2 text-sm sm:!w-48`}>
            <option value="">Everyone</option>
            <option value="none">Unassigned</option>
            {board.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <GroupPicker groups={board.groups} value={groupId} onChange={setGroupId} filter />
      </div>

      {focus && view === "open" && (
        <p className="mt-4 flex flex-wrap items-center gap-x-3 text-sm text-navy/70">
          <span>Showing only {focus === "client" ? "your tasks waiting for the client" : focus === "check" ? "tasks waiting for your check" : focus === "today" ? "your tasks due today" : "your overdue tasks"}.</span>
          <button type="button" className="font-medium text-navy underline underline-offset-2 hover:text-saffron" onClick={() => setFocus("")}>
            Show all
          </button>
        </p>
      )}
      {nothing && (
        <p className="mt-6 text-sm text-navy/60">
          {view === "completed" ? "Nothing completed yet." : "No open tasks here."}
        </p>
      )}
      {sections.map(
        (s) =>
          s.list.length > 0 && (
            <section key={`${view}-${s.name}`} className="staff-appear mt-6">
              <h2 className={`font-serif text-lg ${s.tone}`}>
                {s.name} ({s.list.length})
              </h2>
              <ul className="staff-stagger mt-3 space-y-2">{s.list.map(row)}</ul>
            </section>
          )
      )}
    </div>
  );
}
