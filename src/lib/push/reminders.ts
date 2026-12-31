import type { SupabaseClient } from "@supabase/supabase-js";
import { canManage } from "@/lib/tasks/rules";
import { check, loadPeople, readAll } from "@/lib/tasks/server";
import { sendToUser, type Payload } from "./server";

// The morning reminders, sent by the daily timer. No client or party name is
// included, because a lock screen can be read by anyone nearby.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

const DAY = 86400000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export interface ExpiringDsc {
  id: string;
  dscNo: string;
  expiry: string;
  days: number;
  /** Each DSC is mentioned once at 30 days and once more at 7. */
  stage: 30 | 7;
}

export function expiringDscs(records: { id: string; dscNo: string; expiryDate: string | null }[], today: string): ExpiringDsc[] {
  return records
    .flatMap((r) => {
      const days = r.expiryDate ? daysBetween(today, r.expiryDate) : -1;
      if (days < 0 || days > 30) return [];
      return [{ id: r.id, dscNo: r.dscNo, expiry: r.expiryDate!, days, stage: days <= 7 ? (7 as const) : (30 as const) }];
    })
    .sort((a, b) => a.days - b.days || a.dscNo.localeCompare(b.dscNo));
}

export function dscPayload(list: ExpiringDsc[]): Payload {
  const when = (d: number) => (d === 0 ? "expires today" : `expires in ${d} day${d === 1 ? "" : "s"}`);
  const lines = list.slice(0, 5).map((d) => `${d.dscNo} ${when(d.days)}`);
  if (list.length > 5) lines.push(`and ${list.length - 5} more`);
  return {
    title: list.length === 1 ? "A DSC is expiring" : `${list.length} DSCs are expiring`,
    body: lines.join("\n"),
    url: "/staff/dsc?show=soon",
    tag: "dsc-reminder",
  };
}

/** Null when there is nothing to chase today. */
export function tasksPayload(tasks: { dueDate: string | null; waiting: boolean }[], today: string): Payload | null {
  const own = tasks.filter((t) => !t.waiting && t.dueDate);
  const overdue = own.filter((t) => t.dueDate! < today).length;
  const due = own.filter((t) => t.dueDate === today).length;
  if (!overdue && !due) return null;
  const held = tasks.filter((t) => t.waiting).length;
  return {
    title: "Your tasks today",
    body: [[overdue && `${overdue} overdue`, due && `${due} due today`].filter(Boolean).join(", "), held && `${held} waiting for the client`]
      .filter(Boolean)
      .join("\n"),
    url: "/staff/tasks",
    tag: "morning",
  };
}

// Records a reminder as sent. False if it already was, or if that can't be
// recorded: better silent than the same message every time.
async function claim(db: SupabaseClient, key: string): Promise<boolean> {
  const res = await db.from("reminder_log").insert({ key });
  if (res.error && res.error.code !== "23505") console.error("reminder log failed:", res.error.message);
  return !res.error;
}

/** Notes that the daily timer ran, so that it can be checked. */
export async function recordTimerRun(db: SupabaseClient, today: string) {
  await claim(db, `run:${today}`);
}

export async function sendReminders(db: SupabaseClient, today: string, send: typeof sendToUser = sendToUser) {
  const [people, devices] = await Promise.all([
    loadPeople(db),
    db.from("push_subscriptions").select("user_id"),
  ]);
  // Only people who have notifications on, so that someone who turns them on
  // later still hears about what is pending.
  const reachable = new Set((check(devices) as Row[]).map((d) => d.user_id));
  const to = people.filter((p) => p.active && reachable.has(p.id));
  if (!to.length) return { sent: 0 };

  const [dsc, open] = await Promise.all([
    db.from("dsc_register").select("*").gte("expiry_date", today).lte("expiry_date", addDays(today, 30)),
    // "*" so this also works before the waiting columns exist.
    readAll((from, until) => db.from("tasks").select("*").eq("status", "open").order("id").range(from, until)),
  ]);
  const expiring = expiringDscs(
    ((dsc.data ?? []) as Row[]).map((r) => ({ id: r.id, dscNo: r.dsc_no, expiryDate: r.expiry_date })),
    today
  );

  let sent = 0;
  for (const person of to) {
    if (canManage(person.role)) {
      const fresh: ExpiringDsc[] = [];
      for (const d of expiring) if (await claim(db, `dsc:${d.id}:${d.expiry}:${d.stage}:${person.id}`)) fresh.push(d);
      if (fresh.length) {
        await send(db, person.id, dscPayload(fresh));
        sent++;
      }
    }
    const mine = open.filter((t) => t.assignee_id === person.id).map((t) => ({ dueDate: t.due_date, waiting: Boolean(t.waiting_since) }));
    const morning = tasksPayload(mine, today);
    if (morning && (await claim(db, `tasks:${person.id}:${today}`))) {
      await send(db, person.id, morning);
      sent++;
    }
  }
  return { sent };
}
