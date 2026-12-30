// Tests for the task rules, permissions and monthly repeat. Runs against a
// small in-memory stand-in for the database, so it needs no Supabase.
import type { SupabaseClient } from "@supabase/supabase-js";
import { bucketOf, dueDateFor, isDate, periodsAfter, todayIST, type Me, type TaskDetail } from "../src/lib/tasks/rules";
import * as T from "../src/lib/tasks/server";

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

function fakeDb() {
  const tables: Record<string, Row[]> = {
    staff_profiles: [], task_groups: [], checklist_presets: [], task_series: [],
    tasks: [], task_checklist_items: [], task_events: [],
  };
  const defaults: Record<string, () => Row> = {
    task_groups: () => ({ id: uid() }),
    checklist_presets: () => ({ id: uid() }),
    task_series: () => ({ id: uid(), active: true }),
    tasks: () => ({
      id: uid(), client_name: "", notes: "", preset_name: "", status: "open", completed_at: null,
      completed_by_name: null, series_id: null, period: null, created_at: new Date().toISOString(),
    }),
    task_checklist_items: () => ({ id: uid(), done: false, done_by_name: null, done_at: null }),
    task_events: () => ({ id: ++seq, created_at: new Date().toISOString() }),
  };
  const unique: Record<string, string[]> = {
    tasks: ["series_id", "period"], task_groups: ["name"], checklist_presets: ["group_id", "name"],
  };
  const clashes = (table: string, row: Row, self?: Row) => {
    const cols = unique[table];
    if (!cols || cols.some((c) => row[c] === null || row[c] === undefined)) return false;
    return tables[table].some((r) => r !== self && cols.every((c) => r[c] === row[c]));
  };

  function from(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    const orders: [string, boolean][] = [];
    let op: "select" | "insert" | "update" | "delete" = "select";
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
      for (const [col, asc] of [...orders].reverse()) {
        rows = [...rows].sort((a, b) => (a[col] === b[col] ? 0 : (a[col] ?? "~") > (b[col] ?? "~") === asc ? 1 : -1));
      }
      if (slice) rows = rows.slice(slice[0], slice[1] + 1);
      const out = rows.map((r) => {
        const copy = structuredClone(r);
        for (const child of ["task_checklist_items", "task_events"]) {
          if (columns.includes(`${child}(`)) copy[child] = structuredClone(tables[child].filter((c) => c.task_id === r.id));
        }
        return copy;
      });
      return { data: one ? (out[0] ?? null) : out, error: null };
    };

    const q: any = {
      select: (c = "*") => ((columns = c), q),
      insert: (p: unknown) => ((op = "insert"), (payload = p), q),
      update: (p: unknown) => ((op = "update"), (payload = p), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      lt: (c: string, v: any) => (filters.push((r) => r[c] < v), q),
      gte: (c: string, v: any) => (filters.push((r) => r[c] >= v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      order: (c: string, o?: { ascending?: boolean }) => (orders.push([c, o?.ascending !== false]), q),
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
  eq(dueDateFor("2027-02", 31), "2027-02-28", "due day clamps to February");
  eq(dueDateFor("2028-02", 30), "2028-02-29", "leap year");
  eq(dueDateFor("2027-04", 11), "2027-04-11", "normal due day");
  eq(periodsAfter("2026-11", "2027-02"), ["2026-12", "2027-01", "2027-02"], "months across a year end");
  eq(periodsAfter("2027-03", "2027-01"), [], "no months when already ahead");
  eq(periodsAfter("2024-01", "2027-01").length, 12, "backfill is capped");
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
  const base = { title: "GSTR-1", clientName: "ABC Traders", groupId: g.id, presetName: "GSTR-1", items: presets[0].items, assigneeId: asha.id };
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
  await T.generateMonthly(db, "2027-01-15");
  eq(tables.tasks.length, 1, "no second copy in the first month");
  await T.generateMonthly(db, "2027-03-02");
  eq(tables.tasks.map((t) => t.due_date), ["2027-01-31", "2027-02-28", "2027-03-31"], "one copy a month, day kept");
  await Promise.all([T.generateMonthly(db, "2027-04-01"), T.generateMonthly(db, "2027-04-01")]);
  eq(tables.tasks.length, 4, "two visitors at once make one copy");
  eq(tables.task_checklist_items.length, 8, "each copy has its own checklist");
  await T.deleteTask(db, boss, tables.tasks[3].id);
  await T.generateMonthly(db, "2027-04-20");
  eq(tables.tasks.length, 3, "a deleted copy stays deleted");
  eq((await T.getTask(db, mgr, m.id) as { task: TaskDetail }).task.repeating, true, "shows as repeating");
  await T.updateTask(db, asha, m.id, { action: "transfer", toId: binu.id, future: true });
  eq(tables.task_series[0].assignee_id, asha.id, "staff cannot move future months");
  await T.updateTask(db, mgr, m.id, { action: "transfer", toId: asha.id });
  await T.updateTask(db, mgr, m.id, { action: "transfer", toId: binu.id, future: true });
  eq(tables.task_series[0].assignee_id, binu.id, "manager can move future months");
  tables.staff_profiles.find((p) => p.user_id === binu.id)!.active = false;
  await T.generateMonthly(db, "2027-05-01");
  eq(tables.tasks.at(-1)!.assignee_id, null, "deactivated holder leaves the copy unassigned");
  await rejects(T.createTask(db, mgr, { ...base, assigneeId: binu.id }), 400, "cannot assign to a deactivated person");
  await T.updateTask(db, mgr, m.id, { action: "stop-repeat" });
  await T.generateMonthly(db, "2027-09-01");
  eq(tables.tasks.length, 4, "stopped series makes no more");

  // ---------- export ----------
  eq((await T.exportTasks(db, asha)).length, tables.tasks.filter((t) => t.assignee_id === asha.id).length, "staff export only their own");
  eq((await T.exportTasks(db, boss)).length, 4, "super admin exports everything");

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main();
