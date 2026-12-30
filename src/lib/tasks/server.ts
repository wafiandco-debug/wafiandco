import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_DEPTH,
  MAX_ITEMS,
  canManage,
  canWorkOn,
  cleanItems,
  cleanNotes,
  cleanText,
  dueDateFor,
  formatDate,
  groupChain,
  groupPath,
  isDate,
  isSuper,
  isUuid,
  monthOf,
  periodsAfter,
  todayIST,
  toRole,
  type Board,
  type ExportRow,
  type Group,
  type Me,
  type Person,
  type Preset,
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

async function loadPeople(db: SupabaseClient): Promise<Person[]> {
  const rows = check(await db.from("staff_profiles").select("*").order("full_name")) as Row[];
  return rows.map((p) => ({
    id: p.user_id,
    name: p.full_name,
    designation: p.designation,
    role: toRole(p.role),
    active: p.active,
  }));
}

async function loadGroups(db: SupabaseClient): Promise<Group[]> {
  // "*" and these sort columns exist both before and after sub-groups are added.
  const rows = check(await db.from("task_groups").select("*").order("created_at").order("name")) as Row[];
  return rows.map((g) => ({ id: g.id, name: g.name, parentId: g.parent_id ?? null }));
}

async function loadPresets(db: SupabaseClient): Promise<Preset[]> {
  const rows = check(await db.from("checklist_presets").select("*").order("created_at").order("name")) as Row[];
  return rows.map((p) => ({ id: p.id, groupId: p.group_id, name: p.name, items: cleanItems(p.items) }));
}

function summary(t: Row): TaskSummary {
  const items: Row[] = t.task_checklist_items ?? [];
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
    monthly: t.series_id !== null,
    done: items.filter((i) => i.done).length,
    total: items.length,
  };
}

function detail(t: Row, repeating: boolean): TaskDetail {
  const items = [...(t.task_checklist_items as Row[])].sort((a, b) => a.position - b.position);
  const events = [...(t.task_events as Row[])].sort((a, b) => a.id - b.id);
  return {
    ...summary(t),
    notes: t.notes,
    presetName: t.preset_name,
    createdBy: t.created_by_name,
    createdAt: t.created_at,
    completedBy: t.completed_by_name,
    repeating,
    items: items.map((i) => ({ id: i.id, label: i.label, done: i.done, doneBy: i.done_by_name, doneAt: i.done_at })),
    history: events.map((e) => ({ id: e.id, who: e.actor_name, kind: e.kind, detail: e.detail, at: e.created_at })),
  };
}

async function addEvent(db: SupabaseClient, taskId: string, who: string, kind: string, text = "") {
  check(await db.from("task_events").insert({ task_id: taskId, actor_name: who, kind, detail: text }));
}

// Creates a task with its checklist. Returns null if this month's copy of a
// repeating task already exists.
async function insertTask(db: SupabaseClient, row: Row, items: string[]): Promise<string | null> {
  const res = await db.from("tasks").insert(row).select("id").single();
  if (res.error?.code === "23505") return null;
  const id = (check(res) as Row).id as string;
  if (items.length) {
    const { error } = await db
      .from("task_checklist_items")
      .insert(items.map((label, position) => ({ task_id: id, position, label })));
    if (error) {
      await db.from("tasks").delete().eq("id", id);
      check({ data: null, error });
    }
  }
  return id;
}

/** Makes this month's copy of every active monthly task that doesn't have one. */
export async function generateMonthly(db: SupabaseClient, today = todayIST()) {
  const series = check(await db.from("task_series").select("*").eq("active", true)) as Row[];
  const current = monthOf(today);
  const due = series.filter((s) => s.last_period < current);
  if (!due.length) return;
  const active = new Set((await loadPeople(db)).filter((p) => p.active).map((p) => p.id));
  for (const s of due) {
    const assignee = active.has(s.assignee_id) ? s.assignee_id : null;
    for (const period of periodsAfter(s.last_period, current)) {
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
          created_by_name: "Monthly repeat",
          due_date: dueDateFor(period, s.due_day),
          series_id: s.id,
          period,
        },
        cleanItems(s.items)
      );
      if (id) await addEvent(db, id, "Monthly repeat", "created");
    }
    check(await db.from("task_series").update({ last_period: current }).eq("id", s.id).lt("last_period", current));
  }
}

const LIST_COLUMNS = "*, task_checklist_items(done)";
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

export async function loadBoard(db: SupabaseClient, me: Me): Promise<Board> {
  // Runs first, so this month's repeating tasks appear in the lists below.
  await generateMonthly(db);
  const mine = !canManage(me.role);

  // Everything else is read at the same time, not one after another.
  const [open, completed, transfers, people, groups, presets] = await Promise.all([
    readAll((from, to) => {
      let q = db.from("tasks").select(LIST_COLUMNS).eq("status", "open");
      if (mine) q = q.eq("assignee_id", me.id);
      return q.order("due_date").order("id").range(from, to);
    }),
    (async () => {
      let q = db.from("tasks").select(LIST_COLUMNS).eq("status", "completed");
      if (mine) q = q.eq("assignee_id", me.id);
      return check(await q.order("completed_at", { ascending: false }).range(0, 99)) as Row[];
    })(),
    mine ? Promise.resolve([] as Board["transfers"]) : recentTransfers(db),
    loadPeople(db),
    loadGroups(db),
    mine ? Promise.resolve([] as Board["presets"]) : loadPresets(db),
  ]);

  return { me, today: todayIST(), tasks: [...open, ...completed].map(summary), people, groups, presets, transfers };
}

// Loads a task the person is allowed to open. Someone else's task looks the
// same as a missing one.
async function findTask(db: SupabaseClient, me: Me, id: string): Promise<Row> {
  if (!isUuid(id)) throw new TaskError(404, "Task not found.");
  const t = check(await db.from("tasks").select(FULL_COLUMNS).eq("id", id).maybeSingle()) as Row;
  if (!t || !canWorkOn(me.role, me.id, t.assignee_id)) throw new TaskError(404, "Task not found.");
  return t;
}

export async function getTask(db: SupabaseClient, me: Me, id: string) {
  const t = await findTask(db, me, id);
  const [repeating, people, groups] = await Promise.all([
    (async () => {
      if (!t.series_id) return false;
      const series = check(await db.from("task_series").select("active").eq("id", t.series_id).maybeSingle()) as Row;
      return Boolean(series?.active);
    })(),
    loadPeople(db),
    loadGroups(db),
  ]);
  return { me, task: detail(t, repeating), people, groups };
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

export async function createTask(db: SupabaseClient, me: Me, body: Row) {
  requireManager(me);
  const title = cleanText(body?.title, 200);
  if (!title) throw new TaskError(400, "Enter a task title.");
  const dueDate = body?.dueDate || null;
  if (dueDate && !isDate(dueDate)) throw new TaskError(400, "Enter a valid due date.");
  const monthly = body?.monthly === true;
  if (monthly && !dueDate) throw new TaskError(400, "A monthly task needs a due date.");

  const assignee = await activePerson(db, body?.assigneeId);
  const shared = {
    title,
    ...(await clientFields(db, body?.clientCode)),
    notes: cleanNotes(body?.notes),
    group_id: await groupOrNull(db, body?.groupId),
    preset_name: cleanText(body?.presetName, 100),
    assignee_id: assignee.id,
  };
  const items = cleanItems(body?.items);

  let seriesId: string | null = null;
  if (monthly) {
    const s = check(
      await db
        .from("task_series")
        .insert({ ...shared, items, due_day: Number(dueDate.slice(8)), last_period: monthOf(dueDate) })
        .select("id")
        .single()
    ) as Row;
    seriesId = s.id;
  }

  let id: string | null;
  try {
    id = await insertTask(
      db,
      { ...shared, due_date: dueDate, created_by_name: me.name, series_id: seriesId, period: monthly ? monthOf(dueDate) : null },
      items
    );
  } catch (err) {
    if (seriesId) await db.from("task_series").delete().eq("id", seriesId);
    throw err;
  }
  await addEvent(db, id!, me.name, "created", `Assigned to ${assignee.name}`);
  return { id: id! };
}

export async function updateTask(db: SupabaseClient, me: Me, id: string, body: Row) {
  const t = await findTask(db, me, id);
  const action = cleanText(body?.action, 30);
  const items = t.task_checklist_items as Row[];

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
    await addEvent(db, id, me.name, "edited", "Stopped the monthly repeat");
    return getTask(db, me, id);
  }

  if (t.status !== "open") throw new TaskError(400, "This task is completed. It must be reopened first.");

  if (action === "tick") {
    const item = items.find((i) => i.id === body?.itemId);
    if (!item) throw new TaskError(404, "That checklist item no longer exists.");
    const done = body?.done === true;
    if (item.done !== done) {
      check(
        await db
          .from("task_checklist_items")
          .update({ done, done_by_name: done ? me.name : null, done_at: done ? new Date().toISOString() : null })
          .eq("id", item.id)
      );
      await addEvent(db, id, me.name, done ? "ticked" : "unticked", item.label);
    }
    return getTask(db, me, id);
  }

  if (action === "transfer") {
    const to = await activePerson(db, body?.toId);
    if (to.id === t.assignee_id) throw new TaskError(400, `The task is already with ${to.name}.`);
    const from = (await loadPeople(db)).find((p) => p.id === t.assignee_id)?.name ?? "Unassigned";
    const note = cleanText(body?.note, 300);
    check(await db.from("tasks").update({ assignee_id: to.id }).eq("id", id));
    if (body?.future === true && t.series_id && canManage(me.role)) {
      check(await db.from("task_series").update({ assignee_id: to.id }).eq("id", t.series_id));
    }
    await addEvent(db, id, me.name, "transferred", `${from} → ${to.name}${note ? `: ${note}` : ""}`);
    // Office staff can no longer open a task they've handed over.
    return canWorkOn(me.role, me.id, to.id) ? getTask(db, me, id) : { transferred: true };
  }

  if (action === "complete") {
    const left = items.filter((i) => !i.done).length;
    if (left) throw new TaskError(400, `Tick every checklist item first (${left} left).`);
    check(
      await db
        .from("tasks")
        .update({ status: "completed", completed_at: new Date().toISOString(), completed_by_name: me.name })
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
  } else if (action === "remove-item") {
    const item = items.find((i) => i.id === body?.itemId);
    if (!item) throw new TaskError(404, "That checklist item no longer exists.");
    check(await db.from("task_checklist_items").delete().eq("id", item.id));
    await addEvent(db, id, me.name, "edited", `Removed item: ${item.label}`);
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
    const items = cleanItems(body?.items);
    const groupId = await groupOrNull(db, body?.groupId);
    if (!groupId || !name || !items.length) {
      throw new TaskError(400, "A checklist needs a group, a name and at least one item.");
    }
    const row = { group_id: groupId, name, items };
    const taken = "This group already has a checklist with that name.";
    if (body?.id) {
      if (!isUuid(body.id)) throw new TaskError(400, "Choose a checklist.");
      check(await db.from("checklist_presets").update(row).eq("id", body.id), taken);
    } else {
      check(await db.from("checklist_presets").insert(row), taken);
    }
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
  const rows = await readAll((from, to) => {
    let q = db.from("tasks").select(FULL_COLUMNS);
    if (!canManage(me.role)) q = q.eq("assignee_id", me.id);
    return q.order("created_at").order("id").range(from, to);
  });
  const people = new Map((await loadPeople(db)).map((p) => [p.id, p.name]));
  const groups = await loadGroups(db);
  return rows.map((t) => ({
    ...detail(t, false),
    groupName: groupPath(groups, t.group_id),
    assigneeName: people.get(t.assignee_id) ?? "Unassigned",
  }));
}
