"use client";

import { useState, type FormEvent } from "react";
import { BTN, BTN_QUIET, CARD } from "@/components/staff/ui";
import { describeSchedule, formatDate, periodStart, type Board, type Repeat } from "@/lib/tasks/rules";
import { call } from "./api";
import ScheduleFields, { NEW_SCHEDULE, toDraft, toSchedule } from "./ScheduleFields";

// Every repeating schedule, so a manager can see what is coming and change or
// stop it. Tasks already made are not touched.
export default function RepeatList({ board, onChanged }: { board: Board; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState("");
  const [draft, setDraft] = useState(NEW_SCHEDULE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const names = new Map(board.people.map((p) => [p.id, p.name]));

  async function send(body: unknown) {
    setBusy(true);
    setError("");
    try {
      await call("/api/staff/repeats", "POST", body);
      setEditing("");
      await onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  function edit(r: Repeat) {
    setEditing(r.id);
    setError("");
    setDraft(toDraft(r));
  }

  function save(e: FormEvent, id: string) {
    e.preventDefault();
    const schedule = toSchedule(draft);
    if (schedule) send({ id, action: "edit", ...schedule });
  }

  // Whether this period already has its copy: the next one is then later.
  const made = (r: Repeat) => periodStart(r.nextDate, r.frequency) > periodStart(board.today, r.frequency);

  return (
    <details className={`${CARD} mt-5 !p-4`}>
      <summary className="cursor-pointer text-sm font-medium text-navy">Repeating tasks ({board.repeats.length})</summary>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <ul className="mt-3 divide-y divide-navy/10">
        {board.repeats.map((r) => (
          <li key={r.id} className="py-3 text-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <span className="min-w-0">
                <span className="block break-words font-medium text-navy">
                  {[r.title, r.clientName].filter(Boolean).join(" · ")}
                </span>
                <span className="block text-navy/60">
                  {describeSchedule(r)} · Next {formatDate(r.nextDate)} · {(r.assigneeId && names.get(r.assigneeId)) || "Unassigned"}
                </span>
              </span>
              {editing !== r.id && (
                <span className="flex shrink-0 gap-2">
                  <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => edit(r)}>
                    Change
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={BTN_QUIET}
                    onClick={() => confirm("Stop creating this task? Tasks already made stay.") && send({ id: r.id, action: "stop" })}
                  >
                    Stop
                  </button>
                </span>
              )}
            </div>
            {editing === r.id && (
              <form onSubmit={(e) => save(e, r.id)} className="staff-appear mt-3">
                <ScheduleFields value={draft} onChange={setDraft} today={board.today} hasThisPeriod={made(r)} />
                <div className="mt-3 flex gap-2">
                  <button type="submit" disabled={busy} className={BTN}>
                    {busy ? "Saving…" : "Save"}
                  </button>
                  <button type="button" className={BTN_QUIET} onClick={() => setEditing("")}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
