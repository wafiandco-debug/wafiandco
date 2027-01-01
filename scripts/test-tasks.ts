// Tests for the task rules, permissions and monthly repeat. Runs against a
// small in-memory stand-in for the database, so it needs no Supabase.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanClient, normaliseConstitution, parseClientSheets, parseYear, NEWEST_FIRST } from "../src/lib/tasks/clientRules";
import * as C from "../src/lib/tasks/clients";
import { readWorkbookFile } from "../src/lib/gst/readWorkbook";
import { writeXlsx } from "../src/lib/gst/writeXlsx";
import { bulkCreate } from "../src/lib/tasks/bulk";
import { BULK_BATCH, bulkTemplate, checkBulkRows, parseBulkSheets, BULK_HEADINGS, type BulkLists } from "../src/lib/tasks/bulkRules";
import { createECDH } from "node:crypto";
import { isPushEndpoint, vapidKeys } from "../src/lib/push/keys";
import { assignmentPayload, myAssignments, subscribe, unsubscribe } from "../src/lib/push/server";
import { groupPath, isWithin, bucketOf, creationDate, dayOfPeriod, describeSchedule, taskSections, type TaskSummary, dueDateOf, duePeriods, isDate, periodStart, startingPeriod, todayIST, type Schedule, type Me, type TaskDetail } from "../src/lib/tasks/rules";
import * as T from "../src/lib/tasks/server";
import * as H from "../src/lib/home/server";
import { cleanNotice, countProgress, isBirthDate, isBirthday, isShowing, type Notice } from "../src/lib/home/rules";
import { ACCENTS, chosen } from "../src/lib/home/appearance";
import { loadClientPage } from "../src/lib/tasks/clientPage";
import { dscPayload, expiringDscs, sendReminders, tasksPayload } from "../src/lib/push/reminders";
import { countWorkload, type WorkloadTask } from "../src/lib/tasks/workload";
import * as D from "../src/lib/dsc/server";
import { openPin, sealPin } from "../src/lib/dsc/pin";
import { DEFAULT_SORT, checkDscRows, dateOrder, dscSheet, expiryState, filterChoices, nextDscNo, parseDscSheets, remarkLines, similarName, viewDsc, type DscRecord } from "../src/lib/dsc/rules";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
let passed = 0;
let failed = 0;
const eq = (got: unknown, want: unknown, label: string) => {
  if (JSON.stringify(got) === JSON.stringify(want)) passed++;
  else {
    failed++;
    console.log(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
async function rejects(p: Promise<unknown>, status: number, label: string) {
  try {
    await p;
    eq("resolved", status, label);
  } catch (e) {
    eq((e as T.TaskError).status, status, label);
  }
}

let seq = 0;
const uid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;

// Never gives the same time twice, so ordering by creation is predictable.
let clock = Date.now();
const stamp = () => new Date(++clock).toISOString();

function fakeDb() {
  const tables: Record<string, Row[]> = {
    staff_profiles: [], task_groups: [], checklist_presets: [], task_series: [],
    tasks: [], task_checklist_items: [], task_events: [], clients: [], push_subscriptions: [], dsc_register: [], staff_activity: [], reminder_log: [], staff_notices: [], staff_appreciations: [],
  };
  const defaults: Record<string, () => Row> = {
    task_groups: () => ({ id: uid(), parent_id: null, created_at: stamp() }),
    checklist_presets: () => ({ id: uid(), created_at: new Date().toISOString() }),
    clients: () => ({}),
    dsc_register: () => ({
      id: uid(), entity_code: null, entity_name: "", status: "IN", inward_date: null, inward_by: "", outward_date: null,
      outward_by: "", expiry_date: null, pin_encrypted: "",
    }),
    push_subscriptions: () => ({ created_at: new Date().toISOString() }),
    staff_notices: () => ({ id: uid(), created_at: stamp() }),
    staff_appreciations: () => ({ id: uid(), created_at: new Date().toISOString() }),
    task_series: () => ({ id: uid(), active: true }),
    tasks: () => ({
      id: uid(), client_name: "", notes: "", preset_name: "", status: "open", completed_at: null,
      completed_by_name: null, client_code: null, series_id: null, period: null, worker_id: null, waiting_since: null, waiting_note: "", created_at: new Date().toISOString(),
    }),
    task_checklist_items: () => ({ id: uid(), done: false, done_by_name: null, done_at: null, done_by_id: null, checker: null }),
    task_events: () => ({ id: ++seq, created_at: new Date().toISOString() }),
  };
  const unique: Record<string, string[]> = {
    tasks: ["series_id", "period"], task_groups: ["parent_id", "name"], checklist_presets: ["group_id", "name"], clients: ["client_code"], dsc_register: ["dsc_no"], reminder_log: ["key"],
  };
  const clashes = (table: string, row: Row, self?: Row) => {
    const cols = unique[table];
    // Top-level groups have no parent but still need distinct names.
    if (!cols || cols.some((c) => c !== "parent_id" && (row[c] === null || row[c] === undefined))) return false;
    return tables[table].some((r) => r !== self && cols.every((c) => r[c] === row[c]));
  };

  function from(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    const orders: [string, boolean, boolean][] = [];
    let op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    let conflict = "";
    let counting = false;
    let payload: any;
    let columns = "*";
    let slice: [number, number] | null = null;
    let one: "single" | "maybe" | null = null;

    const run = () => {
      if (op === "insert") {
        const rows = (Array.isArray(payload) ? payload : [payload]).map((p: Row) => ({ ...defaults[table]?.(), ...p }));
        if (rows.some((r) => clashes(table, r))) return { data: null, error: { code: "23505", message: "duplicate" } };
        tables[table].push(...rows);
        return { data: one ? rows[0] : rows, error: null };
      }
      if (op === "upsert") {
        for (const p of (Array.isArray(payload) ? payload : [payload]) as Row[]) {
          const hit = tables[table].find((r) => r[conflict] === p[conflict]);
          if (hit) Object.assign(hit, p);
          else tables[table].push({ ...defaults[table]?.(), ...p });
        }
        return { data: null, error: null };
      }
      let rows = tables[table].filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        for (const r of rows) {
          if (clashes(table, { ...r, ...payload }, r)) return { data: null, error: { code: "23505", message: "duplicate" } };
          Object.assign(r, payload);
        }
        return { data: null, error: null };
      }
      if (op === "delete") {
        tables[table] = tables[table].filter((r) => !rows.includes(r));
        if (table === "tasks") {
          for (const child of ["task_checklist_items", "task_events"]) {
            tables[child] = tables[child].filter((c) => !rows.some((r) => r.id === c.task_id));
          }
        }
        return { data: null, error: null };
      }
      for (const [col, asc, nullsFirst] of [...orders].reverse()) {
        rows = [...rows].sort((a, b) => {
          if (a[col] === b[col]) return 0;
          const [aNull, bNull] = [a[col] === null || a[col] === undefined, b[col] === null || b[col] === undefined];
          if (aNull || bNull) return aNull === bNull ? 0 : aNull === nullsFirst ? -1 : 1;
          return a[col] > b[col] === asc ? 1 : -1;
        });
      }
      const count = counting ? rows.length : null;
      if (slice) rows = rows.slice(slice[0], slice[1] + 1);
      const out = rows.map((r) => {
        const copy = structuredClone(r);
        for (const child of ["task_checklist_items", "task_events"]) {
          if (columns.includes(`${child}(`)) copy[child] = structuredClone(tables[child].filter((c) => c.task_id === r.id));
        }
        return copy;
      });
      return { data: one ? (out[0] ?? null) : out, error: null, count };
    };

    const q: any = {
      select: (c = "*", o?: { count?: string }) => ((columns = c), (counting = Boolean(o?.count)), q),
      upsert: (p: unknown, o: { onConflict: string }) => ((op = "upsert"), (payload = p), (conflict = o.onConflict), q),
      or: (expr: string) => {
        const parts = expr.split(",").map((x) => x.split(/\.(ilike|eq)\./));
        filters.push((r) =>
          parts.some(([c, op, v]) => (op === "eq" ? r[c] === v : String(r[c]).toLowerCase().includes(v.replace(/%/g, "").toLowerCase())))
        );
        return q;
      },
      insert: (p: unknown) => ((op = "insert"), (payload = p), q),
      update: (p: unknown) => ((op = "update"), (payload = p), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      lt: (c: string, v: any) => (filters.push((r) => r[c] < v), q),
      gte: (c: string, v: any) => (filters.push((r) => r[c] >= v), q),
      lte: (c: string, v: any) => (filters.push((r) => r[c] !== null && r[c] !== undefined && r[c] <= v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      // As in Postgres, empty values come first when descending unless told otherwise.
      order: (c: string, o?: { ascending?: boolean; nullsFirst?: boolean }) => (orders.push([c, o?.ascending !== false, o?.nullsFirst ?? o?.ascending === false]), q),
      ilike: (c: string, v: string) => (filters.push((r) => String(r[c]).toLowerCase().includes(v.replace(/%/g, "").toLowerCase())), q),
      is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
      range: (a: number, b: number) => ((slice = [a, b]), q),
      single: () => ((one = "single"), q),
      maybeSingle: () => ((one = "maybe"), q),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  }
  return { db: { from } as unknown as SupabaseClient, tables };
}

function person(tables: Record<string, Row[]>, name: string, role: Me["role"]): Me {
  const id = uid();
  tables.staff_profiles.push({ user_id: id, full_name: name, designation: "", role, active: true });
  return { id, name, role };
}

async function main() {
  // ---------- dates ----------
  eq(dayOfPeriod("2027-02", 1, 31), "2027-02-28", "day clamps to February");
  eq(dayOfPeriod("2028-02", 1, 30), "2028-02-29", "leap year");
  eq(dayOfPeriod("2027-04", 1, 11), "2027-04-11", "normal day");
  eq(["2027-01-15", "2027-03-31", "2027-04-01", "2027-12-31"].map((d) => periodStart(d, "quarterly")), ["2027-01", "2027-01", "2027-04", "2027-10"], "quarters");
  eq(["2027-01-15", "2027-04-01", "2027-09-30", "2027-10-01"].map((d) => periodStart(d, "half-yearly")), ["2026-10", "2027-04", "2027-04", "2027-10"], "half-years run April to September and October to March");
  eq(["2027-03-31", "2027-04-01"].map((d) => periodStart(d, "yearly")), ["2026-04", "2027-04"], "years start in April");
  const sch = (frequency: Schedule["frequency"], createMonth: number, createDay: number, dueMonth: number, dueDay: number): Schedule => ({ frequency, createMonth, createDay, dueMonth, dueDay });
  const m14 = sch("monthly", 1, 14, 1, 20);
  eq([duePeriods("2026-12", m14, "2027-01-13"), duePeriods("2026-12", m14, "2027-01-14")], [[], ["2027-01"]], "monthly on the 14th: not on the 13th");
  eq(duePeriods("2026-11", m14, "2027-02-14"), ["2026-12", "2027-01", "2027-02"], "months across a year end");
  eq(duePeriods("2027-03", m14, "2027-01-20"), [], "nothing when already ahead");
  eq(duePeriods("2024-01", m14, "2027-01-20").length, 12, "backfill is capped");
  const q1 = sch("quarterly", 1, 1, 1, 31);
  eq([duePeriods("2026-10", q1, "2026-12-31"), duePeriods("2026-10", q1, "2027-01-01")], [[], ["2027-01"]], "quarterly on day 1 waits for the quarter to start");
  eq([creationDate("2027-07", q1), dueDateOf("2027-07", q1)], ["2027-07-01", "2027-07-31"], "quarterly dates");
  eq(dueDateOf("2027-04", sch("quarterly", 1, 1, 2, 13)), "2027-05-13", "due in the second month of the quarter");
  eq(dueDateOf("2027-01", sch("monthly", 1, 25, 1, 5)), "2027-02-05", "a due day before the creation day is next month");
  eq(dueDateOf("2027-10", sch("quarterly", 3, 25, 1, 10)), "2028-01-10", "and the next quarter");
  const y = sch("yearly", 6, 1, 7, 30);
  eq([creationDate("2027-04", y), dueDateOf("2027-04", y)], ["2027-09-01", "2027-10-30"], "yearly: made 1 September, due 30 October");
  eq([startingPeriod(m14, "2027-01-10"), startingPeriod(m14, "2027-01-14"), startingPeriod(m14, "2027-01-15")], ["2026-12", "2026-12", "2027-01"], "a new schedule starts at the next creation day");
  eq(describeSchedule(q1), "Quarterly: made on day 1 of 1st month, due on day 31 of 1st month", "description");
  eq(todayIST(new Date("2026-12-31T20:00:00Z")), "2027-01-01", "late UTC evening is next day in India");
  eq([bucketOf("2027-01-01", "2027-01-02"), bucketOf("2027-01-02", "2027-01-02"), bucketOf(null, "2027-01-02")], ["overdue", "today", "upcoming"], "buckets");
  eq([isDate("2027-02-29"), isDate("2028-02-29"), isDate("tomorrow")], [false, true, false], "date validation");

  const { db, tables } = fakeDb();
  const boss = person(tables, "Boss", "super_admin");
  const mgr = person(tables, "Manager", "manager");
  const asha = person(tables, "Asha", "staff");
  const binu = person(tables, "Binu", "staff");

  // ---------- checklist presets ----------
  await rejects(T.checklistAction(db, asha, { action: "add-group", name: "GST" }), 403, "staff cannot add a group");
  const g = (await T.checklistAction(db, mgr, { action: "add-group", name: "GST" })).groups[0];
  await rejects(T.checklistAction(db, mgr, { action: "add-group", name: "GST" }), 409, "duplicate group");
  await rejects(T.checklistAction(db, mgr, { action: "save-preset", groupId: g.id, name: "GSTR-1", items: [] }), 400, "preset needs items");
  const presets = (await T.checklistAction(db, mgr, { action: "save-preset", groupId: g.id, name: "GSTR-1", items: ["Collect sales data", "  ", "File return"] })).presets;
  eq(presets[0].items, ["Collect sales data", "File return"], "blank items dropped");

  // ---------- create ----------
  tables.clients.push({ client_code: "ABC", name: "ABC Traders", constitution: "", joined_year: null });
  const base = { title: "GSTR-1", clientCode: "ABC", groupId: g.id, presetName: "GSTR-1", items: presets[0].items, assigneeId: asha.id };
  await rejects(T.createTask(db, asha, base), 403, "staff cannot create");
  await rejects(T.createTask(db, mgr, { ...base, title: " " }), 400, "title required");
  await rejects(T.createTask(db, mgr, { ...base, assigneeId: uid() }), 400, "assignee must exist");
  await rejects(T.createTask(db, mgr, { ...base, dueDate: "2027-02-30" }), 400, "impossible date");
  await rejects(T.createTask(db, mgr, { ...base, monthly: true }), 400, "monthly needs a date");
  const { id } = await T.createTask(db, mgr, { ...base, dueDate: "2099-01-11" });

  // ---------- who sees what ----------
  eq((await T.loadBoard(db, asha)).tasks.length, 1, "assignee sees it");
  eq((await T.loadBoard(db, binu)).tasks.length, 0, "other staff do not");
  eq((await T.loadBoard(db, boss)).tasks.length, 1, "super admin sees all");
  eq((await T.loadBoard(db, asha)).presets.length, 0, "presets are for managers");
  await rejects(T.getTask(db, binu, id), 404, "other staff cannot open it");
  await rejects(T.updateTask(db, binu, id, { action: "complete" }), 404, "other staff cannot complete it");

  // ---------- checklist, completion ----------
  let task = (await T.getTask(db, asha, id)).task;
  eq([task.total, task.done], [2, 0], "checklist copied");
  await rejects(T.updateTask(db, asha, id, { action: "complete" }), 400, "cannot complete with items left");
  await rejects(T.updateTask(db, asha, id, { action: "add-item", label: "x" }), 403, "staff cannot add items");
  await rejects(T.updateTask(db, asha, id, { action: "remove-item", itemId: task.items[0].id }), 403, "staff cannot remove items");
  await rejects(T.updateTask(db, asha, id, { action: "edit", title: "x" }), 403, "staff cannot edit");
  await rejects(T.updateTask(db, asha, id, { action: "tick", itemId: uid(), done: true }), 404, "item must belong to the task");
  for (const item of task.items) await T.updateTask(db, asha, id, { action: "tick", itemId: item.id, done: true });
  task = (await T.getTask(db, asha, id)).task;
  eq([task.done, task.items[0].doneBy], [2, "Asha"], "ticks record who");

  // ---------- transfer ----------
  await rejects(T.updateTask(db, asha, id, { action: "transfer", toId: asha.id }), 400, "cannot transfer to the holder");
  const moved = await T.updateTask(db, asha, id, { action: "transfer", toId: binu.id, note: "On leave" });
  eq(moved, { transferred: true }, "staff lose sight after transferring");
  await rejects(T.getTask(db, asha, id), 404, "old holder cannot open it");
  const board = await T.loadBoard(db, mgr);
  eq([board.transfers.length, board.transfers[0].detail], [1, "Asha → Binu: On leave"], "manager sees the transfer");
  await T.updateTask(db, binu, id, { action: "complete" });
  task = (await T.getTask(db, binu, id)).task;
  eq([task.status, task.completedBy], ["completed", "Binu"], "completed by the new holder");
  await rejects(T.updateTask(db, binu, id, { action: "tick", itemId: task.items[0].id, done: false }), 400, "no ticking once completed");
  await rejects(T.updateTask(db, binu, id, { action: "reopen" }), 403, "staff cannot reopen");
  await T.updateTask(db, mgr, id, { action: "reopen" });
  eq((await T.getTask(db, mgr, id)).task.status, "open", "manager reopens");

  // ---------- delete ----------
  await rejects(T.deleteTask(db, mgr, id), 403, "manager cannot delete");
  await rejects(T.deleteTask(db, binu, id), 403, "staff cannot delete");
  await T.deleteTask(db, boss, id);
  eq([tables.tasks.length, tables.task_checklist_items.length, tables.task_events.length], [0, 0, 0], "delete removes it all");

  // ---------- monthly repeat ----------
  const m = await T.createTask(db, mgr, { ...base, dueDate: "2027-01-31", monthly: true });
  await T.generateRepeats(db, "2027-01-15");
  eq(tables.tasks.length, 1, "no second copy in the first month");
  await T.generateRepeats(db, "2027-03-02");
  eq(tables.tasks.map((t) => t.due_date), ["2027-01-31", "2027-02-28", "2027-03-31"], "one copy a month, day kept");
  await Promise.all([T.generateRepeats(db, "2027-04-01"), T.generateRepeats(db, "2027-04-01")]);
  eq(tables.tasks.length, 4, "two visitors at once make one copy");
  eq(tables.task_checklist_items.length, 8, "each copy has its own checklist");
  await T.deleteTask(db, boss, tables.tasks[3].id);
  await T.generateRepeats(db, "2027-04-20");
  eq(tables.tasks.length, 3, "a deleted copy stays deleted");
  eq((await T.getTask(db, mgr, m.id) as { task: TaskDetail }).task.repeating, true, "shows as repeating");
  await T.updateTask(db, asha, m.id, { action: "transfer", toId: binu.id, future: true });
  eq(tables.task_series[0].assignee_id, asha.id, "staff cannot move future months");
  await T.updateTask(db, mgr, m.id, { action: "transfer", toId: asha.id });
  await T.updateTask(db, mgr, m.id, { action: "transfer", toId: binu.id, future: true });
  eq(tables.task_series[0].assignee_id, binu.id, "manager can move future months");
  tables.staff_profiles.find((p) => p.user_id === binu.id)!.active = false;
  await T.generateRepeats(db, "2027-05-01");
  eq(tables.tasks.at(-1)!.assignee_id, null, "deactivated holder leaves the copy unassigned");
  await rejects(T.createTask(db, mgr, { ...base, assigneeId: binu.id }), 400, "cannot assign to a deactivated person");
  await T.updateTask(db, mgr, m.id, { action: "stop-repeat" });
  await T.generateRepeats(db, "2027-09-01");
  eq(tables.tasks.length, 4, "stopped series makes no more");

  // ---------- frequencies and creation days ----------
  {
    const t2 = base.title;
    tables.staff_profiles.find((p) => p.user_id === asha.id)!.active = true;
    const before = tables.tasks.length;
    const seriesBefore = tables.task_series.length;
    const repeat = { frequency: "monthly", createDay: 14, dueDay: 20, createNow: false };
    const made = await T.createTask(db, mgr, { ...base, repeat }, "2028-01-10") as { id: string; next?: string };
    eq([made.id, made.next, tables.tasks.length - before, tables.task_series.length - seriesBefore], ["", "2028-01-14", 0, 1], "scheduled only: no task yet");
    eq((await T.generateRepeats(db, "2028-01-13")).length, 0, "nothing on the 13th");
    const ids = await T.generateRepeats(db, "2028-01-14");
    eq([ids.length, tables.tasks.at(-1)!.due_date, tables.tasks.at(-1)!.title], [1, "2028-01-20", t2], "made on the 14th, due on the 20th");
    eq((await T.generateRepeats(db, "2028-01-31")).length, 0, "only once a month");
    await T.generateRepeats(db, "2028-02-14");
    eq(tables.tasks.at(-1)!.due_date, "2028-02-20", "and again on 14 February");

    const series = tables.task_series.at(-1)!;
    await rejects(T.repeatAction(db, asha, { id: series.id, action: "stop" }), 403, "staff cannot stop a schedule");
    // On 20 February, with February's copy made, moving to the 25th makes no second one.
    await T.repeatAction(db, mgr, { id: series.id, action: "edit", frequency: "monthly", createDay: 25, dueDay: 28 }, "2028-02-20");
    eq([(await T.generateRepeats(db, "2028-02-25")).length, (await T.generateRepeats(db, "2028-03-25")).length], [0, 1], "change takes effect next month");
    // Changed to quarterly in March: the January quarter already has a copy, so April is next.
    await T.repeatAction(db, mgr, { id: series.id, action: "edit", frequency: "quarterly", createMonth: 1, createDay: 1, dueMonth: 2, dueDay: 13 }, "2028-03-28");
    eq([(await T.generateRepeats(db, "2028-03-31")).length, (await T.generateRepeats(db, "2028-04-01")).length, tables.tasks.at(-1)!.due_date], [0, 1, "2028-05-13"], "quarterly after the change");
    await T.repeatAction(db, mgr, { id: series.id, action: "stop" });
    eq((await T.generateRepeats(db, "2028-07-01")).length, 0, "stopped");
    await rejects(T.repeatAction(db, mgr, { id: series.id, action: "stop" }), 404, "already stopped");

    const now = await T.createTask(db, mgr, { ...base, dueDate: "2028-08-31", repeat: { frequency: "quarterly", createMonth: 1, createDay: 1, dueMonth: 1, dueDay: 31, createNow: true } }, "2028-08-05");
    eq([tables.tasks.at(-1)!.period, (await T.generateRepeats(db, "2028-09-30")).length, (await T.generateRepeats(db, "2028-10-01")).length], ["2028-07", 0, 1], "made now counts as this quarter's copy");
    eq((await T.getTask(db, mgr, now.id) as { task: TaskDetail }).task.schedule?.frequency, "quarterly", "task shows its schedule");
    const board = await T.loadBoard(db, mgr);
    eq(board.repeats.some((r) => r.frequency === "quarterly"), true, "managers see the schedules");
    eq((await T.loadBoard(db, asha)).repeats.length, 0, "staff don't");
    for (const bad of [{ frequency: "weekly", createDay: 1, dueDay: 2 }, { frequency: "monthly", createDay: 0, dueDay: 2 }, { frequency: "monthly", createDay: 1, dueDay: 32 }, { frequency: "quarterly", createMonth: 4, createDay: 1, dueMonth: 1, dueDay: 2 }]) {
      await rejects(T.createTask(db, mgr, { ...base, repeat: { ...bad, createNow: false } }, "2028-01-10"), 400, `bad schedule ${JSON.stringify(bad)}`);
    }
    await rejects(T.createTask(db, mgr, { ...base, repeat: { ...repeat, createNow: true } }), 400, "one made now needs a due date");
    // Leave the store as the export check below expects it.
    for (const t of tables.tasks.slice(before)) await T.deleteTask(db, boss, t.id);
    for (const x of tables.task_series.slice(seriesBefore)) x.active = false;
  }

  // ---------- export ----------
  eq((await T.exportTasks(db, asha)).length, tables.tasks.filter((t) => t.assignee_id === asha.id).length, "staff export only their own");
  eq((await T.exportTasks(db, boss)).length, 4, "super admin exports everything");

  // ---------- client rules ----------
  eq(["Pvt Ltd", "PRIVATE LIMITED", "llp", "Prop.", "Partnership", "Opc", "Ltd", "Co-operative"].map(normaliseConstitution),
    ["Private Limited Company", "Private Limited Company", "LLP", "Proprietorship", "Partnership Firm", "One Person Company", "Ltd", "Co-operative"], "constitution spellings");
  eq([parseYear("2019-20"), parseYear(2021), parseYear(new Date("2018-04-01T00:00:00Z")), parseYear(""), Number.isNaN(parseYear("old")), Number.isNaN(parseYear(1800))], [2019, 2021, 2018, null, true, true], "joining year");
  eq("error" in cleanClient({ code: "", name: "x" }), true, "ID required");
  eq("error" in cleanClient({ code: "1", name: " " }), true, "name required");
  const parsed = parseClientSheets([{ rows: [["Client list"], [], ["Client ID", "Client Name", "Constitution", "Year of Joining"], [101, "Alpha", "Pvt Ltd", 2019], ["102", "Beta", "", ""], ["101", "Again", "", ""], ["103", "", "", ""], ["104", "Gamma", "LLP", "soon"], [null, null, null, null]] }]);
  eq(parsed.clients.map((c) => [c.code, c.name, c.constitution, c.joinedYear]), [["101", "Alpha", "Private Limited Company", 2019], ["102", "Beta", "", null]], "sheet rows read");
  eq(parsed.problems.map((p) => p.row), [6, 7, 8], "problem rows named");
  eq(parseClientSheets([{ rows: [["a", "b"]] }]).noHeader, true, "missing headings noticed");

  // ---------- client list ----------
  const cl = fakeDb();
  const owner = person(cl.tables, "Owner", "super_admin");
  const lead = person(cl.tables, "Lead", "manager");
  const junior = person(cl.tables, "Junior", "staff");
  await rejects((async () => C.saveClient(cl.db, junior, { code: "1", name: "x" }))(), 403, "staff cannot add clients");
  await rejects((async () => C.searchClients(cl.db, junior, "", 0))(), 403, "staff cannot read the list");
  await C.saveClient(cl.db, lead, { code: "A1", name: "Alpha Traders", constitution: "firm", joinedYear: "2019" });
  await rejects(C.saveClient(cl.db, lead, { code: "A1", name: "Other" }), 409, "duplicate Client ID");
  await rejects(C.saveClient(cl.db, lead, { code: "A2", name: "" }), 400, "name needed");
  const many = Array.from({ length: 120 }, (_, i) => ({ code: `B${i}`, name: `Bulk ${String(i).padStart(3, "0")}`, constitution: "LLP", joinedYear: 2020 }));
  eq(await C.importClients(cl.db, lead, { clients: many }), { added: 120, updated: 0 }, "bulk add");
  const linked = await T.createTask(cl.db, lead, { title: "t", clientCode: "A1", clientName: "typed", assigneeId: junior.id, dueDate: "2027-01-10", monthly: true });
  eq([cl.tables.tasks[0].client_name, cl.tables.tasks[0].client_code], ["Alpha Traders", "A1"], "picked client supplies the name");
  await rejects(T.createTask(cl.db, lead, { title: "t", clientCode: "NOPE", assigneeId: junior.id }), 400, "unknown client refused");
  await rejects(T.createTask(cl.db, lead, { title: "t", clientName: "Typed only", assigneeId: junior.id }), 400, "client compulsory");
  eq(await C.importClients(cl.db, lead, { clients: [{ code: "A1", name: "Alpha Trading Co", constitution: "", joinedYear: null }, { code: "Z9", name: "Zed" }] }), { added: 1, updated: 1 }, "re-upload updates by ID");
  const a1 = cl.tables.clients.find((c) => c.client_code === "A1")!;
  eq([a1.name, a1.constitution, a1.joined_year], ["Alpha Trading Co", "Partnership Firm", 2019], "blank cells keep old values");
  eq([cl.tables.tasks[0].client_name, cl.tables.task_series[0].client_name], ["Alpha Trading Co", "Alpha Trading Co"], "rename reaches tasks and future months");
  await C.saveClient(cl.db, lead, { mode: "update", code: "A1", name: "Alpha Again", constitution: "LLP", joinedYear: 2019 });
  eq(cl.tables.tasks[0].client_name, "Alpha Again", "editing one client renames too");
  const page1 = await C.searchClients(cl.db, lead, "bulk", 0);
  const page3 = await C.searchClients(cl.db, lead, "bulk", 2);
  eq([page1.total, page1.clients.length, page3.clients.length], [120, 50, 20], "paged search");
  eq((await C.searchClients(cl.db, lead, "z9", 0)).clients.map((c) => c.name), ["Zed"], "search by ID");
  await rejects(T.updateTask(cl.db, lead, linked.id, { action: "edit", title: "t", clientName: "Walk in", clientCode: null, dueDate: "2027-01-10" }), 400, "cannot change to a typed name");
  await rejects(T.updateTask(cl.db, lead, linked.id, { action: "edit", title: "t", clientName: "", clientCode: null }), 400, "cannot clear the client");
  await T.updateTask(cl.db, lead, linked.id, { action: "edit", title: "t", clientName: "Alpha Again", clientCode: null, dueDate: "2027-01-10" });
  eq(cl.tables.tasks[0].client_name, "Alpha Again", "a name already on the task may stay");
  await rejects((async () => C.deleteClient(cl.db, lead, { code: "A1" }))(), 403, "manager cannot delete a client");
  await C.deleteClient(cl.db, owner, { code: "Z9" });
  eq((await C.allClients(cl.db, lead)).clients.length, 121, "export has everyone");

  // ---------- sorting and filtering ----------
  cl.tables.clients.length = 0;
  for (const [client_code, name, constitution, joined_year] of [
    ["2025-26/002", "Beta", "LLP", 2025],
    ["2026-27/001", "Delta", "Partnership Firm", 2026],
    ["2026-27/002", "Alpha", "LLP", 2026],
    ["2024-25/001", "Gamma", "", 2024],
    ["OFFICE", "Office work", "", null],
  ] as const) cl.tables.clients.push({ client_code, name, constitution, joined_year });
  const names = async (view: object) => (await C.searchClients(cl.db, lead, "", 0, view)).clients.map((c) => c.name);
  eq(await names({ sort: "year", dir: "desc" }), ["Alpha", "Delta", "Beta", "Gamma", "Office work"], "newest first, no year at the bottom");
  eq(await names({ sort: "year", dir: "asc" }), ["Gamma", "Beta", "Delta", "Alpha", "Office work"], "oldest first, no year still at the bottom");
  eq(await names({}), ["Alpha", "Beta", "Delta", "Gamma", "Office work"], "the picker stays by name");
  eq(await names({ sort: "nonsense" }), await names({}), "an unknown sort falls back to name");
  eq(await names({ sort: "code", dir: "desc" }), ["Office work", "Alpha", "Delta", "Beta", "Gamma"], "by ID");
  eq(await names({ constitution: "LLP", sort: "year", dir: "desc" }), ["Alpha", "Beta"], "filter by constitution");
  eq(await names({ year: "2026", name: "del" }), ["Delta"], "two filters together");
  eq(await names({ code: "2026-27", sort: "name" }), ["Alpha", "Delta"], "filter by ID");
  eq(await names({ constitution: "(not set)" }), ["Gamma", "Office work"], "nothing recorded");
  eq(await names({ year: "(not set)" }), ["Office work"], "no year");
  eq(await C.clientFacets(cl.db, lead), { years: ["2026", "2025", "2024", "(not set)"], constitutions: ["LLP", "Partnership Firm", "(not set)"] }, "filter choices");
  eq((await C.allClients(cl.db, lead)).clients.map((c) => c.name), ["Office work", "Alpha", "Delta", "Beta", "Gamma"], "export is newest ID first");
  eq(await names(NEWEST_FIRST), ["Office work", "Alpha", "Delta", "Beta", "Gamma"], "the page opens newest ID first (letters sort above numbers)");
  await rejects((async () => C.clientFacets(cl.db, junior))(), 403, "staff cannot read the filter choices");

  // ---------- sub-groups ----------
  const add = async (name: string, parentId?: string) => (await T.checklistAction(cl.db, lead, { action: "add-group", name, parentId })).groups.find((x) => x.name === name && x.parentId === (parentId ?? null))!;
  const roc = await add("ROC");
  const filings = await add("Filings", roc.id);
  const company = await add("Company", filings.id);
  await rejects(T.checklistAction(cl.db, lead, { action: "add-group", name: "Deeper", parentId: company.id }), 400, "three levels at most");
  await rejects(T.checklistAction(cl.db, lead, { action: "add-group", name: "Filings", parentId: roc.id }), 409, "same name beside itself");
  const other = await add("Amendments", roc.id);
  eq((await add("Company", other.id)).name, "Company", "same name under another parent is fine");
  const all = (await T.loadBoard(cl.db, lead)).groups;
  eq(groupPath(all, company.id), "ROC › Filings › Company", "full path");
  eq([isWithin(all, company.id, roc.id), isWithin(all, roc.id, company.id)], [true, false], "inside a group");
  await rejects(T.checklistAction(cl.db, lead, { action: "rename-group", id: other.id, name: "Changes" }), 403, "manager cannot rename");
  await rejects(T.checklistAction(cl.db, lead, { action: "delete-group", id: other.id }), 403, "manager cannot delete a group");
  const made = (await T.checklistAction(cl.db, lead, { action: "save-preset", groupId: other.id, name: "New one", items: ["a"] })).presets.find((p) => p.name === "New one")!;
  await rejects(T.checklistAction(cl.db, lead, { action: "save-preset", id: made.id, groupId: other.id, name: "New one", items: ["b"] }), 403, "manager cannot edit a checklist");
  await rejects(T.checklistAction(cl.db, lead, { action: "delete-preset", id: made.id }), 403, "manager cannot delete a checklist");
  await T.checklistAction(cl.db, owner, { action: "save-preset", id: made.id, groupId: other.id, name: "New one", items: ["b"] });
  await T.checklistAction(cl.db, owner, { action: "delete-preset", id: made.id });
  await T.checklistAction(cl.db, owner, { action: "rename-group", id: other.id, name: "Changes" });
  eq(groupPath((await T.loadBoard(cl.db, lead)).groups, other.id), "ROC › Changes", "rename");
  await rejects(T.checklistAction(cl.db, junior, { action: "rename-group", id: other.id, name: "x" }), 403, "staff cannot rename");

  // ---------- notifications ----------
  const k = vapidKeys("test-secret")!;
  eq(vapidKeys("test-secret"), k, "same secret, same keys");
  eq([Buffer.from(k.publicKey, "base64url").length, Buffer.from(k.privateKey, "base64url").length, vapidKeys("other")!.publicKey === k.publicKey], [65, 32, false], "key sizes");
  eq([
    "https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/abc", "https://wns2-sg2p.notify.windows.com/w/?t=1",
    "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.test/x", "https://localhost/x", "https://169.254.169.254/", "https://user@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", 5,
  ].map(isPushEndpoint), [true, true, true, true, false, false, false, false, false, false, false], "only real push services");
  const browser = createECDH("prime256v1");
  browser.generateKeys();
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: browser.getPublicKey().toString("base64url"), auth: "0123456789abcdefABCDEF" } };
  await rejects((async () => subscribe(cl.db, junior, { ...sub, endpoint: "https://evil.test/x" }))(), 400, "unknown address refused");
  await subscribe(cl.db, junior, sub);
  await subscribe(cl.db, lead, sub);
  eq(cl.tables.push_subscriptions.map((r) => r.user_id), [lead.id], "a shared device belongs to whoever signed in last");
  await unsubscribe(cl.db, junior, sub.endpoint);
  eq(cl.tables.push_subscriptions.length, 1, "cannot remove another person's device");
  await unsubscribe(cl.db, lead, sub.endpoint);
  eq(cl.tables.push_subscriptions.length, 0, "turned off");
  const note = assignmentPayload({ id: "t1", title: "GSTR-1", due_date: "2027-01-11" }, "Lead");
  eq([note.body.includes("GSTR-1"), note.url, note.body.includes("Alpha")], [true, "/staff/tasks/t1", false], "message has no client name");
  cl.tables.clients.push({ client_code: "N1", name: "Nova", constitution: "", joined_year: null });
  const given = await T.createTask(cl.db, lead, { title: "For junior", clientCode: "N1", assigneeId: junior.id });
  const mine = (await myAssignments(cl.db, junior)).tasks;
  eq([mine.some((t) => t.id === given.id && t.clientName === "Nova"), (await myAssignments(cl.db, lead)).tasks.some((t) => t.id === given.id)], [true, false], "pop-up list is your own tasks");

  // ---------- who ticks each item, hand-off and undo ----------
  {
  const h = fakeDb();
  const owner2 = person(h.tables, "Principal", "super_admin");
  const mA = person(h.tables, "Manager A", "manager");
  const mB = person(h.tables, "Manager B", "manager");
  const art = person(h.tables, "Article", "staff");
  const other = person(h.tables, "Other", "staff");
  h.tables.clients.push({ client_code: "C1", name: "Client One", constitution: "", joined_year: null });
  const grp = (await T.checklistAction(h.db, owner2, { action: "add-group", name: "GST" })).groups[0];
  const labels = ["Draft prepared and sent", "Draft verified by Manager", "Return filed"];
  const save = { action: "save-preset", groupId: grp.id, name: "GSTR-3B", items: labels, checkers: [null, mA.id, null] };
  await rejects(T.checklistAction(h.db, owner2, { ...save, checkers: [null, art.id, null] }), 400, "only a manager can be named");
  const made = (await T.checklistAction(h.db, owner2, save)).presets[0];
  eq(made.checkers, [null, mA.id, null], "checklist remembers who ticks each item");
  const byManager = (await T.checklistAction(h.db, mA, { ...save, name: "By manager" })).presets.find((p) => p.name === "By manager")!;
  eq(byManager.checkers, [null, null, null], "a Manager cannot name checkers");

  const order = { title: "GSTR-3B", clientCode: "C1", groupId: grp.id, presetId: made.id, items: labels, assigneeId: art.id, dueDate: "2099-01-20" };
  await rejects(T.createTask(h.db, mB, { ...order, items: [labels[0], labels[2]] }), 403, "a Manager cannot drop a checked step");
  const byB = await T.createTask(h.db, mB, { ...order, checkers: [mB.id, mB.id, mB.id] });
  const rowsOf = (tid: string) => h.tables.task_checklist_items.filter((i) => i.task_id === tid).sort((a, b) => a.position - b.position);
  eq(rowsOf(byB.id).map((i) => i.checker), [null, mA.id, null], "a Manager's task takes the checklist's names");
  const chosen = await T.createTask(h.db, owner2, { ...order, checkers: [null, mB.id, null] });
  eq(rowsOf(chosen.id).map((i) => i.checker), [null, mB.id, null], "a Super Admin picks a different manager for this task");

  const tid = chosen.id;
  const rowTask = () => h.tables.tasks.find((t) => t.id === tid)!;
  const item = (n: number) => rowsOf(tid)[n].id;
  const held = () => [rowTask().assignee_id, rowTask().worker_id ?? null];
  const passes: T.HandOff[] = [];
  const act = (who: Me, body: Row) => T.updateTask(h.db, who, tid, body, (x) => passes.push(x));
  const view = async (who: Me) => (await T.getTask(h.db, who, tid)).task;

  await rejects(act(art, { action: "tick", itemId: item(2), done: true }), 403, "a later step waits for the checker");
  await rejects(act(art, { action: "tick", itemId: item(1), done: true }), 403, "the article cannot tick the manager's step");
  await act(art, { action: "tick", itemId: item(0), done: true });
  eq([held(), passes.length], [[mB.id, art.id], 1], "the task moves to the named manager and is announced");
  const seen = await view(art);
  eq([seen.undo?.label, seen.items[1].locked, seen.items[0].locked], [labels[0], "Only Manager B can tick this", null], "the article can still see it and undo");
  eq((await T.loadBoard(h.db, art)).tasks.filter((t) => t.id === tid).map((t) => [t.undo?.label, t.workerId]), [[labels[0], art.id]], "and finds it in the list with Undo");
  eq((await T.loadBoard(h.db, other)).tasks.length, 0, "others see nothing");
  await rejects(act(art, { action: "transfer", toId: other.id }), 403, "cannot transfer while someone else has it");
  await rejects(act(mA, { action: "tick", itemId: item(1), done: true }), 403, "another manager cannot tick B's step");

  await act(art, { action: "tick", itemId: item(0), done: false });
  eq(held(), [art.id, null], "undo brings it back to the article");
  await act(art, { action: "tick", itemId: item(0), done: true });
  await act(mB, { action: "tick", itemId: item(0), done: false });
  eq(held(), [art.id, null], "the manager's undo sends it back for correction");
  await act(art, { action: "tick", itemId: item(0), done: true });
  await act(mB, { action: "tick", itemId: item(1), done: true });
  eq(held(), [art.id, null], "after checking it goes back to the article");
  eq((await view(art)).undo, null, "the article cannot undo the manager's tick");
  await rejects(act(art, { action: "tick", itemId: item(1), done: false }), 403, "nor untick it");
  await rejects(act(art, { action: "tick", itemId: item(0), done: false }), 403, "nor change what was already checked");
  await act(mB, { action: "tick", itemId: item(1), done: false });
  eq(held(), [mB.id, art.id], "the manager's undo brings it back to them");
  await act(mB, { action: "tick", itemId: item(1), done: true });
  await act(art, { action: "tick", itemId: item(2), done: true });
  await act(art, { action: "complete" });
  eq([rowTask().status, (await view(art)).undo], ["completed", null], "completed; no undo until reopened");

  // Only one button per own tick in the list, not on everyone's work.
  const listed = async (who: Me) => (await T.loadBoard(h.db, who)).tasks.find((t) => t.id === byB.id)!.undo?.label ?? null;
  await T.updateTask(h.db, art, byB.id, { action: "tick", itemId: rowsOf(byB.id)[0].id, done: true });
  eq([await listed(art), await listed(mB), await listed(mA)], [labels[0], null, labels[0]], "list offers Undo to the ticker and the person holding it");

  // changing the checker on a task
  await rejects(T.updateTask(h.db, mA, byB.id, { action: "set-checker", itemId: rowsOf(byB.id)[1].id, checker: mB.id }), 403, "only a Super Admin reassigns a step");
  await rejects(T.updateTask(h.db, mA, byB.id, { action: "remove-item", itemId: rowsOf(byB.id)[1].id }), 403, "a Manager cannot remove a named step");
  await T.updateTask(h.db, owner2, byB.id, { action: "set-checker", itemId: rowsOf(byB.id)[1].id, checker: mB.id });
  eq(h.tables.tasks.find((t) => t.id === byB.id)!.assignee_id, mB.id, "changing the checker moves the task");
  await T.updateTask(h.db, owner2, byB.id, { action: "set-checker", itemId: rowsOf(byB.id)[1].id, checker: "" });
  eq(h.tables.tasks.find((t) => t.id === byB.id)!.assignee_id, art.id, "clearing it sends the task back");
  h.tables.staff_profiles.find((p) => p.user_id === mA.id)!.active = false;
  rowsOf(byB.id)[1].checker = mA.id;
  await T.updateTask(h.db, mB, byB.id, { action: "tick", itemId: rowsOf(byB.id)[1].id, done: true });
  eq(rowsOf(byB.id)[1].done, true, "another manager can cover a deactivated checker");
  h.tables.staff_profiles.find((p) => p.user_id === mA.id)!.active = true;

  // repeats, and a first step that needs a manager
  const first = await T.checklistAction(h.db, owner2, { action: "save-preset", groupId: grp.id, name: "Approval first", items: ["Scope approved", "Work done"], checkers: [mA.id, null] });
  const ap = first.presets.find((p) => p.name === "Approval first")!;
  const rep = await T.createTask(h.db, owner2, { ...order, presetId: ap.id, items: ap.items, checkers: ap.checkers, repeat: { frequency: "monthly", createDay: 1, dueDay: 20, createNow: true } }, "2027-01-05");
  const repTask = h.tables.tasks.find((t) => t.id === rep.id)!;
  eq([repTask.assignee_id, repTask.worker_id], [mA.id, art.id], "a task starts with the checker when the first step is theirs");
  const next = await T.generateRepeats(h.db, "2027-02-02");
  const copy = h.tables.tasks.find((t) => t.id === next[0])!;
  eq([copy.assignee_id, copy.worker_id, rowsOf(copy.id)[0].checker], [mA.id, art.id, mA.id], "so does each repeat");
  eq((await T.exportTasks(h.db, owner2)).find((t) => t.id === rep.id)!.checkerNames, ["Manager A", ""], "export names the checker");

  // "Any Manager" and "any Super Admin"
  const anyTask = await T.createTask(h.db, owner2, { ...order, presetId: "", items: labels, checkers: [null, "manager", "super_admin"] });
  const at = () => h.tables.tasks.find((t) => t.id === anyTask.id)!;
  const step = (n: number) => rowsOf(anyTask.id)[n].id;
  const told: T.HandOff[] = [];
  const go = (who: Me, n: number, done = true) => T.updateTask(h.db, who, anyTask.id, { action: "tick", itemId: step(n), done }, (x) => told.push(x));
  await go(art, 0);
  eq([at().assignee_id, told], [art.id, [{ moved: false, waiting: true }]], "with two managers it stays put and all are told");
  const waitingFor = async (who: Me) => (await T.loadBoard(h.db, who)).tasks.find((t) => t.id === anyTask.id)!.waitingFor;
  eq(await waitingFor(mA), "manager", "it shows as waiting for any Manager");
  const popups = async (who: Me) => (await myAssignments(h.db, who)).tasks.some((t) => t.id === anyTask.id);
  eq([await popups(mA), await popups(mB), await popups(owner2), await popups(other)], [true, true, false, false], "pop-up for every Manager only");
  await rejects(go(art, 1), 403, "the article cannot tick a Manager step");
  eq((await T.getTask(h.db, art, anyTask.id)).task.items[1].locked, "Only a Manager can tick this", "and is told why");
  await go(mB, 1);
  eq(at().assignee_id, owner2.id, "the only Super Admin receives the next step");
  await rejects(go(mA, 2), 403, "a Manager cannot tick a Super Admin step");
  await go(owner2, 2);
  eq(rowsOf(anyTask.id).every((i) => i.done), true, "the Super Admin finishes it");
  await go(owner2, 2, false);
  await go(owner2, 1, false);
  eq([at().assignee_id, at().worker_id], [art.id, null], "undone back to any Manager, it returns to the article");
  await go(mA, 1);
  eq(rowsOf(anyTask.id)[1].done, true, "the other Manager may tick it too");
  const late = person(h.tables, "Manager New", "manager");
  await T.updateTask(h.db, owner2, anyTask.id, { action: "set-checker", itemId: step(2), checker: late.id });
  eq(at().assignee_id, late.id, "a newly added manager can be named at once");
  await rejects(T.updateTask(h.db, owner2, anyTask.id, { action: "set-checker", itemId: step(2), checker: other.id }), 400, "office staff cannot be named");
  h.tables.staff_profiles.find((p) => p.user_id === late.id)!.role = "staff";
  await go(mA, 2);
  eq(rowsOf(anyTask.id)[2].done, true, "if the named person is no longer a Manager, any Manager covers");

  }

  // ---------- bulk upload ----------
  {
    const b = fakeDb();
    const boss = person(b.tables, "CA Wafi Muhsin A.", "super_admin");
    const lead = person(b.tables, "Manager One", "manager");
    const clerk = person(b.tables, "Article One", "staff");
    const gone = person(b.tables, "Old Hand", "staff");
    b.tables.staff_profiles.find((p) => p.user_id === gone.id)!.active = false;
    b.tables.clients.push(
      { client_code: "2024-25/001", name: "Alpha Traders", constitution: "", joined_year: null },
      { client_code: "2024-25/002", name: "Beta & Sons", constitution: "", joined_year: null },
      { client_code: "2024-25/003", name: "Twin", constitution: "", joined_year: null },
      { client_code: "2024-25/004", name: "Twin", constitution: "", joined_year: null }
    );
    const top = async (name: string) => (await T.checklistAction(b.db, boss, { action: "add-group", name })).groups.find((g) => g.name === name)!.id;
    const under = async (name: string, parentId: string) =>
      (await T.checklistAction(b.db, boss, { action: "add-group", name, parentId })).groups.find((g) => g.name === name && g.parentId === parentId)!.id;
    const roc = await top("ROC");
    const filings = await under("Filings", roc);
    const co = await under("Company", filings);
    const llp = await under("LLP", filings);
    const add = (groupId: string, name: string, checkers: (string | null)[] = [null, null]) =>
      T.checklistAction(b.db, boss, { action: "save-preset", groupId, name, items: ["Prepare", "File"], checkers });
    await add(co, "DIR-3 KYC");
    await add(llp, "DIR-3 KYC");
    await add(co, "AOC-4", [null, lead.id]);

    const date = new Date(Date.UTC(2099, 0, 31));
    const sheet = {
      rows: [
        ["Task upload"],
        BULK_HEADINGS,
        ["2024-25/001", "alpha traders", "", "ROC", "Filings > Company", "AOC-4", "article one", date, ""],
        ["", "M/s. Beta and Sons", "Call client", "", "", "", "Wafi Muhsin A", "31-01-2099", "", "", "", "", "", "", "note"],
        [null, null, null, null, null, null, null, null, null],
        ["2024-25/001", "Beta & Sons", "Wrong name", "", "", "", "Article One", "", ""],
        ["2024-25/999", "", "No client", "", "", "", "Article", "31-02-2099", ""],
        ["", "Twin", "Which one", "", "", "", "Old Hand", "", ""],
        ["2024-25/001", "", "", "ROC", "", "DIR-3 KYC", "Article One", "", ""],
        ["2024-25/002", "", "", "ROC", "Filings > LLP", "DIR-3 KYC", "Article One", "2000-01-01", ""],
        ["2024-25/001", "", "", "", "", "AOC-4", "Article One", "", ""],
        ["2024-25/002", "", "Odd group", "GST", "", "", "Article One", "", ""],
      ],
    };
    const parsed = parseBulkSheets([{ rows: [["Client ID", "Client Name"]] }, sheet]);
    eq(parsed.noHeader, false, "finds the task sheet, not the client list sheet");
    eq(parsed.rows.map((r) => r.row), [3, 4, 6, 7, 8, 9, 10, 11, 12], "blank lines skipped, sheet row numbers kept");
    eq(parsed.rows[0].dueDate, "2099-01-31", "an Excel date is read");
    eq(parseBulkSheets([{ rows: [["Client ID", "Client Name"], ["1", "x"]] }]).noHeader, true, "a client list is not a task file");

    const board = await T.loadBoard(b.db, boss);
    const lists: BulkLists = {
      clients: b.tables.clients.map((c) => ({ code: c.client_code, name: c.name })),
      people: board.people,
      groups: board.groups,
      presets: board.presets,
      openTasks: [],
      repeats: [],
    };
    const got = checkBulkRows(parsed.rows, lists, "2026-12-31");
    const at = (row: number) => got.find((r) => r.input.row === row)!;
    eq([at(3).errors, at(3).task?.title, at(3).task?.clientName, at(3).task?.assigneeId, at(3).task?.groupId], [[], "AOC-4", "Alpha Traders", clerk.id, co], "a good row, title from the checklist");
    eq(at(3).task?.checkers, [null, lead.id], "the checklist's names are carried");
    eq([at(4).errors, at(4).task?.clientCode, at(4).task?.assigneeId, at(4).task?.dueDate], [[], "2024-25/002", boss.id, "2099-01-31"], "client found by name; 'CA' not needed for a person");
    eq(at(4).warnings, ["Client ID 2024-25/002 taken from the name"], "and the person is told");
    eq(at(6).errors, ['Client ID 2024-25/001 is "Alpha Traders" in your list, not "Beta & Sons"; "Beta & Sons" is Client ID 2024-25/002'], "ID and name disagree");
    eq(at(7).errors, ["Client ID 2024-25/999 is not in the client list", '"Article" is not in the staff list: did you mean Article One?', 'Due Date "31-02-2099" is not a date: use DD-MM-YYYY'], "unknown client, person and date");
    eq(at(8).errors, ['More than one client is called "Twin": fill in Client ID', "Old Hand is deactivated"], "two clients, and a person who has left");
    eq(at(9).errors[0].startsWith('"DIR-3 KYC" is in more than one place'), true, "same checklist in two sub-groups");
    eq([at(10).errors, at(10).task?.groupId, at(10).warnings], [[], llp, ["The due date has already passed"]], "the sub-group settles it");
    eq([at(11).errors, at(11).duplicate, at(11).warnings], [[], true, ["Same client and title as row 3"]], "repeated row noticed");
    eq(at(12).errors, ['There is no group called "GST"'], "unknown group");
    eq(got.filter((r) => r.task).length, 4, "four rows can be created");
    const again = checkBulkRows(parsed.rows, { ...lists, openTasks: [{ clientCode: "2024-25/001", title: "aoc 4" }] }, "2026-12-31");
    eq(again[0].duplicate, true, "an open task already there is noticed");

    const sheets = bulkTemplate(lists);
    eq(sheets.map((x) => x.name), ["Tasks", "Client list", "Checklists", "Staff", "How to fill"], "template sheets");
    sheets[0].rows.push(["2024-25/001", "Alpha Traders", "From the template", "ROC", "Filings > Company", "AOC-4", "Article One", "15-02-2099", "", "", "", "", "", "", ""]);
    const file = new File([writeXlsx(sheets) as BlobPart], "Task_upload_template.xlsx");
    const back = parseBulkSheets((await readWorkbookFile(file)).sheets);
    const [fromTemplate] = checkBulkRows(back.rows, lists, "2026-12-31");
    eq([back.rows.length, fromTemplate.errors, fromTemplate.task?.dueDate], [1, [], "2099-02-15"], "a filled template is read back");
    eq(sheets[1].rows.length, 5, "the template lists the saved clients");

    // repeat columns
    const line = (title: string, due: string, repeat: string, createDay: unknown = "", dueDay: unknown = "", createMonth: unknown = "", dueMonth: unknown = "", now = "") => [
      "2024-25/001", "", title, "", "", "", "Article One", due, repeat, createDay, dueDay, createMonth, dueMonth, now, "",
    ];
    const repeatRows = parseBulkSheets([
      {
        rows: [
          BULK_HEADINGS,
          line("GSTR-3B monthly", "20-01-2027", "Monthly", 1, "20th"),
          line("TDS return", "", "quarterly", "", 31, 1, "1st month", "No"),
          line("Annual filing", "", "Yearly", 1, 30, "April", "September", "no"),
          line("No due day", "20-01-2027", "Monthly"),
          line("No due date", "", "Monthly", 1, 20),
          line("Bad words", "", "Weekly"),
          line("Bad numbers", "", "Quarterly", 40, 5, 4, "May", "maybe"),
          line("Forgot repeat", "20-01-2027", "", 1, 20),
          line("Month on monthly", "20-01-2027", "Monthly", 1, 20, 2),
        ] as never,
      },
    ]).rows;
    const rep = checkBulkRows(repeatRows, lists, "2026-12-31");
    eq(rep[0].task?.repeat, { frequency: "monthly", createMonth: 1, createDay: 1, dueMonth: 1, dueDay: 20, createNow: true }, "a monthly row");
    eq(rep[0].schedule, "Monthly, made on day 1. One now, then 01 Jan 2027, due 20 Jan 2027", "and what will happen");
    eq([rep[1].errors, rep[1].task?.repeat?.createNow, rep[1].task?.repeat?.dueDay, rep[1].task?.dueDate], [[], false, 31, ""], "quarterly, not made now");
    eq(rep[1].schedule, "Quarterly, made on day 1 of 1st month. First one 01 Jan 2027, due 31 Jan 2027", "first copy date");
    eq([rep[2].task?.repeat?.createMonth, rep[2].task?.repeat?.dueMonth], [1, 6], "yearly months by name, April first");
    eq(rep[3].errors, ["Due Day is missing"], "due day needed");
    eq(rep[4].errors, ["Due Date is needed for the task made now, or set Create Now to No"], "due date for the one made now");
    eq(rep[5].errors, ['Repeat "Weekly" isn\'t one of Monthly, Quarterly, Half-yearly, Yearly'], "unknown frequency");
    eq(rep[6].errors.length, 4, "bad day, both months and Create Now");
    eq(rep[7].errors, ["Repeat is blank: fill it in, or clear the repeat columns"], "nothing dropped silently");
    eq(rep[8].errors, ["Create Month isn't used for a monthly task: leave it blank"], "month on a monthly task");

    const three = repeatRows.slice(0, 3);
    await rejects(Promise.resolve().then(() => bulkCreate(b.db, clerk, { rows: three })), 403, "staff cannot set up repeats");
    const set = await bulkCreate(b.db, boss, { rows: three }, "2026-12-31");
    eq(set.results.map((r) => [Boolean(r.id), r.repeats, r.problem ?? ""]), [[true, true, ""], [false, true, ""], [false, true, ""]], "one task now, three schedules");
    eq(b.tables.task_series.length, 3, "schedules saved");
    const again3 = await bulkCreate(b.db, boss, { rows: three }, "2026-12-31");
    eq(again3.results.filter((r) => !r.problem).length, 0, "uploading again sets up nothing twice");
    eq(b.tables.task_series.length, 3, "no extra schedules");
    const madeNext = await T.generateRepeats(b.db, "2027-01-01");
    eq(madeNext.length, 2, "monthly and quarterly copies arrive on 1 January");

    await rejects(bulkCreate(b.db, clerk, { rows: parsed.rows }), 403, "staff cannot bulk create");
    await rejects(bulkCreate(b.db, boss, { rows: Array(BULK_BATCH + 1).fill(parsed.rows[0]) }), 400, "batch limit");
    const first = await bulkCreate(b.db, boss, { rows: parsed.rows }, "2026-12-31");
    eq(first.results.filter((r) => r.id).length, 3, "three made; the repeat is left out");
    eq(first.results.find((r) => r.row === 11)!.problem, "Left out: the task already exists", "and says why");
    const aoc = b.tables.tasks.find((t) => t.title === "AOC-4")!;
    eq([aoc.client_name, aoc.assignee_id, aoc.due_date], ["Alpha Traders", clerk.id, "2099-01-31"], "saved as checked");
    eq(b.tables.task_checklist_items.filter((i) => i.task_id === aoc.id).map((i) => i.checker ?? null), [null, lead.id], "with its checker");
    const second = await bulkCreate(b.db, boss, { rows: parsed.rows }, "2026-12-31");
    eq(second.results.filter((r) => r.id).length, 0, "uploading again adds nothing");
    const forced = await bulkCreate(b.db, boss, { rows: [parsed.rows[0]], allowDuplicates: true }, "2026-12-31");
    eq(forced.results.filter((r) => r.id).length, 1, "unless asked for");
    const byLead = await bulkCreate(b.db, lead, { rows: [parsed.rows[0]], allowDuplicates: true }, "2026-12-31");
    eq(byLead.results.filter((r) => r.id).length, 1, "a Manager can upload a checklist with a named step");
    b.tables.staff_profiles.find((p) => p.user_id === lead.id)!.active = false;
    const left = await bulkCreate(b.db, boss, { rows: [parsed.rows[0]], allowDuplicates: true }, "2026-12-31");
    eq(left.results.filter((r) => r.id).length, 1, "a named manager who has left does not block the upload");
  }

  // ---------- DSC register (all names and numbers here are made up) ----------
  {
    process.env.SUPABASE_SERVICE_ROLE_KEY ||= "test-only-key";
    const sealed = sealPin("Made@Up1");
    eq([sealed.includes("Made@Up1"), openPin(sealed), sealed === sealPin("Made@Up1")], [false, "Made@Up1", false], "PIN is stored encrypted");
    eq([openPin(sealed.slice(0, -4) + "AAA="), openPin("plain"), sealPin("")], [null, null, ""], "a damaged PIN is not guessed");

    eq(dateOrder(["12/19/2025", "3/4/2026"]), "month-first", "US dates are recognised");
    eq(dateOrder(["19-12-2025", "04-03-2026"]), "day-first", "Indian dates are recognised");
    eq([dateOrder(["3/4/2026"]), dateOrder(["13/1/2026", "1/13/2026"])], ["unsure", "mixed"], "unclear dates are flagged");
    eq(
      [expiryState("2026-12-30", "2026-12-31"), expiryState("2027-01-30", "2026-12-31"), expiryState("2027-01-31", "2026-12-31"), expiryState(null, "2026-12-31")],
      ["expired", "soon", "ok", "none"],
      "expiry flags"
    );
    eq([nextDscNo([]), nextDscNo(["DSC-009", "Box 4", "dsc-010"])], ["DSC-001", "DSC-011"], "DSC numbering");

    const b = fakeDb();
    const list0 = () => current;
    let current: DscRecord[] = [];
    const boss = person(b.tables, "Boss", "super_admin");
    const lead = person(b.tables, "Lead", "manager");
    const clerk = person(b.tables, "Clerk", "staff");
    b.tables.clients.push(
      { client_code: "2025-26/001", name: "Sample Traders LLP" },
      { client_code: "2025-26/002", name: "Example Foods Private Limited" }
    );

    const file = parseDscSheets([
      {
        rows: [
          ["Action Buttons", "Person Name", "Giving - Receiving Log / Availability", "Linked File No.", "Status", "Valid To", "Organisation", "PAN", "Email/Phone", "Token Password"],
          [null, "Asha Test", "withCa", "Sample Traders LLP - 2025-26/001", "Valid", "12/19/2027", "Sample Traders LLP", "SECRETPAN", "a@example.test", "Pin@0001"],
          [null, "Binu Test", "withCa", "Other - 2025-26/009,Example Foods - 2025-26/002", "Expired", "5/28/2026", "Example Foods Pvt Ltd", "SECRETPAN", null, "Pin@0002"],
          [null, "Cyril Test", "withClient", null, "Valid", "1/8/2028", "None", null, null, null],
          [null, "Asha Test", "withCa", "Sample Traders LLP - 2025-26/001", "Valid", "12/19/2027", "Sample Traders LLP", null, null, null],
          [null, "Dev Test", "lost", null, "Valid", "31/31/2027", null, null, null, null],
          [null, null, null, null, null, null, null, null, null, null],
        ],
      },
    ]);
    eq([file.noHeader, file.order, file.rows.length], [false, "month-first", 5], "the file is read");
    eq(JSON.stringify(file.rows).includes("SECRETPAN") || JSON.stringify(file.rows).includes("example.test"), false, "PAN and contacts are never read");
    eq(file.rows.map((r) => r.status), ["IN", "IN", "OUT", "IN", "lost"], "IN and OUT come from availability, not Valid or Expired");

    const clients = b.tables.clients.map((c) => ({ code: c.client_code, name: c.name }));
    const checked = checkDscRows(file.rows, { clients, records: [], today: "2026-12-31" });
    eq([checked[0].fields?.entityCode, checked[0].fields?.expiryDate, checked[0].warnings], ["2025-26/001", "2027-12-19", []], "entity matched by Client ID");
    eq([checked[1].fields?.entityCode, checked[1].fields?.entityName], ["2025-26/002", "Example Foods Private Limited"], "the listed ID is used");
    eq(checked[1].warnings, ["Client ID 2025-26/009 is not in the client list", "This DSC has expired"], "warnings are shown");
    eq([checked[2].fields?.entityCode, checked[2].fields?.entityName, checked[2].fields?.status], ["", "", "OUT"], "None means no entity");
    const unlisted = checkDscRows([{ ...file.rows[2], entityName: "Unlisted Co" }], { clients, records: [], today: "2026-12-31" });
    eq(unlisted[0].errors, ['"Unlisted Co" is not in the client list: ask a Manager to add it, or write None'], "an unlisted entity is refused");
    eq(checked[3].errors, ["Same as row 2"], "repeated row");
    eq(checked[4].errors, ['Expiry Date "31/31/2027" can\'t be read as a date', 'Status "lost" should be IN or OUT'], "bad date and status");

    // First without PINs, then the same file with them.
    const noPins = await D.importDsc(b.db, clerk, { rows: file.rows.slice(0, 3).map((r) => ({ ...r, pin: "" })) });
    eq([noPins.added, noPins.updated, noPins.problems.length], [3, 0, 0], "three added");
    eq(b.tables.dsc_register.map((r) => r.dsc_no), ["DSC-001", "DSC-002", "DSC-003"], "numbered in file order");

    let list = (await D.listDsc(b.db)).records;
    const first = list[0];
    await D.moveDsc(b.db, clerk, { id: first.id, direction: "OUT", date: "2026-12-30", by: "Messenger One" }, "2026-12-31");
    const withPins = await D.importDsc(b.db, lead, { rows: file.rows.slice(0, 3) });
    eq([withPins.added, withPins.updated], [0, 3], "uploading again adds nothing");
    list = (await D.listDsc(b.db)).records;
    eq([list[0].status, list[0].outwardBy, list.map((r) => r.hasPin)], ["OUT", "Messenger One", [true, true, false]], "PINs filled in; OUT stays OUT");
    eq(JSON.stringify(list).includes("Pin@000") || JSON.stringify(b.tables.dsc_register).includes("Pin@000"), false, "no PIN in the list or the table");

    await D.moveDsc(b.db, clerk, { id: first.id, direction: "IN", date: "2026-12-31", by: "New" }, "2026-12-31");
    await D.moveDsc(b.db, clerk, { id: first.id, direction: "OUT", date: "2026-12-31", by: "Messenger Two" }, "2026-12-31");
    list = (await D.listDsc(b.db)).records;
    eq(
      remarkLines(list[0]),
      [{ label: "Inward", text: "New · 31 Dec 2026" }, { label: "Outward", text: "Messenger Two · 31 Dec 2026" }],
      "only the latest inward and outward are kept"
    );
    await rejects(D.moveDsc(b.db, clerk, { id: first.id, direction: "IN", date: "2027-01-01", by: "X" }, "2026-12-31"), 400, "no future dates");
    await rejects(D.moveDsc(b.db, clerk, { id: first.id, direction: "IN", date: "2026-12-31", by: " " }, "2026-12-31"), 400, "a name is needed");

    eq([list[0].updatedBy, list[1].updatedBy, Boolean(list[0].updatedAt)], ["Clerk", "Lead", true], "the latest person to change it is recorded");
    eq((await D.revealPin(b.db, clerk, { id: first.id })).pin, "Pin@0001", "any staff member can see a PIN");
    eq(b.tables.staff_activity.map((a) => [a.event, a.tool]), [["dsc_pin_viewed", "DSC-001"]], "and it is recorded without the PIN");
    await rejects(Promise.resolve().then(() => D.exportPins(b.db, clerk)), 403, "staff cannot export PINs");
    eq(Object.values((await D.exportPins(b.db, boss)).pins).sort(), ["Pin@0001", "Pin@0002"], "PIN export");

    await rejects(D.saveDsc(b.db, clerk, { partyName: "X" }), 400, "None or a listed entity must be chosen");
    await rejects(D.saveDsc(b.db, clerk, { partyName: "X", entityCode: "nope" }), 400, "an unknown entity is refused");
    await D.saveDsc(b.db, clerk, { partyName: "Farooq Test", entityCode: "2025-26/001", dscNo: "DSC-900", expiryDate: "2028-01-01", pin: "Pin@0005" });
    eq([b.tables.dsc_register[3].dsc_no, b.tables.dsc_register[3].entity_name], ["DSC-004", "Sample Traders LLP"], "numbered by the register, with the listed name");

    // Similar names are held back until confirmed.
    const sameEntity = (await D.saveDsc(b.db, clerk, { partyName: "CA Farooq", entityCode: "2025-26/001" })) as { ok: boolean; similar?: DscRecord[] };
    eq([sameEntity.ok, sameEntity.similar?.map((r) => r.dscNo), b.tables.dsc_register.length], [false, ["DSC-004"], 4], "similar name under the same entity");
    const none = (await D.saveDsc(b.db, clerk, { partyName: "Asha Tess", noEntity: true })) as { ok: boolean; similar?: DscRecord[] };
    eq([none.ok, none.similar?.map((r) => r.dscNo)], [false, ["DSC-001"]], "similar name added with None");
    const other = await D.saveDsc(b.db, clerk, { partyName: "Farooq Test", entityCode: "2025-26/002" });
    eq([other.ok, b.tables.dsc_register.length], [true, 5], "another entity needs no warning");
    await D.saveDsc(b.db, clerk, { partyName: "Asha Tess", noEntity: true, confirmed: true });
    eq(b.tables.dsc_register.map((r) => r.dsc_no), ["DSC-001", "DSC-002", "DSC-003", "DSC-004", "DSC-005", "DSC-006"], "added once confirmed");
    b.tables.dsc_register.splice(4);

    const fourth = b.tables.dsc_register[3];
    const kept = fourth.pin_encrypted;
    await D.saveDsc(b.db, lead, { id: fourth.id, dscNo: "DSC-900", partyName: "Farooq Test", entityCode: "2025-26/001", pin: "" });
    eq([fourth.pin_encrypted, fourth.dsc_no, fourth.updated_by_name], [kept, "DSC-004", "Lead"], "a blank PIN keeps the old one; the number can't be changed");
    await D.saveDsc(b.db, lead, { id: fourth.id, partyName: "Farooq Test", entityCode: "2025-26/001", removePin: true });
    eq(fourth.pin_encrypted, "", "unless removed");

    await rejects(Promise.resolve().then(() => D.deleteDsc(b.db, lead, { id: fourth.id })), 403, "a manager cannot delete");
    await D.deleteDsc(b.db, boss, { id: fourth.id });
    eq(b.tables.dsc_register.length, 3, "a Super Admin can");
    current = (await D.listDsc(b.db)).records;
    eq((await D.dscClients(b.db, "", true)).clients.map((c) => Object.keys(c).sort()).at(0), ["code", "constitution", "name"], "client names for any staff");

    const near = checkDscRows(
      [{ ...file.rows[0], dscNo: "DSC-777", partyName: "Asha Tset", expiryDate: "2029-01-01" }],
      { clients, records: list0(), today: "2026-12-31" }
    )[0];
    eq([near.similar, near.existingId, near.fields?.dscNo], [true, "", ""], "a similar upload row is flagged and gets a new number");
    eq(checkDscRows([{ ...file.rows[0], dscNo: "DSC-002" }], { clients, records: list0(), today: "2026-12-31" })[0].errors.length, 1, "a number that belongs to someone else is refused");
    eq(
      [similarName("CA Wafi Muhsin A.", "Wafi Muhsin"), similarName("Mohammed Ali", "Muhammed Ali"), similarName("Fidha Zakhi", "Mohammed Zakhi"), similarName("Aswin K K", "Aswin"), similarName("Ramla V", "Salman V"), similarName("Anil Nair", "Sunil Nair"), similarName("Muhammed Ali", "Mohamed Ali")],
      [true, true, false, true, false, false, true],
      "similar names"
    );

    // The export can be uploaded again as it is.
    list = list0();
    const bytes = writeXlsx([dscSheet(list)]);
    const back = parseDscSheets((await readWorkbookFile(new File([bytes as BlobPart], "x.xlsx"))).sheets);
    const same = checkDscRows(back.rows, { clients, records: list, today: "2026-12-31" });
    eq(same.map((r) => [r.existingId !== "", r.errors.length]), [[true, 0], [true, 0], [true, 0]], "export reads back to the same entries");
    eq(same.map((r) => r.fields?.expiryDate), ["2027-12-19", "2026-05-28", "2028-01-08"], "with the same dates");
  }

  // ---------- DSC sorting and filtering ----------
  {
    const rec = (n: string, o: Partial<DscRecord>): DscRecord => ({
      id: n, dscNo: n, entityCode: null, entityName: "", partyName: n, status: "IN", inwardDate: null, inwardBy: "",
      outwardDate: null, outwardBy: "", expiryDate: null, hasPin: false, ...o,
    });
    const list = [
      rec("DSC-2", { partyName: "Cyril", entityName: "Beta", expiryDate: "2027-03-01", inwardDate: "2026-12-01", inwardBy: "New" }),
      rec("DSC-10", { partyName: "asha", expiryDate: "2028-01-05", status: "OUT", outwardDate: "2026-12-30", outwardBy: "Runner" }),
      rec("DSC-9", { partyName: "Binu", entityName: "Alpha" }),
      rec("DSC-1", { partyName: "Dev", entityName: "Alpha", expiryDate: "2027-03-20", inwardBy: "New" }),
    ];
    const nos = (r: DscRecord[]) => r.map((x) => x.dscNo);
    eq(nos(viewDsc(list, DEFAULT_SORT, {})), ["DSC-10", "DSC-9", "DSC-2", "DSC-1"], "latest DSC No. first, by number");
    eq(nos(viewDsc(list, { column: "party", dir: "asc" }, {})), ["DSC-10", "DSC-9", "DSC-2", "DSC-1"], "party A to Z, ignoring case");
    eq(nos(viewDsc(list, { column: "entity", dir: "asc" }, {})), ["DSC-9", "DSC-1", "DSC-2", "DSC-10"], "ties latest first, blank last");
    eq(nos(viewDsc(list, { column: "expiry", dir: "desc" }, {})), ["DSC-10", "DSC-1", "DSC-2", "DSC-9"], "no date stays last");
    eq(nos(viewDsc(list, { column: "status", dir: "desc" }, {})), ["DSC-10", "DSC-9", "DSC-2", "DSC-1"], "OUT first");
    eq(nos(viewDsc(list, { column: "remark", dir: "desc" }, {})), ["DSC-10", "DSC-2", "DSC-9", "DSC-1"], "latest movement first");
    eq(nos(viewDsc(list, DEFAULT_SORT, { entity: ["Alpha"] })), ["DSC-9", "DSC-1"], "one filter");
    eq(nos(viewDsc(list, DEFAULT_SORT, { entity: ["Alpha"], remark: ["Inward: New"] })), ["DSC-1"], "filters combine");
    eq(nos(viewDsc(list, DEFAULT_SORT, { party: [], expiry: ["Mar 2027"] })), ["DSC-2", "DSC-1"], "by expiry month; nothing ticked shows all");
    eq(filterChoices(list, "expiry"), [{ value: "Mar 2027", count: 2 }, { value: "Jan 2028", count: 1 }, { value: "None", count: 1 }], "months in date order");
    eq(filterChoices(list, "dscNo").map((c) => c.value), ["DSC-10", "DSC-9", "DSC-2", "DSC-1"], "DSC choices latest first");
    eq(filterChoices(list, "remark").map((c) => c.value), ["Inward: New", "Outward: Runner", "None"], "people choices");
  }

  // ---------- dashboard: which list a task sits in ----------
  {
    const me: Me = { id: "me", name: "Me", role: "manager" };
    const t = (id: string, dueDate: string | null, more: Partial<TaskSummary> = {}) =>
      ({ id, dueDate, assigneeId: "me", workerId: null, waitingFor: null, ...more }) as TaskSummary;
    const parts = taskSections(
      [
        t("late", "2026-01-01"),
        t("now", "2026-03-10"),
        t("later", null),
        t("check", "2026-01-01", { assigneeId: "other", waitingFor: "manager" }),
        t("sent", "2026-01-01", { assigneeId: "other", workerId: "me" }),
        t("theirs", "2026-01-01", { assigneeId: "other" }),
      ],
      me,
      "2026-03-10"
    );
    const ids = (list: TaskSummary[]) => list.map((x) => x.id);
    eq([ids(parts.forMe), ids(parts.away)], [["check"], ["sent"]], "checks and hand-offs are set apart");
    eq([ids(parts.overdue), ids(parts.today), ids(parts.upcoming)], [["late", "theirs"], ["now"], ["later"]], "the rest split by due date");
  }

  // ---------- team workload ----------
  {
    const people = [
      { id: "a", name: "Asha", role: "staff" as const, active: true },
      { id: "b", name: "Binu", role: "manager" as const, active: true },
      { id: "c", name: "Left", role: "staff" as const, active: false },
      { id: "d", name: "Gone", role: "staff" as const, active: false },
    ];
    const t = (assigneeId: string | null, dueDate: string | null, more: Partial<WorkloadTask> = {}): WorkloadTask => ({ assigneeId, workerId: null, dueDate, status: "open", ...more });
    const rows = countWorkload(
      [
        t("a", "2026-03-01"),
        t("a", "2026-03-10"),
        t("b", null, { workerId: "a" }),
        t("b", "2026-03-20", { workerId: "a", status: "completed" }),
        t("c", "2026-03-01"),
        t(null, "2026-03-01"),
      ],
      people,
      "2026-03-10"
    );
    const of = (name: string) => rows.find((r) => r.name.startsWith(name))!;
    eq(rows.map((r) => r.name), ["Asha", "Left (deactivated)", "Binu", "Unassigned"], "most overdue first; the idle leaver is left out");
    eq([of("Asha").open, of("Asha").overdue, of("Asha").today, of("Asha").checking, of("Asha").completed], [2, 1, 1, 1, 1], "preparer's counts");
    eq([of("Binu").open, of("Binu").overdue, of("Binu").completed], [1, 0, 0], "checker holds it but is not credited with finishing");
  }
  {
    const staff: Me = { id: "x", name: "X", role: "staff" };
    const { loadWorkload } = await import("../src/lib/tasks/workload");
    const refused = await loadWorkload({} as SupabaseClient, staff).then(() => 0, (e: { status?: number }) => e.status);
    eq(refused, 403, "office staff can't see the team's workload");
  }

  // ---------- waiting for the client, client page and reminders ----------
  {
    const { db, tables } = fakeDb();
    const boss: Me = { id: uid(), name: "Boss", role: "super_admin" };
    const clerk: Me = { id: uid(), name: "Clerk", role: "staff" };
    const other: Me = { id: uid(), name: "Other", role: "staff" };
    for (const p of [boss, clerk, other]) tables.staff_profiles.push({ user_id: p.id, full_name: p.name, designation: "", role: p.role, active: true });
    tables.clients.push({ client_code: "2026-27/001", name: "Zed Traders", constitution: "Firm", joined_year: 2026 });
    const task = (title: string, due: string, more: Row = {}) => {
      const t: Row = {
        id: uid(), title, client_name: "Zed Traders", client_code: "2026-27/001", assignee_id: clerk.id, due_date: due, status: "open", notes: "",
        preset_name: "", group_id: null, series_id: null, worker_id: null, waiting_since: null, waiting_note: "", completed_at: null,
        created_by_name: "Boss", completed_by_name: null, created_at: stamp(), ...more,
      };
      tables.tasks.push(t);
      return t;
    };
    const today = todayIST();
    const late = task("Late", "2020-01-01");
    const due = task("Due", today);
    const old = task("Old", "2020-01-01", { status: "completed", completed_at: stamp() });

    await rejects(T.updateTask(db, other, late.id, { action: "wait-client", note: "x" }), 404, "someone else can't mark it");
    await rejects(T.updateTask(db, clerk, late.id, { action: "wait-client", note: "  " }), 400, "needs what is pending");
    await rejects(T.updateTask(db, clerk, late.id, { action: "client-received" }), 400, "nothing to receive yet");
    const marked = (await T.updateTask(db, clerk, late.id, { action: "wait-client", note: "Bank statements" })) as { task: TaskDetail };
    eq(marked.task.waitingClient, { since: today, note: "Bank statements" }, "marked with today's date");
    late.waiting_since = "2026-01-01";
    await T.updateTask(db, clerk, late.id, { action: "wait-client", note: "Ledger too" });
    eq([late.waiting_since, late.waiting_note], ["2026-01-01", "Ledger too"], "editing the note keeps the start date");
    const board = await T.loadBoard(db, clerk);
    const parts = taskSections(board.tasks.filter((t) => t.status === "open"), clerk, today);
    eq([parts.client.map((t) => t.title), parts.overdue.length, parts.today.map((t) => t.title)], [["Late"], 0, ["Due"]], "held tasks are listed apart, not as late");

    // Before the sixth script the columns don't exist.
    const bare = task("Bare", "2030-01-01");
    delete bare.waiting_since;
    await rejects(T.updateTask(db, clerk, bare.id, { action: "wait-client", note: "x" }), 503, "says what to run first");
    tables.tasks.splice(tables.tasks.indexOf(bare), 1);

    await rejects(loadClientPage(db, clerk, "2026-27/001"), 403, "office staff can't open a client page");
    await rejects(loadClientPage(db, boss, "nope"), 404, "unknown client");
    tables.dsc_register.push(
      { id: uid(), dsc_no: "DSC-002", entity_code: "2026-27/001", party_name: "A Partner", status: "OUT", expiry_date: "2026-01-12" },
      { id: uid(), dsc_no: "DSC-001", entity_code: null, party_name: " zed  traders ", status: "IN", expiry_date: "2026-02-01" },
      { id: uid(), dsc_no: "DSC-003", entity_code: "2026-27/999", party_name: "Zed Traders", status: "IN", expiry_date: "2030-01-01" }
    );
    const page = await loadClientPage(db, boss, "2026-27/001");
    eq([page.open.map((t) => t.title), page.completed.map((t) => t.title), page.completedTotal], [["Late", "Due"], ["Old"], 1], "the client's tasks");
    eq(page.dscs.map((d) => d.dscNo), ["DSC-001", "DSC-002"], "the entity's and the client's own DSCs, not another entity's");
    eq(page.open[0].assigneeName, "Clerk", "who has it");

    const list = expiringDscs(
      [
        { id: "a", dscNo: "DSC-1", expiryDate: "2026-01-31" },
        { id: "b", dscNo: "DSC-2", expiryDate: "2026-01-08" },
        { id: "c", dscNo: "DSC-3", expiryDate: "2026-02-01" },
        { id: "d", dscNo: "DSC-4", expiryDate: "2025-12-31" },
        { id: "e", dscNo: "DSC-5", expiryDate: null },
      ],
      "2026-01-01"
    );
    eq(list.map((d) => [d.dscNo, d.days, d.stage]), [["DSC-2", 7, 7], ["DSC-1", 30, 30]], "within 30 days, then within 7");
    eq([dscPayload(list).title, dscPayload(list).body], ["2 DSCs are expiring", "DSC-2 expires in 7 days\nDSC-1 expires in 30 days"], "DSC numbers only");
    eq(tasksPayload([{ dueDate: "2025-12-01", waiting: false }, { dueDate: "2026-01-01", waiting: false }, { dueDate: "2025-12-01", waiting: true }], "2026-01-01")?.body, "1 overdue, 1 due today\n1 waiting for the client", "morning summary");
    eq(tasksPayload([{ dueDate: "2025-12-01", waiting: true }, { dueDate: "2027-01-01", waiting: false }], "2026-01-01"), null, "nothing of ours to chase");

    const sent: { to: string; title: string; body: string }[] = [];
    const send = (async (_db: SupabaseClient, to: string, p: { title: string; body: string }) => {
      sent.push({ to, title: p.title, body: p.body });
      return { sent: 1, devices: 1, problem: "" };
    }) as Parameters<typeof sendReminders>[2];
    await sendReminders(db, "2026-01-10", send);
    eq(sent.length, 0, "nobody has notifications on");
    tables.push_subscriptions.push({ user_id: boss.id }, { user_id: clerk.id });
    task("Morning", "2026-01-10");
    await sendReminders(db, "2026-01-10", send);
    eq(sent.map((x) => [x.to === boss.id ? "boss" : "clerk", x.title]), [["boss", "2 DSCs are expiring"], ["clerk", "Your tasks today"]], "DSCs to managers, tasks to whoever has them");
    eq(sent[1].body, "1 due today\n1 waiting for the client", "held tasks are not chased");
    eq(sent.some((x) => /Zed|Partner|Bank|Ledger/.test(x.body)), false, "no client or party names on a lock screen");
    await sendReminders(db, "2026-01-10", send);
    eq(sent.length, 2, "not sent twice in a day");
    await sendReminders(db, "2026-01-11", send);
    eq(sent.slice(2).map((x) => x.title), ["Your tasks today"], "next morning: tasks again, DSCs already told");

    const done = (await T.updateTask(db, clerk, late.id, { action: "complete" })) as { task: TaskDetail };
    eq([done.task.status, late.waiting_since, late.waiting_note], ["completed", null, ""], "finishing clears the mark");

    const rows = countWorkload([{ assigneeId: clerk.id, workerId: null, dueDate: "2020-01-01", status: "open", waiting: true }], [{ id: clerk.id, name: "Clerk", role: "staff", active: true }], today);
    eq([rows[0].open, rows[0].overdue, rows[0].client], [1, 0, 1], "workload keeps client delays apart");
  }

  // ---------- noticeboard, birthdays, progress and appreciation ----------
  {
    const n = (over: Partial<Notice>): Notice => ({ id: "n", kind: "notice", title: "t", body: "", startsOn: "2027-03-10", endsOn: "2027-03-12", yearly: false, ...over });
    eq(["2027-03-09", "2027-03-10", "2027-03-12", "2027-03-13"].map((d) => isShowing(n({}), d)), [false, true, true, false], "shows between its dates");
    eq([isShowing(n({ kind: "holiday" }), "2027-02-24"), isShowing(n({ kind: "holiday" }), "2027-02-23")], [true, false], "holiday announced 14 days ahead");
    eq([isShowing(n({ yearly: true }), "2031-03-11"), isShowing(n({ yearly: true }), "2031-03-13")], [true, false], "yearly on the same days");
    const newYear = n({ yearly: true, startsOn: "2027-12-31", endsOn: "2028-01-01" });
    eq(["2029-12-31", "2030-01-01", "2030-01-02"].map((d) => isShowing(newYear, d)), [true, true, false], "yearly across New Year");

    const saved = cleanNotice({ kind: "notice", title: "  Staff   meeting ", startsOn: "2027-01-01" });
    eq(typeof saved === "string" ? saved : [saved.title, saved.endsOn], ["Staff meeting", "2027-01-15"], "announcement lasts two weeks");
    eq(typeof cleanNotice({ kind: "notice", title: "x", startsOn: "2027-01-05", endsOn: "2027-01-01" }), "string", "end before start refused");
    eq(typeof cleanNotice({ kind: "party", title: "x", startsOn: "2027-01-05" }), "string", "unknown kind refused");
    eq(typeof cleanNotice({ kind: "greeting", title: "", startsOn: "2027-01-05" }), "string", "heading needed");

    eq([isBirthDate(29, 2), isBirthDate(31, 4), isBirthDate(0, 1), isBirthDate(1, 13)], [true, false, false, false], "real days only");
    eq([isBirthday(29, 2, "2027-02-28"), isBirthday(29, 2, "2028-02-28"), isBirthday(29, 2, "2028-02-29")], [true, false, true], "leap-day birthdays");
    eq(isBirthday(null, null, "2027-01-01"), false, "no birthday given");

    const task = (over: Partial<Parameters<typeof countProgress>[0][number]>) => ({ assigneeId: "me", workerId: null, dueDate: "2027-01-20", status: "open" as const, completedAt: null, ...over });
    eq(
      countProgress(
        [
          task({ status: "completed", completedAt: "2027-01-10T06:00:00Z" }),
          task({ status: "completed", completedAt: "2027-01-25T06:00:00Z" }),
          task({ status: "completed", completedAt: "2026-12-31T19:00:00Z", assigneeId: "boss", workerId: "me" }),
          task({ status: "completed", completedAt: "2026-12-30T06:00:00Z" }),
          task({}),
          task({ dueDate: "2027-01-31" }),
          task({ dueDate: "2027-02-01" }),
          task({ waiting: true }),
          task({ assigneeId: "other" }),
        ],
        "me",
        "2027-01-15"
      ),
      { done: 3, onTime: 2, left: 2 },
      "progress: this month in India time, credited to the preparer, client delays left out"
    );

    eq([chosen(ACCENTS, "teal"), chosen(ACCENTS, "orange"), chosen(ACCENTS, "<x>")], ["teal", undefined, undefined], "only offered colours");

    const { db, tables } = fakeDb();
    const [boss, mgr, clerk] = [["Boss", "super_admin"], ["Mgr", "manager"], ["Clerk", "staff"]].map(([name, role]) => {
      const p = { user_id: uid(), full_name: name, designation: "", role, active: true, birth_day: null, birth_month: null };
      tables.staff_profiles.push(p);
      return { id: p.user_id, name, role } as Me;
    });
    await rejects(H.noticeAction(db, mgr, { kind: "notice", title: "x", startsOn: "2027-01-01" }), 403, "only a Super Admin posts");
    const added = await H.noticeAction(db, boss, { kind: "greeting", title: "Happy New Year!", startsOn: "2027-01-01", yearly: true });
    await H.noticeAction(db, boss, { kind: "holiday", title: "Office closed", startsOn: "2027-01-10" });
    await H.noticeAction(db, boss, { id: added.notices[0].id, kind: "greeting", title: "Happy new year, all", startsOn: "2027-01-01", yearly: true });
    await rejects(H.saveBirthday(db, clerk, { day: "31", month: "2" }), 400, "impossible birthday refused");
    await H.saveBirthday(db, clerk, { day: "1", month: "1" });

    const home = await H.loadHome(db, mgr, "2027-01-01");
    eq([home.ready, home.greetings.map((g) => g.title), home.notices.map((x) => x.title)], [true, ["Happy new year, all"], ["Office closed"]], "dashboard shows greeting and coming holiday");
    eq([home.myBirthday, home.birthdays], [false, ["Clerk"]], "colleague's birthday");
    eq((await H.loadHome(db, clerk, "2027-01-01")).myBirthday, true, "own birthday");
    await H.noticeAction(db, boss, { action: "delete", id: added.notices[0].id });
    eq((await H.listNotices(db)).length, 1, "deleted");

    const done = { id: uid(), title: "GSTR-1", status: "completed", assignee_id: clerk.id, worker_id: null, completed_at: new Date().toISOString(), due_date: null };
    const own = { ...done, id: uid(), assignee_id: mgr.id };
    const pending = { ...done, id: uid(), status: "open", completed_at: null };
    tables.tasks.push(done, own, pending);
    await rejects(H.appreciate(db, clerk, { taskId: done.id }), 403, "staff cannot send appreciation");
    await rejects(H.appreciate(db, mgr, { taskId: own.id }), 400, "not to yourself");
    await rejects(H.appreciate(db, mgr, { taskId: pending.id }), 400, "only for finished work");
    eq(await H.appreciationState(db, mgr, done.id), { toName: "Clerk", sent: false }, "can send");
    await H.appreciate(db, mgr, { taskId: done.id, message: " Great  work " });
    await rejects(H.appreciate(db, mgr, { taskId: done.id }), 409, "once per task");
    const got = (await H.loadHome(db, clerk)).appreciations;
    eq(got.map((a) => [a.from, a.taskTitle, a.message]), [["Mgr", "GSTR-1", "Great work"]], "reaches the person who did it");
    eq((await H.loadHome(db, boss)).appreciations.length, 0, "and nobody else");
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main();
