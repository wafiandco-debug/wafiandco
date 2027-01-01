import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanText, isUuid, todayIST, type Me } from "../tasks/rules";
import { TaskError, check, loadPeople, readAll, requireManager } from "../tasks/server";
import {
  addDays,
  cleanNotice,
  countProgress,
  isBirthDate,
  isBirthday,
  isShowing,
  type Notice,
  type NoticeKind,
  type Progress,
} from "./rules";

export const EXTRAS_SETUP_MESSAGE =
  "This isn't set up yet. Run supabase/task-manager-7.sql in the Supabase SQL Editor.";

// Rows come back untyped: the project has no generated database types.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

const MISSING = ["42P01", "42703", "PGRST204", "PGRST205"];

// Like check(), but points at this script when its tables are not there yet.
function need(res: { data: any; error: { code?: string; message: string } | null }, duplicate?: string): any {
  if (res.error && MISSING.includes(res.error.code ?? "")) throw new TaskError(503, EXTRAS_SETUP_MESSAGE);
  return check(res, duplicate);
}

function requireSuper(me: Me) {
  if (me.role !== "super_admin") throw new TaskError(403, "Only a Super Admin can manage the noticeboard.");
}

const toNotice = (r: Row): Notice => ({
  id: r.id,
  kind: r.kind as NoticeKind,
  title: r.title,
  body: r.body,
  startsOn: r.starts_on,
  endsOn: r.ends_on,
  yearly: r.yearly,
});

// ---------- noticeboard ----------

export async function listNotices(db: SupabaseClient): Promise<Notice[]> {
  const rows = need(await db.from("staff_notices").select("*").order("starts_on").order("title")) as Row[];
  return rows.map(toNotice);
}

export async function noticeAction(db: SupabaseClient, me: Me, body: Row) {
  requireSuper(me);
  const id = body?.id;
  if (id !== undefined && id !== null && !isUuid(id)) throw new TaskError(404, "That notice no longer exists.");
  if (body?.action === "delete") {
    if (!id) throw new TaskError(404, "That notice no longer exists.");
    need(await db.from("staff_notices").delete().eq("id", id));
  } else {
    const n = cleanNotice(body);
    if (typeof n === "string") throw new TaskError(400, n);
    const row = { kind: n.kind, title: n.title, body: n.body, starts_on: n.startsOn, ends_on: n.endsOn, yearly: n.yearly };
    if (id) need(await db.from("staff_notices").update(row).eq("id", id));
    else need(await db.from("staff_notices").insert({ ...row, created_by: me.name }));
  }
  return { notices: await listNotices(db) };
}

// ---------- appreciation ----------

export interface Appreciation {
  id: string;
  from: string;
  taskTitle: string;
  message: string;
  at: string;
}

// The finished task, and who the appreciation would go to.
async function appreciable(db: SupabaseClient, me: Me, taskId: unknown) {
  requireManager(me);
  if (!isUuid(taskId)) throw new TaskError(404, "Task not found.");
  const t = check(await db.from("tasks").select("*").eq("id", taskId).maybeSingle()) as Row;
  if (!t) throw new TaskError(404, "Task not found.");
  const toId: string | null = t.worker_id ?? t.assignee_id ?? null;
  if (t.status !== "completed" || !toId || toId === me.id) return null;
  const person = (await loadPeople(db)).find((p) => p.id === toId && p.active);
  return person ? { task: t, toId, toName: person.name } : null;
}

export async function appreciationState(db: SupabaseClient, me: Me, taskId: unknown) {
  const target = await appreciable(db, me, taskId);
  if (!target) return { toName: null, sent: false };
  const sent = need(
    await db.from("staff_appreciations").select("*").eq("task_id", target.task.id).eq("from_id", me.id).maybeSingle()
  );
  return { toName: target.toName, sent: Boolean(sent) };
}

export async function appreciate(db: SupabaseClient, me: Me, body: Row) {
  const target = await appreciable(db, me, body?.taskId);
  if (!target) throw new TaskError(400, "There is nobody to send this to on that task.");
  const already = "You have already said well done for this task.";
  if ((await appreciationState(db, me, target.task.id)).sent) throw new TaskError(409, already);
  need(
    await db.from("staff_appreciations").insert({
      task_id: target.task.id,
      task_title: target.task.title,
      from_id: me.id,
      from_name: me.name,
      to_id: target.toId,
      message: cleanText(body?.message, 200),
    }),
    already
  );
  return { toName: target.toName, sent: true };
}

// ---------- birthdays ----------

export async function saveBirthday(db: SupabaseClient, me: Me, body: Row) {
  const day = body?.day ? Number(body.day) : null;
  const month = body?.month ? Number(body.month) : null;
  if ((day || month) && !isBirthDate(day, month)) throw new TaskError(400, "Choose a real day and month.");
  need(await db.from("staff_profiles").update({ birth_day: day, birth_month: month }).eq("user_id", me.id));
  return { day, month };
}

// ---------- the dashboard ----------

export interface Home {
  today: string;
  /** False until the seventh script has been run. */
  ready: boolean;
  greetings: Notice[];
  /** Announcements and coming holidays. */
  notices: Notice[];
  myBirthday: boolean;
  birthdays: string[];
  appreciations: Appreciation[];
  /** Null when tasks could not be read. */
  progress: Progress | null;
}

async function loadProgress(db: SupabaseClient, me: Me, today: string): Promise<Progress> {
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+05:30`).toISOString();
  const [open, done] = await Promise.all([
    readAll((from, to) => db.from("tasks").select("*").eq("status", "open").order("id").range(from, to)),
    readAll((from, to) =>
      db.from("tasks").select("*").eq("status", "completed").gte("completed_at", monthStart).order("id").range(from, to)
    ),
  ]);
  return countProgress(
    [...open, ...done].map((t) => ({
      assigneeId: t.assignee_id,
      workerId: t.worker_id ?? null,
      dueDate: t.due_date,
      status: t.status,
      completedAt: t.completed_at,
      waiting: Boolean(t.waiting_since),
    })),
    me.id,
    today
  );
}

async function loadAppreciations(db: SupabaseClient, me: Me, today: string): Promise<Appreciation[]> {
  const since = new Date(`${addDays(today, -30)}T00:00:00+05:30`).toISOString();
  const rows = need(
    await db.from("staff_appreciations").select("*").eq("to_id", me.id).gte("created_at", since).order("created_at", { ascending: false }).range(0, 4)
  ) as Row[];
  return rows.map((r) => ({ id: r.id, from: r.from_name, taskTitle: r.task_title, message: r.message, at: r.created_at }));
}

// Each part stands alone, so one that fails leaves the rest of the page.
export async function loadHome(db: SupabaseClient, me: Me, today = todayIST()): Promise<Home> {
  const [notices, people, appreciations, progress] = await Promise.all([
    listNotices(db).catch(() => null),
    Promise.resolve(db.from("staff_profiles").select("*")).then((r) => (check(r) as Row[]).filter((p) => p.active)).catch(() => [] as Row[]),
    loadAppreciations(db, me, today).catch(() => [] as Appreciation[]),
    loadProgress(db, me, today).catch(() => null),
  ]);
  const showing = (notices ?? []).filter((n) => isShowing(n, today));
  const born = people.filter((p) => isBirthday(p.birth_day, p.birth_month, today));
  return {
    today,
    ready: notices !== null,
    greetings: showing.filter((n) => n.kind === "greeting"),
    notices: showing.filter((n) => n.kind !== "greeting"),
    myBirthday: born.some((p) => p.user_id === me.id),
    birthdays: born.filter((p) => p.user_id !== me.id).map((p) => p.full_name as string),
    appreciations,
    progress,
  };
}
