// What the dashboard shows beside the tasks: notices and greetings, birthdays,
// appreciation and your own progress. No database here.
import { cleanNotes, cleanText, isDate, todayIST } from "../tasks/rules";

export type NoticeKind = "notice" | "holiday" | "greeting";
export const NOTICE_KINDS: Record<NoticeKind, string> = {
  notice: "Announcement",
  holiday: "Holiday",
  greeting: "Greeting",
};
export const isNoticeKind = (v: unknown): v is NoticeKind => typeof v === "string" && Object.hasOwn(NOTICE_KINDS, v);

export interface Notice {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  startsOn: string;
  endsOn: string;
  yearly: boolean;
}

/** A holiday is announced this many days ahead. */
export const HOLIDAY_NOTICE_DAYS = 14;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isShowing(n: Notice, today: string): boolean {
  const ahead = n.kind === "holiday" ? HOLIDAY_NOTICE_DAYS : 0;
  if (!n.yearly) return today >= addDays(n.startsOn, -ahead) && today <= n.endsOn;
  // Only the day and month matter, and the range may run over New Year.
  const from = addDays(n.startsOn, -ahead).slice(5);
  const to = n.endsOn.slice(5);
  const now = today.slice(5);
  return from <= to ? now >= from && now <= to : now >= from || now <= to;
}

/** Returns the notice to save, or a sentence saying what is wrong with it. */
export function cleanNotice(body: unknown): Omit<Notice, "id"> | string {
  const b = (body ?? {}) as Record<string, unknown>;
  const kind = b.kind;
  if (!isNoticeKind(kind)) return "Choose what kind of notice it is.";
  const title = cleanText(b.title, 120);
  if (!title) return "Enter a heading.";
  const startsOn = b.startsOn;
  if (!isDate(startsOn)) return "Enter a valid date.";
  // An announcement stays up for two weeks unless an end date is given.
  const endsOn = b.endsOn || (kind === "notice" ? addDays(startsOn, 14) : startsOn);
  if (!isDate(endsOn)) return "Enter a valid end date.";
  if (endsOn < startsOn) return "The end date is before the start date.";
  const yearly = b.yearly === true;
  if (yearly && endsOn > addDays(startsOn, 300)) return "A notice repeated every year must be shorter than that.";
  return { kind, title, body: cleanNotes(b.body, 600), startsOn, endsOn, yearly };
}

// ---------- birthdays ----------

const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const isBirthDate = (day: unknown, month: unknown): boolean =>
  Number.isInteger(day) && Number.isInteger(month) &&
  (month as number) >= 1 && (month as number) <= 12 &&
  (day as number) >= 1 && (day as number) <= DAYS_IN[(month as number) - 1];

export function isBirthday(day: number | null | undefined, month: number | null | undefined, today: string): boolean {
  if (!day || !month) return false;
  const [year, m, d] = today.split("-").map(Number);
  const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  // Born on 29 February: wished on the 28th in other years.
  if (day === 29 && month === 2 && !leap) return m === 2 && d === 28;
  return m === month && d === day;
}

// ---------- your own progress this month ----------

export interface ProgressTask {
  assigneeId: string | null;
  workerId: string | null;
  dueDate: string | null;
  status: "open" | "completed";
  completedAt: string | null;
  waiting?: boolean;
}

export interface Progress {
  done: number;
  /** Finished no later than the due date, or with none set. */
  onTime: number;
  /** Still open and due by the end of this month. */
  left: number;
}

/** Counted for whoever the work was meant for, even if a checker finished it. */
export function countProgress(tasks: ProgressTask[], me: string, today: string): Progress {
  const month = today.slice(0, 7);
  const monthEnd = addDays(`${addDays(`${month}-28`, 7).slice(0, 7)}-01`, -1);
  const out: Progress = { done: 0, onTime: 0, left: 0 };
  for (const t of tasks) {
    if ((t.workerId ?? t.assigneeId) !== me) continue;
    if (t.status === "completed") {
      if (!t.completedAt) continue;
      const day = todayIST(new Date(t.completedAt));
      if (day.slice(0, 7) !== month) continue;
      out.done++;
      if (!t.dueDate || day <= t.dueDate) out.onTime++;
    } else if (!t.waiting && t.dueDate && t.dueDate <= monthEnd) {
      // Held up by the client, so not counted against anyone.
      out.left++;
    }
  }
  return out;
}
