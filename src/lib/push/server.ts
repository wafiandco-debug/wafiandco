import type { SupabaseClient } from "@supabase/supabase-js";
import { sendNotification } from "web-push";
import { canManage, formatDate, isUuid, waitingRole, type Me } from "@/lib/tasks/rules";
import { TaskError, check, loadPeople, tickStates } from "@/lib/tasks/server";
import { isPushEndpoint, vapidKeys } from "./keys";

export const PUSH_SETUP_MESSAGE =
  "Phone notifications aren't set up yet. Run supabase/task-manager-3.sql in the Supabase SQL Editor.";
const MAX_DEVICES = 10;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;
export type Payload = { title: string; body: string; url: string; tag: string };

async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof TaskError && err.status === 503) throw new TaskError(503, PUSH_SETUP_MESSAGE);
    throw err;
  }
}

export async function pushStatus(db: SupabaseClient) {
  const res = await db.from("push_subscriptions").select("endpoint").limit(1);
  return { publicKey: vapidKeys()?.publicKey ?? null, ready: !res.error };
}

/** Remembers this browser, under whoever is signed in on it now. */
export function subscribe(db: SupabaseClient, me: Me, subscription: Row) {
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  const key = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{10,200}={0,2}$/.test(v);
  if (!isPushEndpoint(endpoint) || !key(p256dh) || !key(auth)) {
    throw new TaskError(400, "This browser's notification details weren't accepted.");
  }
  return guard(async () => {
    check(
      await db
        .from("push_subscriptions")
        .upsert({ endpoint, user_id: me.id, p256dh, auth }, { onConflict: "endpoint" })
    );
    const mine = check(
      await db.from("push_subscriptions").select("endpoint").eq("user_id", me.id).order("created_at", { ascending: false })
    ) as Row[];
    for (const old of mine.slice(MAX_DEVICES)) {
      check(await db.from("push_subscriptions").delete().eq("endpoint", old.endpoint));
    }
    return { ok: true };
  });
}

export function unsubscribe(db: SupabaseClient, me: Me, endpoint: unknown) {
  return guard(async () => {
    check(await db.from("push_subscriptions").delete().eq("endpoint", String(endpoint ?? "")).eq("user_id", me.id));
    return { ok: true };
  });
}

/** Sends to every device of one person, and forgets devices that have gone. */
export async function sendToUser(db: SupabaseClient, userId: string, payload: Payload) {
  const keys = vapidKeys();
  if (!keys) return { sent: 0, devices: 0, problem: "no keys" };
  const subs = check(await db.from("push_subscriptions").select("*").eq("user_id", userId)) as Row[];
  let sent = 0;
  let problem = "";
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
          vapidDetails: { subject: "https://www.wafiandco.com", ...keys },
          TTL: 24 * 60 * 60,
          urgency: "high",
          timeout: 10000,
        });
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        problem = status ? String(status) : (err as Error).message.slice(0, 120);
        // 404 and 410: the browser has dropped this registration.
        if (status === 404 || status === 410) {
          await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
        } else {
          console.error("push failed:", status ?? (err as Error).message);
        }
      }
    })
  );
  return { sent, devices: subs.length, problem };
}

export function testPush(db: SupabaseClient, me: Me) {
  return guard(() =>
    sendToUser(db, me.id, {
      title: "Notifications are on",
      body: "You'll be told here when a task is assigned to you.",
      url: "/staff/tasks",
      tag: "test",
    })
  );
}

// What appears on the device. The client's name is left out on purpose, because
// a lock screen can be read by anyone nearby.
export function assignmentPayload(
  task: { id: string; title: string; due_date: string | null },
  from: string,
  heading = "New task assigned"
): Payload {
  return {
    title: heading,
    body: [task.title, task.due_date ? `Due ${formatDate(task.due_date)}` : "", `From ${from}`].filter(Boolean).join("\n"),
    url: `/staff/tasks/${task.id}`,
    tag: task.id,
  };
}

/**
 * Tells the person a task is with, everyone in the position it is waiting on, or
 * both. Nobody is told about their own action.
 */
export async function notifyTask(db: SupabaseClient, me: Me, taskId: string, who: { holder: boolean; pool: boolean; heading?: string }) {
  try {
    const task = check(await db.from("tasks").select("*, task_checklist_items(*)").eq("id", taskId).maybeSingle()) as Row;
    if (!task) return;
    const people = await loadPeople(db);
    const to = new Map<string, string | undefined>();
    if (who.pool) {
      const role = waitingRole(tickStates(task), task.assignee_id, people);
      for (const person of people) if (person.role === role) to.set(person.id, "A task is waiting for your check");
    }
    if (who.holder && task.assignee_id) to.set(task.assignee_id, who.heading);
    to.delete(me.id);
    for (const [userId, heading] of to) {
      if (people.some((x) => x.id === userId && x.active)) await sendToUser(db, userId, assignmentPayload(task, me.name, heading));
    }
  } catch (err) {
    // The task is already saved; a missed notification must not look like a failure.
    console.error("assignment notification failed:", (err as Error).message);
  }
}

/** Tells the person a task was given to, unless they gave it to themselves. */
export const notifyAssignee = (db: SupabaseClient, me: Me, taskId: string) => notifyTask(db, me, taskId, { holder: true, pool: false });

// Each person hears once how many tasks are theirs, instead of once per task.
// `only` limits it, so an upload can't announce other people's work.
async function notifyMany(db: SupabaseClient, sender: Me, taskIds: unknown, only: (t: Row) => boolean) {
  try {
    const ids = (Array.isArray(taskIds) ? taskIds : []).filter(isUuid).slice(0, 2000);
    const tasks: Row[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const found = await db.from("tasks").select("*, task_checklist_items(*)").in("id", ids.slice(i, i + 100)).eq("status", "open");
      tasks.push(...(check(found) as Row[]).filter(only));
    }
    if (!tasks.length) return;
    const people = await loadPeople(db);
    for (const person of people) {
      if (!person.active || person.id === sender.id) continue;
      const mine = tasks.filter((t) => t.assignee_id === person.id);
      const toCheck = tasks.filter((t) => t.assignee_id !== person.id && waitingRole(tickStates(t), t.assignee_id, people) === person.role);
      for (const [list, one, many] of [
        [mine, "New task assigned", "new tasks assigned to you"],
        [toCheck, "A task is waiting for your check", "tasks are waiting for your check"],
      ] as const) {
        if (!list.length) continue;
        const payload =
          list.length === 1
            ? assignmentPayload(list[0] as Parameters<typeof assignmentPayload>[0], sender.name, one)
            : { title: `${list.length} ${many}`, body: `From ${sender.name}`, url: "/staff/tasks", tag: `bulk-${list[0].id}` };
        await sendToUser(db, person.id, payload);
      }
    }
  } catch (err) {
    console.error("task notification failed:", (err as Error).message);
  }
}

/** After a bulk upload, and only for what this person has just made. */
export const notifyBulk = (db: SupabaseClient, me: Me, taskIds: unknown) =>
  notifyMany(db, me, taskIds, (t) => t.created_by_name === me.name);

/** Tells people about copies the repeat schedule has just made for them. */
export const notifyRepeats = (db: SupabaseClient, taskIds: string[]) =>
  notifyMany(db, { id: "", name: "a repeating schedule", role: "staff" }, taskIds, () => true);

// Tasks with a step that anyone in your position may tick.
async function waitingForMe(db: SupabaseClient, me: Me): Promise<Row[]> {
  if (!canManage(me.role)) return [];
  // The column arrives with the fifth script; before that there is nothing to find.
  const res = await db.from("task_checklist_items").select("task_id").eq("checker", me.role).eq("done", false).range(0, 499);
  const ids = [...new Set(((res.data ?? []) as Row[]).map((i) => i.task_id))];
  if (res.error || !ids.length) return [];
  const tasks = check(await db.from("tasks").select("*, task_checklist_items(*)").in("id", ids).eq("status", "open")) as Row[];
  const people = await loadPeople(db);
  return tasks.filter((t) => waitingRole(tickStates(t), t.assignee_id, people) === me.role);
}

/** Open tasks of the signed-in person, for the pop-up inside the staff area. */
export async function myAssignments(db: SupabaseClient, me: Me) {
  const rows = check(
    await db
      .from("tasks")
      .select("id, title, client_name, due_date")
      .eq("assignee_id", me.id)
      .eq("status", "open")
      .order("due_date")
      .range(0, 499)
  ) as Row[];
  const all = [...rows, ...(await waitingForMe(db, me))];
  const unique = [...new Map(all.map((t) => [t.id, t])).values()];
  return {
    tasks: unique.map((t) => ({ id: t.id, title: t.title, clientName: t.client_name, dueDate: t.due_date })),
  };
}
