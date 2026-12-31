import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_DEPTH,
  MAX_ITEMS,
  canManage,
  canWorkOn,
  cleanItems,
  cleanNotes,
  cleanSteps,
  checkerLabel,
  effectiveChecker,
  holderFor,
  isCheckerRole,
  waitingRole,
  lockReason,
  undoFor,
  cleanText,
  FREQUENCIES,
  comingPeriods,
  creationDate,
  dueDateOf,
  duePeriods,
  isFrequency,
  periodStart,
  shiftPeriod,
  startingPeriod,
  formatDate,
  groupChain,
  groupPath,
  isDate,
  isSuper,
  isUuid,
  todayIST,
  toRole,
  type Board,
  type ExportRow,
  type Group,
  type Me,
  type Person,
  type Preset,
  type Repeat,
  type Schedule,
  type Step,
  type TickState,
  type TaskDetail,
  type TaskSummary,
} from "./rules";

// Every database read and write for tasks, with the permission check beside it.
// The caller passes the signed-in person; nothing about them comes from the
// request body.

export class TaskError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export const SETUP_MESSAGE =
  "Task management isn't set up yet. Run supabase/task-manager.sql in the Supabase SQL Editor.";

type DbError = { code?: string; message: string } | null;
// Rows come back untyped: the project has no generated database types.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

export function check(res: { data: any; error: DbError }, duplicate = "That name already exists."): any {
  const code = res.error?.code;
  if (!res.error) return res.data;
  if (code === "42P01" || code === "42703" || code === "PGRST204" || code === "PGRST205") {
    throw new TaskError(503, SETUP_MESSAGE);
  }
  if (code === "23505") throw new TaskError(409, duplicate);
  console.error("tasks db error:", code, res.error.message);
  throw new TaskError(500, "Something went wrong. Please try again.");
}

// Supabase returns at most 1000 rows a request, so long lists are read in pages.
export async function readAll(page: (from: number, to: number) => PromiseLike<{ data: any; error: DbError }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await page(from, from + 999)) as Row[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export function requireManager(me: Me) {
  if (!canManage(me.role)) throw new TaskError(403, "Only a Super Admin or Manager can do that.");
}

export async function loadPeople(db: SupabaseClient): Promise<Person[]> {
  const rows = check(await db.from("staff_profiles").select("*").order("full_name")) as Row[];
  return rows.map((p) => ({
    id: p.user_id,
    name: p.full_name,
    designation: p.designation,
    role: toRole(p.role),
    active: p.active,
  }));
}

export async function loadGroups(db: SupabaseClient): Promise<Group[]> {
  // "*" and these sort columns exist both before and after sub-groups are added.
  const rows = check(await db.from("task_groups").select("*").order("created_at").order("name")) as Row[];
  return rows.map((g) => ({ id: g.id, name: g.name, parentId: g.parent_id ?? null }));
}

export async function loadPresets(db: SupabaseClient): Promise<Preset[]> {
  const rows = check(await db.from("checklist_presets").select("*").order("created_at").order("name")) as Row[];
  return rows.map((p) => {
    const steps = cleanSteps(p.items, p.checkers);
    return { id: p.id, groupId: p.group_id, name: p.name, items: steps.map((s) => s.label), checkers: steps.map((s) => s.checker) };
  });
}

// Who is looking, for working out what they may tick.
type Viewer = { me: Me; people: Person[] };

const tickState = (i: Row): TickState => ({
  id: i.id,
  label: i.label,
  position: i.position,
  done: i.done,
  doneById: i.done_by_id ?? null,
  doneBy: i.done_by_name,
  doneAt: i.done_at,
  checker: i.checker ?? null,
});

export const tickStates = (t: Row) => ((t.task_checklist_items ?? []) as Row[]).map(tickState).sort((a, b) => a.position - b.position);

export function summary(t: Row, series: Row | undefined, viewer: Viewer | null, inList = true): TaskSummary {
  const items = tickStates(t);
  return {
    id: t.id,
    title: t.title,
    clientName: t.client_name,
    clientCode: t.client_code ?? null,
    groupId: t.group_id,
    assigneeId: t.assignee_id,
    dueDate: t.due_date,
    status: t.status,
    completedAt: t.completed_at,
    repeat: t.series_id ? (series ? scheduleOf(series).frequency : "monthly") : null,
    done: items.filter((i) => i.done).length,
    total: items.length,
    workerId: t.worker_id ?? null,
    waitingClient: t.status === "open" && t.waiting_since ? { since: t.waiting_since, note: t.waiting_note ?? "" } : null,
    waitingFor: viewer && t.status === "open" ? waitingRole(items, t.assignee_id, viewer.people) : null,
    undo: viewer && t.status === "open" ? undoFor(viewer.me, items, t.assignee_id, viewer.people, inList) : null,
  };
}

function detail(t: Row, series: Row | undefined, viewer: Viewer | null): TaskDetail {
  const items = tickStates(t);
  const events = [...(t.task_events as Row[])].sort((a, b) => a.id - b.id);
  return {
    ...summary(t, series, viewer, false),
    notes: t.notes,
    presetName: t.preset_name,
    createdBy: t.created_by_name,
    createdAt: t.created_at,
    completedBy: t.completed_by_name,
    repeating: Boolean(series?.active),
    schedule: series ? scheduleOf(series) : null,
    items: items.map((i) => ({
      id: i.id,
      label: i.label,
      done: i.done,
      doneBy: i.doneBy,
      doneAt: i.doneAt,
      checker: i.checker,
      locked: viewer ? lockReason(viewer.me, i, items, t.assignee_id, viewer.people) : null,
    })),
    history: events.map((e) => ({ id: e.id, who: e.actor_name, kind: e.kind, detail: e.detail, at: e.created_at })),
  };
}

async function addEvent(db: SupabaseClient, taskId: string, who: string, kind: string, text = "") {
  check(await db.from("task_events").insert({ task_id: taskId, actor_name: who, kind, detail: text }));
}

// Creates a task with its checklist. Returns null if this month's copy of a
// repeating task already exists.
async function insertTask(db: SupabaseClient, row: Row, steps: Step[], people: Person[]): Promise<string | null> {
  // If the first step is someone's to tick, the task starts with them.
  const holder = holderFor(steps[0]?.checker ?? null, row.assignee_id, row.assignee_id, people);
  if (holder && holder !== row.assignee_id) row = { ...row, assignee_id: holder, worker_id: row.assignee_id };
  const res = await db.from("tasks").insert(row).select("id").single();
  if (res.error?.code === "23505") return null;
  const id = ((row.worker_id ? checkCheckerWrite(res) : check(res)) as Row).id as string;
  if (steps.length) {
    // The checker column is only sent where it is used, so that tasks can still
    // be made before the fifth script has added it.
    const { error } = await db
      .from("task_checklist_items")
      .insert(steps.map((s, position) => ({ task_id: id, position, label: s.label, ...(s.checker ? { checker: s.checker } : {}) })));
    if (error) {
      await db.from("tasks").delete().eq("id", id);
      if (steps.some((s) => s.checker)) checkCheckerWrite({ data: null, error });
      check({ data: null, error });
    }
  }
  return id;
}

/** The schedule of a stored series. Old rows have no frequency: they are monthly, made on day 1. */
const scheduleOf = (s: Row): Schedule => ({
  frequency: isFrequency(s.frequency) ? s.frequency : "monthly",
  createMonth: s.create_month ?? 1,
  createDay: s.create_day ?? 1,
  dueMonth: s.due_month ?? 1,
  dueDay: s.due_day,
});

/** Makes the copies that have become due. Returns the ids of the new tasks. */
export async function generateRepeats(db: SupabaseClient, today = todayIST()): Promise<string[]> {
  // Read in pages: one request stops at 1,000 rows.
  const series = await readAll((from, to) => db.from("task_series").select("*").eq("active", true).order("id").range(from, to));
  const due = series
    .map((s) => ({ s, schedule: scheduleOf(s), periods: duePeriods(s.last_period, scheduleOf(s), today) }))
    .filter((d) => d.periods.length);
  if (!due.length) return [];
  const people = await loadPeople(db);
  const active = new Set(people.filter((p) => p.active).map((p) => p.id));
  const made: string[] = [];
  for (const { s, schedule, periods } of due) {
    const assignee = active.has(s.assignee_id) ? s.assignee_id : null;
    for (const period of periods) {
      const id = await insertTask(
        db,
        {
          title: s.title,
          client_name: s.client_name,
          ...(s.client_code ? { client_code: s.client_code } : {}),
          notes: s.notes,
          group_id: s.group_id,
          preset_name: s.preset_name,
          assignee_id: assignee,
          created_by_name: "Repeating task",
          due_date: dueDateOf(period, schedule),
          series_id: s.id,
          period,
        },
        cleanSteps(s.items, s.checkers),
        people
      );
      if (id) {
        await addEvent(db, id, "Repeating task", "created");
        made.push(id);
      }
    }
    const last = periods[periods.length - 1];
    check(await db.from("task_series").update({ last_period: last }).eq("id", s.id).lt("last_period", last));
  }
  return made;
}

const loadSeries = (db: SupabaseClient) =>
  readAll((from, to) => db.from("task_series").select("*").order("created_at").order("id").range(from, to));

const LIST_COLUMNS = "*, task_checklist_items(*)";
const FULL_COLUMNS = "*, task_checklist_items(*), task_events(*)";

async function recentTransfers(db: SupabaseClient): Promise<Board["transfers"]> {
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const events = check(
    await db
      .from("task_events")
      .select("*")
      .eq("kind", "transferred")
      .gte("created_at", since)
      .order("id", { ascending: false })
      .range(0, 9)
  ) as Row[];
  if (!events.length) return [];
  const titles = check(
    await db.from("tasks").select("id, title, client_name").in("id", events.map((e) => e.task_id))
  ) as Row[];
  const byId = new Map(titles.map((t) => [t.id, [t.title, t.client_name].filter(Boolean).join(" · ")]));
  return events.map((e) => ({
    taskId: e.task_id,
    title: byId.get(e.task_id) ?? "Task",
    who: e.actor_name,
    detail: e.detail,
    at: e.created_at,
  }));
}

// Office staff see the tasks with them, and the ones they prepared that are now
// with someone else for checking.
const ownedBy = <Q extends { eq(c: string, v: string): Q; or(f: string): Q }>(q: Q, id: string, worker: boolean): Q =>
  worker ? q.or(`assignee_id.eq.${id},worker_id.eq.${id}`) : q.eq("assignee_id", id);

// The worker column arrives with the fifth script; until then, ask without it.
async function withWorker<T>(read: (worker: boolean) => Promise<T>): Promise<T> {
  try {
    return await read(true);
  } catch (err) {
    if (err instanceof TaskError && err.status === 503) return read(false);
    throw err;
  }
}

export async function loadBoard(db: SupabaseClient, me: Me, onCreated?: (ids: string[]) => void): Promise<Board> {
  // Runs first, so repeating tasks that are due appear in the lists below.
  const created = await generateRepeats(db);
  if (created.length) onCreated?.(created);
  const mine = !canManage(me.role);

  // Everything else is read at the same time, not one after another.
  const [open, completed, transfers, people, groups, presets, series] = await Promise.all([
    withWorker((worker) =>
      readAll((from, to) => {
        let q = db.from("tasks").select(LIST_COLUMNS).eq("status", "open");
        if (mine) q = ownedBy(q, me.id, worker);
        return q.order("due_date").order("id").range(from, to);
      })
    ),
    withWorker(async (worker) => {
      let q = db.from("tasks").select(LIST_COLUMNS).eq("status", "completed");
      if (mine) q = ownedBy(q, me.id, worker);
      return check(await q.order("completed_at", { ascending: false }).range(0, 99)) as Row[];
    }),
    mine ? Promise.resolve([] as Board["transfers"]) : recentTransfers(db),
    loadPeople(db),
    loadGroups(db),
    mine ? Promise.resolve([] as Board["presets"]) : loadPresets(db),
    loadSeries(db),
  ]);

  const byId = new Map(series.map((x) => [x.id, x]));
  const repeats: Repeat[] = mine
    ? []
    : series
        .filter((x) => x.active)
        .map((x) => {
          const schedule = scheduleOf(x);
          return {
            ...schedule,
            id: x.id,
            title: x.title,
            clientName: x.client_name,
            clientCode: x.client_code ?? null,
            assigneeId: x.assignee_id,
            nextDate: creationDate(comingPeriods(x.last_period, schedule, 1)[0], schedule),
          };
        })
        .sort((a, b) => a.nextDate.localeCompare(b.nextDate) || a.title.localeCompare(b.title));

  const tasks = [...open, ...completed].map((t) => summary(t, byId.get(t.series_id), { me, people }));
  return { me, today: todayIST(), tasks, people, groups, presets, transfers, repeats };
}

const canOpen = (me: Me, t: Row) => canWorkOn(me.role, me.id, t.assignee_id) || t.worker_id === me.id;

// Loads a task the person is allowed to open. Someone else's task looks the
// same as a missing one.
async function findTask(db: SupabaseClient, me: Me, id: string): Promise<Row> {
  if (!isUuid(id)) throw new TaskError(404, "Task not found.");
  const t = check(await db.from("tasks").select(FULL_COLUMNS).eq("id", id).maybeSingle()) as Row;
  if (!t || !canOpen(me, t)) throw new TaskError(404, "Task not found.");
  return t;
}

export async function getTask(db: SupabaseClient, me: Me, id: string) {
  const t = await findTask(db, me, id);
  const [series, people, groups] = await Promise.all([
    (async () => {
      if (!t.series_id) return undefined;
      return (check(await db.from("task_series").select("*").eq("id", t.series_id).maybeSingle()) as Row) ?? undefined;
    })(),
    loadPeople(db),
    loadGroups(db),
  ]);
  return { me, task: detail(t, series, { me, people }), people, groups };
}

/** Who to tell after a step changes: the new holder, everyone in a position, or both. */
export type HandOff = { moved: boolean; waiting: boolean };

// Puts the task with whoever its next step belongs to: the named checker, or
// back with the person preparing it once the checking is done. `before` is what
// the next step was, so that nobody is told twice about the same one.
async function allocate(db: SupabaseClient, me: Me, id: string, before: TickState | undefined, onHandOff?: (h: HandOff) => void) {
  const t = check(await db.from("tasks").select("*, task_checklist_items(*)").eq("id", id).maybeSingle()) as Row;
  const items = t ? tickStates(t) : [];
  const next = items.find((i) => !i.done);
  if (!next) return;
  const people = await loadPeople(db);
  const worker: string | null = t.worker_id ?? t.assignee_id;
  const holder = holderFor(next.checker, t.assignee_id, worker, people);
  const moved = holder !== t.assignee_id && people.some((p) => p.id === holder && p.active);
  if (moved) {
    check(await db.from("tasks").update({ assignee_id: holder, worker_id: holder === worker ? null : worker }).eq("id", id));
  }
  const role = waitingRole(items, moved ? holder : t.assignee_id, people);
  const waiting = Boolean(role) && (before?.id !== next.id || before?.checker !== next.checker);
  if (!moved && !waiting) return;
  const name = (who: string | null) => people.find((p) => p.id === who)?.name ?? "Unassigned";
  const what = [moved ? `${name(t.assignee_id)} → ${name(holder)}` : "", waiting ? `waiting for ${checkerLabel(people, role!)}` : ""];
  await addEvent(db, id, me.name, "passed on", `${what.filter(Boolean).join("; ")}, for "${next.label}"`);
  onHandOff?.({ moved, waiting });
}

export const WAITING_SETUP_MESSAGE =
  "Marking a task as waiting for the client isn't set up yet. Run supabase/task-manager-6.sql in the Supabase SQL Editor.";

export const CHECKER_SETUP_MESSAGE =
  "Choosing who ticks an item isn't set up yet. Run supabase/task-manager-5.sql in the Supabase SQL Editor.";

function checkCheckerWrite<T>(res: { data: T; error: { code?: string; message: string } | null }, duplicate?: string) {
  if (["PGRST204", "42703"].includes(res.error?.code ?? "")) throw new TaskError(503, CHECKER_SETUP_MESSAGE);
  return check(res, duplicate);
}

// Only Managers and Super Admins can be named to tick an item.
function namedCheckers(steps: Step[], people: Person[]): Step[] {
  for (const s of steps) {
    if (s.checker && !isCheckerRole(s.checker) && !people.some((p) => p.id === s.checker && p.active && canManage(p.role))) {
      throw new TaskError(400, "Only a Manager or Super Admin can be chosen to tick an item.");
    }
  }
  return steps;
}

// The steps of a new task. A Super Admin chooses who ticks each one; for a
// Manager that comes from the checklist, whose named steps must stay.
async function newSteps(db: SupabaseClient, me: Me, body: Row, people: Person[]): Promise<Step[]> {
  const typed = cleanSteps(body?.items, isSuper(me.role) ? body?.checkers : []);
  if (isSuper(me.role)) return namedCheckers(typed, people);
  if (!isUuid(body?.presetId)) return typed;
  const preset = check(await db.from("checklist_presets").select("*").eq("id", body.presetId).maybeSingle()) as Row;
  const named = cleanSteps(preset?.items, preset?.checkers).filter((s) => s.checker);
  for (const step of named) {
    const match = typed.find((s) => s.label === step.label && !s.checker);
    if (!match) throw new TaskError(403, `Only a Super Admin can change or remove "${step.label}".`);
    match.checker = step.checker;
  }
  return typed;
}

async function activePerson(db: SupabaseClient, id: unknown): Promise<Person> {
  const person = (await loadPeople(db)).find((p) => p.id === id && p.active);
  if (!person) throw new TaskError(400, "Choose who the task is for.");
  return person;
}

async function groupOrNull(db: SupabaseClient, id: unknown): Promise<string | null> {
  if (!id) return null;
  const group = (await loadGroups(db)).find((g) => g.id === id);
  if (!group) throw new TaskError(400, "That group no longer exists.");
  return group.id;
}

// Every task belongs to a client from the list, which supplies the name.
async function clientFields(db: SupabaseClient, code: unknown) {
  const wanted = cleanText(code, 30);
  if (!wanted) throw new TaskError(400, "Choose a client from the list.");
  const c = check(await db.from("clients").select("*").eq("client_code", wanted).maybeSingle()) as Row;
  if (!c) throw new TaskError(400, "That client is no longer in the client list.");
  return { client_name: c.name as string, client_code: c.client_code as string };
}

export const REPEAT_SETUP_MESSAGE =
  "This repeat option isn't set up yet. Run supabase/task-manager-4.sql in the Supabase SQL Editor.";

// Columns the fourth script adds. A plain monthly schedule made on day 1 is
// what the older table already means, so it can be saved without them.
const allScheduleColumns = (s: Schedule) => ({
  frequency: s.frequency,
  create_month: s.createMonth,
  create_day: s.createDay,
  due_month: s.dueMonth,
  due_day: s.dueDay,
});
const scheduleColumns = (s: Schedule) =>
  s.frequency === "monthly" && s.createDay === 1 ? { due_day: s.dueDay } : allScheduleColumns(s);

function checkScheduleWrite<T>(res: { data: T; error: { code?: string; message: string } | null }) {
  // A column the fourth script adds is missing.
  if (["PGRST204", "42703"].includes(res.error?.code ?? "")) throw new TaskError(503, REPEAT_SETUP_MESSAGE);
  return check(res);
}

function cleanSchedule(raw: Row): Schedule {
  const frequency: unknown = raw?.frequency;
  if (!isFrequency(frequency)) throw new TaskError(400, "Choose how often the task repeats.");
  const { unit, months } = FREQUENCIES[frequency];
  const whole = (v: unknown, max: number, message: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > max) throw new TaskError(400, message);
    return n;
  };
  const month = (v: unknown) => (months === 1 ? 1 : whole(v, months, `Choose a month within the ${unit}.`));
  return {
    frequency,
    createMonth: month(raw.createMonth),
    createDay: whole(raw.createDay, 31, "The creation day must be from 1 to 31."),
    dueMonth: month(raw.dueMonth),
    dueDay: whole(raw.dueDay, 31, "The due day must be from 1 to 31."),
  };
}

export async function createTask(db: SupabaseClient, me: Me, body: Row, today = todayIST()) {
  requireManager(me);
  const title = cleanText(body?.title, 200);
  if (!title) throw new TaskError(400, "Enter a task title.");
  // A page left open from before sends "monthly": the same as monthly, made on day 1.
  const legacy = !body?.repeat && body?.monthly === true;
  const createNow = !body?.repeat || body.repeat.createNow !== false;
  const dueDate = createNow ? body?.dueDate || null : null;
  if (dueDate && !isDate(dueDate)) throw new TaskError(400, "Enter a valid due date.");
  if ((legacy || body?.repeat) && createNow && !dueDate) throw new TaskError(400, "A repeating task needs a due date.");
  const schedule = body?.repeat
    ? cleanSchedule(body.repeat)
    : legacy
      ? cleanSchedule({ frequency: "monthly", createDay: 1, dueDay: Number(dueDate.slice(8)) })
      : null;

  const assignee = await activePerson(db, body?.assigneeId);
  const shared = {
    title,
    ...(await clientFields(db, body?.clientCode)),
    notes: cleanNotes(body?.notes),
    group_id: await groupOrNull(db, body?.groupId),
    preset_name: cleanText(body?.presetName, 100),
    assignee_id: assignee.id,
  };
  const people = await loadPeople(db);
  const steps = await newSteps(db, me, body, people);
  const items = steps.map((s) => s.label);

  let seriesId: string | null = null;
  let period: string | null = null;
  if (schedule) {
    if (createNow) period = periodStart(legacy ? dueDate : today, schedule.frequency);
    const last = period ?? startingPeriod(schedule, today);
    const checkers = steps.some((x) => x.checker) ? { checkers: steps.map((x) => x.checker) } : {};
    const s = (steps.some((x) => x.checker) ? checkCheckerWrite : checkScheduleWrite)(
      await db
        .from("task_series")
        .insert({ ...shared, items, ...checkers, ...scheduleColumns(schedule), last_period: last })
        .select("id")
        .single()
    ) as Row;
    seriesId = s.id;
    // Nothing to add yet: the first copy is made on the next creation day.
    if (!createNow) return { id: "", next: creationDate(shiftPeriod(last, schedule.frequency, 1), schedule) };
  }

  let id: string | null;
  try {
    id = await insertTask(db, { ...shared, due_date: dueDate, created_by_name: me.name, series_id: seriesId, period }, steps, people);
  } catch (err) {
    if (seriesId) await db.from("task_series").delete().eq("id", seriesId);
    throw err;
  }
  const opening = steps[0]?.checker ?? null;
  const holder = holderFor(opening, assignee.id, assignee.id, people);
  const rule = effectiveChecker(opening, people);
  const first =
    holder !== assignee.id
      ? `; first step with ${people.find((p) => p.id === holder)?.name}`
      : isCheckerRole(rule) && assignee.role !== rule
        ? `; first step for ${checkerLabel(people, rule)}`
        : "";
  await addEvent(db, id!, me.name, "created", `Assigned to ${assignee.name}${first}`);
  return { id: id! };
}

/** Changes or stops a repeating schedule. Tasks already made are left alone. */
export async function repeatAction(db: SupabaseClient, me: Me, body: Row, today = todayIST()) {
  requireManager(me);
  if (!isUuid(body?.id)) throw new TaskError(404, "That repeating task no longer exists.");
  const s = check(await db.from("task_series").select("*").eq("id", body.id).maybeSingle()) as Row;
  if (!s || !s.active) throw new TaskError(404, "That repeating task no longer exists.");

  if (body?.action === "stop") {
    check(await db.from("task_series").update({ active: false }).eq("id", s.id));
  } else if (body?.action === "edit") {
    const schedule = cleanSchedule(body);
    // If this period has had its copy, the next one comes next period.
    // If not, it is made on the new creation day (at once if that has passed).
    const current = periodStart(today, schedule.frequency);
    const last = s.last_period >= current ? current : shiftPeriod(current, schedule.frequency, -1);
    checkScheduleWrite(
      await db
        .from("task_series")
        .update({ ...allScheduleColumns(schedule), last_period: last })
        .eq("id", s.id)
        .select("id")
    );
  } else {
    throw new TaskError(400, "Unknown action.");
  }
  return { ok: true };
}

export async function updateTask(db: SupabaseClient, me: Me, id: string, body: Row, onHandOff?: (h: HandOff) => void) {
  const t = await findTask(db, me, id);
  const action = cleanText(body?.action, 30);
  const items = t.task_checklist_items as Row[];
  // Someone who only prepared it can look, and take back their own ticks.
  const holding = canWorkOn(me.role, me.id, t.assignee_id);
  const before = tickStates(t).find((i) => !i.done);
  const withOther = "This task is with someone else now.";

  if (action === "reopen") {
    requireManager(me);
    if (t.status !== "completed") throw new TaskError(400, "This task is already open.");
    check(await db.from("tasks").update({ status: "open", completed_at: null, completed_by_name: null }).eq("id", id));
    await addEvent(db, id, me.name, "reopened");
    return getTask(db, me, id);
  }

  if (action === "stop-repeat") {
    requireManager(me);
    if (!t.series_id) throw new TaskError(400, "This task doesn't repeat.");
    check(await db.from("task_series").update({ active: false }).eq("id", t.series_id));
    await addEvent(db, id, me.name, "edited", "Stopped repeating");
    return getTask(db, me, id);
  }

  if (t.status !== "open") throw new TaskError(400, "This task is completed. It must be reopened first.");

  if (action === "tick") {
    const item = items.find((i) => i.id === body?.itemId);
    if (!item) throw new TaskError(404, "That checklist item no longer exists.");
    const done = body?.done === true;
    if (item.done !== done) {
      const all = tickStates(t);
      const locked = lockReason(me, all.find((i) => i.id === item.id)!, all, t.assignee_id, await loadPeople(db));
      if (locked) throw new TaskError(403, `${locked}.`);
      check(
        await db
          .from("task_checklist_items")
          .update({
            done,
            done_by_name: done ? me.name : null,
            done_at: done ? new Date().toISOString() : null,
            ...("done_by_id" in item ? { done_by_id: done ? me.id : null } : {}),
          })
          .eq("id", item.id)
      );
      await addEvent(db, id, me.name, done ? "ticked" : "unticked", item.label);
      await allocate(db, me, id, before, onHandOff);
    }
    return getTask(db, me, id);
  }

  if (action === "wait-client" || action === "client-received") {
    if (!holding) throw new TaskError(403, withOther);
    // The columns arrive with the sixth script.
    if (!("waiting_since" in t)) throw new TaskError(503, WAITING_SETUP_MESSAGE);
    if (action === "wait-client") {
      const note = cleanText(body?.note, 200);
      if (!note) throw new TaskError(400, "Type what is pending from the client.");
      check(await db.from("tasks").update({ waiting_since: t.waiting_since ?? todayIST(), waiting_note: note }).eq("id", id));
      await addEvent(db, id, me.name, "marked waiting for client", note);
    } else {
      if (!t.waiting_since) throw new TaskError(400, "This task isn't waiting for the client.");
      const days = Math.max(0, Math.round((Date.parse(todayIST()) - Date.parse(t.waiting_since)) / 86400000));
      check(await db.from("tasks").update({ waiting_since: null, waiting_note: "" }).eq("id", id));
      await addEvent(db, id, me.name, "marked received from client", days ? `after ${days} day${days === 1 ? "" : "s"}` : "");
    }
    return getTask(db, me, id);
  }

  if (action === "transfer") {
    if (!holding) throw new TaskError(403, withOther);
    const to = await activePerson(db, body?.toId);
    if (to.id === t.assignee_id) throw new TaskError(400, `The task is already with ${to.name}.`);
    const from = (await loadPeople(db)).find((p) => p.id === t.assignee_id)?.name ?? "Unassigned";
    const note = cleanText(body?.note, 300);
    // Whoever it is handed to now prepares it, unless the next step is theirs to check.
    const next = tickStates(t).find((i) => !i.done);
    const rule = effectiveChecker(next?.checker ?? null, await loadPeople(db));
    const keepWorker = rule === to.id || rule === to.role;
    check(
      await db
        .from("tasks")
        .update({ assignee_id: to.id, ...("worker_id" in t && !keepWorker ? { worker_id: null } : {}) })
        .eq("id", id)
    );
    if (body?.future === true && t.series_id && canManage(me.role)) {
      check(await db.from("task_series").update({ assignee_id: to.id }).eq("id", t.series_id));
    }
    await addEvent(db, id, me.name, "transferred", `${from} → ${to.name}${note ? `: ${note}` : ""}`);
    // Office staff can no longer open a task they've handed over.
    return canOpen(me, { ...t, assignee_id: to.id, worker_id: keepWorker ? t.worker_id : null }) ? getTask(db, me, id) : { transferred: true };
  }

  if (action === "complete") {
    if (!holding) throw new TaskError(403, withOther);
    const left = items.filter((i) => !i.done).length;
    if (left) throw new TaskError(400, `Tick every checklist item first (${left} left).`);
    check(
      await db
        .from("tasks")
        .update({
          status: "completed",
          completed_at: new Date().toISOString(),
          completed_by_name: me.name,
          ...(t.waiting_since ? { waiting_since: null, waiting_note: "" } : {}),
        })
        .eq("id", id)
    );
    await addEvent(db, id, me.name, "completed");
    return getTask(db, me, id);
  }

  // Everything below changes what the task is, so it is for managers only.
  requireManager(me);

  if (action === "add-item") {
    const label = cleanText(body?.label, 200);
    if (!label) throw new TaskError(400, "Type the checklist item.");
    if (items.length >= MAX_ITEMS) throw new TaskError(400, `A checklist can have up to ${MAX_ITEMS} items.`);
    const position = items.reduce((max, i) => Math.max(max, i.position + 1), 0);
    check(await db.from("task_checklist_items").insert({ task_id: id, position, label }));
    await addEvent(db, id, me.name, "edited", `Added item: ${label}`);
    await allocate(db, me, id, before, onHandOff);
  } else if (action === "remove-item") {
    const item = items.find((i) => i.id === body?.itemId);
    if (!item) throw new TaskError(404, "That checklist item no longer exists.");
    if (item.checker && !isSuper(me.role)) {
      throw new TaskError(403, "Only a Super Admin can remove an item that a set person ticks.");
    }
    check(await db.from("task_checklist_items").delete().eq("id", item.id));
    await addEvent(db, id, me.name, "edited", `Removed item: ${item.label}`);
    await allocate(db, me, id, before, onHandOff);
  } else if (action === "set-checker") {
    if (!isSuper(me.role)) throw new TaskError(403, "Only a Super Admin can choose who ticks an item.");
    const item = items.find((i) => i.id === body?.itemId);
    if (!item) throw new TaskError(404, "That checklist item no longer exists.");
    const people = await loadPeople(db);
    const [step] = namedCheckers(cleanSteps([item.label], [body?.checker || null]), people);
    checkCheckerWrite(await db.from("task_checklist_items").update({ checker: step.checker }).eq("id", item.id).select("id"));
    // Later copies of a repeating task follow the same choice.
    if (t.series_id) {
      const s = check(await db.from("task_series").select("*").eq("id", t.series_id).maybeSingle()) as Row;
      if (s) {
        const steps = cleanSteps(s.items, s.checkers).map((x) => (x.label === item.label ? { ...x, checker: step.checker } : x));
        checkCheckerWrite(await db.from("task_series").update({ checkers: steps.map((x) => x.checker) }).eq("id", s.id).select("id"));
      }
    }
    const who = step.checker ? checkerLabel(people, step.checker) : "whoever has the task";
    await addEvent(db, id, me.name, "edited", `"${item.label}" to be ticked by ${who}`);
    await allocate(db, me, id, before, onHandOff);
  } else if (action === "edit") {
    const title = cleanText(body?.title, 200);
    if (!title) throw new TaskError(400, "Enter a task title.");
    const dueDate = body?.dueDate || null;
    if (dueDate && !isDate(dueDate)) throw new TaskError(400, "Enter a valid due date.");
    check(
      await db
        .from("tasks")
        .update({
          title,
          // The link column is only there once the client list has been set up.
          ...("client_code" in t ? { client_code: null } : {}),
          ...(!body?.clientCode && t.client_name && cleanText(body?.clientName, 200) === t.client_name
            ? { client_name: t.client_name }
            : await clientFields(db, body?.clientCode)),
          notes: cleanNotes(body?.notes),
          group_id: await groupOrNull(db, body?.groupId),
          due_date: dueDate,
        })
        .eq("id", id)
    );
    const moved = dueDate !== t.due_date ? `Due date: ${formatDate(t.due_date)} → ${formatDate(dueDate)}` : "Details";
    await addEvent(db, id, me.name, "edited", moved);
  } else {
    throw new TaskError(400, "Unknown action.");
  }
  return getTask(db, me, id);
}

export async function deleteTask(db: SupabaseClient, me: Me, id: string) {
  if (!isSuper(me.role)) throw new TaskError(403, "Only a Super Admin can delete a task.");
  await findTask(db, me, id);
  check(await db.from("tasks").delete().eq("id", id));
  return { ok: true };
}

export async function checklistAction(db: SupabaseClient, me: Me, body: Row) {
  requireManager(me);
  const action = cleanText(body?.action, 30);
  // Managers may add groups and checklists; changing or removing them is for Super Admins.
  const changes = ["rename-group", "delete-group", "delete-preset"].includes(action) || (action === "save-preset" && body?.id);
  if (changes && !isSuper(me.role)) {
    throw new TaskError(403, "Only a Super Admin can edit or delete checklists and groups.");
  }

  const sameName = "There is already a group with that name here.";
  if (action === "add-group") {
    const name = cleanText(body?.name, 60);
    if (!name) throw new TaskError(400, "Enter the group name.");
    const parentId = await groupOrNull(db, body?.parentId);
    if (parentId && groupChain(await loadGroups(db), parentId).length >= MAX_DEPTH) {
      throw new TaskError(400, `Groups can go ${MAX_DEPTH} levels deep.`);
    }
    const added = await db.from("task_groups").insert({ name, ...(parentId ? { parent_id: parentId } : {}) });
    // The parent column arrives with the second script.
    if (parentId && added.error?.code === "PGRST204") {
      throw new TaskError(503, "Sub-groups aren't set up yet. Run supabase/task-manager-2.sql in the Supabase SQL Editor.");
    }
    check(added, sameName);
  } else if (action === "rename-group") {
    const name = cleanText(body?.name, 60);
    if (!name || !isUuid(body?.id)) throw new TaskError(400, "Enter the group name.");
    check(await db.from("task_groups").update({ name }).eq("id", body.id), sameName);
  } else if (action === "delete-group") {
    if (!isUuid(body?.id)) throw new TaskError(400, "Choose a group.");
    check(await db.from("task_groups").delete().eq("id", body.id));
  } else if (action === "save-preset") {
    const name = cleanText(body?.name, 100);
    // Only a Super Admin chooses who ticks each item.
    const steps = namedCheckers(cleanSteps(body?.items, isSuper(me.role) ? body?.checkers : []), await loadPeople(db));
    const items = steps.map((s) => s.label);
    const groupId = await groupOrNull(db, body?.groupId);
    if (!groupId || !name || !items.length) {
      throw new TaskError(400, "A checklist needs a group, a name and at least one item.");
    }
    const row = { group_id: groupId, name, items };
    const checkers = steps.map((s) => s.checker);
    const named = checkers.some(Boolean);
    const taken = "This group already has a checklist with that name.";
    if (body?.id && !isUuid(body.id)) throw new TaskError(400, "Choose a checklist.");
    const write = (value: Row) =>
      body?.id ? db.from("checklist_presets").update(value).eq("id", body.id) : db.from("checklist_presets").insert(value);
    // Always sent when editing, so that a name can be taken off again.
    const res = await write(named || body?.id ? { ...row, checkers } : row);
    // Before the fifth script there is no such column: save without it if unused.
    if (!named && ["PGRST204", "42703"].includes(res.error?.code ?? "")) check(await write(row), taken);
    else checkCheckerWrite(res, taken);
  } else if (action === "delete-preset") {
    if (!isUuid(body?.id)) throw new TaskError(400, "Choose a checklist.");
    check(await db.from("checklist_presets").delete().eq("id", body.id));
  } else {
    throw new TaskError(400, "Unknown action.");
  }
  return { groups: await loadGroups(db), presets: await loadPresets(db) };
}

/** Everything the person can see, for the Excel backup. */
export async function exportTasks(db: SupabaseClient, me: Me): Promise<ExportRow[]> {
  const rows = await withWorker((worker) =>
    readAll((from, to) => {
      let q = db.from("tasks").select(FULL_COLUMNS);
      if (!canManage(me.role)) q = ownedBy(q, me.id, worker);
      return q.order("created_at").order("id").range(from, to);
    })
  );
  const everyone = await loadPeople(db);
  const people = new Map(everyone.map((p) => [p.id, p.name]));
  const groups = await loadGroups(db);
  const series = new Map((await loadSeries(db)).map((s) => [s.id, s]));
  return rows.map((t) => ({
    ...detail(t, series.get(t.series_id), { me, people: everyone }),
    groupName: groupPath(groups, t.group_id),
    assigneeName: people.get(t.assignee_id) ?? "Unassigned",
    checkerNames: tickStates(t).map((i) => (i.checker ? checkerLabel(everyone, i.checker) : "")),
  }));
}
