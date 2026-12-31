import type { SupabaseClient } from "@supabase/supabase-js";
import { sendNotification } from "web-push";
import { formatDate, type Me } from "@/lib/tasks/rules";
import { TaskError, check } from "@/lib/tasks/server";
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

/** Tells the person a task was given to, unless they gave it to themselves. */
export async function notifyAssignee(db: SupabaseClient, me: Me, taskId: string, heading?: string) {
  try {
    const task = check(await db.from("tasks").select("id, title, due_date, assignee_id").eq("id", taskId).maybeSingle()) as Row;
    if (!task?.assignee_id || task.assignee_id === me.id) return;
    const person = check(await db.from("staff_profiles").select("active").eq("user_id", task.assignee_id).maybeSingle()) as Row;
    if (person?.active) await sendToUser(db, task.assignee_id, assignmentPayload(task, me.name, heading));
  } catch (err) {
    // The task is already saved; a missed notification must not look like a failure.
    console.error("assignment notification failed:", (err as Error).message);
  }
}

/** Tells people about copies the repeat schedule has just made for them. */
export async function notifyRepeats(db: SupabaseClient, taskIds: string[]) {
  const nobody: Me = { id: "", name: "a repeating schedule", role: "staff" };
  for (const id of taskIds) await notifyAssignee(db, nobody, id);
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
  return {
    tasks: rows.map((t) => ({ id: t.id, title: t.title, clientName: t.client_name, dueDate: t.due_date })),
  };
}
