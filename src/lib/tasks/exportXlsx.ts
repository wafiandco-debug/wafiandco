import { isoToSerial, writeXlsx, type CellInput, type WSheet } from "@/lib/gst/writeXlsx";
import { describeSchedule, formatDate, formatDateTime, todayIST, type ExportRow } from "./rules";

// The Excel backup: one sheet each for tasks, checklist items and history.
export function buildTaskWorkbook(tasks: ExportRow[], preparedBy: string): Uint8Array {
  const text = (v: string) => ({ v, s: "text" as const });
  const wrap = (v: string) => ({ v, s: "textWrap" as const });
  const date = (v: string | null): CellInput => (v ? { v: isoToSerial(v), s: "date" } : text(""));
  const when = (v: string | null) => text(v ? formatDateTime(v) : "");
  const ref = (id: string) => text(id.slice(0, 8));

  const sheet = (name: string, headers: string[], colWidths: number[], rows: CellInput[][]): WSheet => ({
    name,
    colWidths,
    rows: [headers.map((v) => ({ v, s: "header" as const })), ...rows],
    freeze: { rows: 1 },
    autoFilter: `A1:${String.fromCharCode(64 + headers.length)}${Math.max(2, rows.length + 1)}`,
  });

  return writeXlsx(
    [
      sheet(
        "Tasks",
        ["Ref", "Task", "Client", "Group", "Checklist", "Assigned to", "Due date", "Status", "Ticked", "Repeats", "Waiting for client", "Notes", "Created by", "Completed by", "Completed on"],
        [10, 34, 26, 16, 18, 20, 13, 11, 9, 36, 36, 40, 18, 18, 16],
        tasks.map((t) => [
          ref(t.id), wrap(t.title), wrap(t.clientName), text(t.groupName), text(t.presetName),
          text(t.assigneeName), date(t.dueDate), text(t.status === "completed" ? "Completed" : "Open"),
          text(`${t.done} of ${t.total}`), text(t.schedule ? describeSchedule(t.schedule) : ""),
          wrap(t.waitingClient ? `Since ${formatDate(t.waitingClient.since)}: ${t.waitingClient.note}` : ""), wrap(t.notes),
          text(t.createdBy), text(t.completedBy ?? ""), when(t.completedAt),
        ])
      ),
      sheet(
        "Checklist",
        ["Ref", "Task", "Client", "Item", "Only ticked by", "Done", "Done by", "Done on"],
        [10, 34, 26, 50, 18, 8, 18, 16],
        tasks.flatMap((t) =>
          t.items.map((i, n) => [ref(t.id), wrap(t.title), wrap(t.clientName), wrap(i.label), text(t.checkerNames[n]), text(i.done ? "Yes" : "No"), text(i.doneBy ?? ""), when(i.doneAt)])
        )
      ),
      sheet(
        "History",
        ["Ref", "Task", "Client", "When", "Who", "What", "Details"],
        [10, 34, 26, 16, 18, 14, 50],
        tasks.flatMap((t) =>
          t.history.map((h) => [ref(t.id), wrap(t.title), wrap(t.clientName), when(h.at), text(h.who), text(h.kind), wrap(h.detail)])
        )
      ),
    ],
    { title: `Tasks as on ${todayIST()}`, creator: preparedBy }
  );
}
