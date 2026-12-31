// Task management rules and types, shared by the server and the browser.
// Nothing here touches the database.

export type Role = "super_admin" | "manager" | "staff";

export const ROLES: Role[] = ["super_admin", "manager", "staff"];
export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super Admin",
  manager: "Manager",
  staff: "Office Staff",
};

export const toRole = (v: unknown): Role => (v === "super_admin" || v === "manager" ? v : "staff");

/** Create and assign tasks, see every task, and edit checklist presets. */
export const canManage = (role: Role) => role !== "staff";
/** Add staff, set roles and delete tasks. */
export const isSuper = (role: Role) => role === "super_admin";
/** Open a task, tick its checklist, transfer it and complete it. */
export const canWorkOn = (role: Role, userId: string, assigneeId: string | null) =>
  canManage(role) || assigneeId === userId;

export const MAX_ITEMS = 50;

export interface Person {
  id: string;
  name: string;
  designation: string;
  role: Role;
  active: boolean;
}
export interface Group {
  id: string;
  name: string;
  parentId: string | null;
}
/** Group › Sub-group › Sub-group */
export const MAX_DEPTH = 3;
export interface Preset {
  id: string;
  groupId: string;
  name: string;
  items: string[];
  /** One entry per item, as in Step.checker. */
  checkers: (string | null)[];
}
/** A checklist line while it is being written. */
export interface Step {
  label: string;
  /** null: whoever has the task. A position: anyone in it. Otherwise one person's id. */
  checker: string | null;
}
export type CheckerRole = "manager" | "super_admin";
export interface TaskSummary {
  id: string;
  title: string;
  clientName: string;
  /** Set when the client was picked from the client list. */
  clientCode: string | null;
  groupId: string | null;
  assigneeId: string | null;
  dueDate: string | null;
  status: "open" | "completed";
  completedAt: string | null;
  /** How often it repeats, for tasks made by a repeating schedule. */
  repeat: Frequency | null;
  done: number;
  total: number;
  /** Who prepares the task, while it is with someone else for their step. */
  workerId: string | null;
  /** Set while the task is held up for something from the client. */
  waitingClient: { since: string; note: string } | null;
  /** Set while the next step is for anyone in a position the holder isn't in. */
  waitingFor: CheckerRole | null;
  /** The latest tick, when the signed-in person may take it back. */
  undo: { itemId: string; label: string } | null;
}
export interface TaskItem {
  id: string;
  label: string;
  done: boolean;
  doneBy: string | null;
  doneAt: string | null;
  checker: string | null;
  /** Why the signed-in person can't change this tick, or null if they can. */
  locked: string | null;
}
export interface TaskEvent {
  id: number;
  who: string;
  kind: string;
  detail: string;
  at: string;
}
export interface TaskDetail extends TaskSummary {
  notes: string;
  presetName: string;
  createdBy: string;
  createdAt: string;
  completedBy: string | null;
  /** True while new copies are still being made. */
  repeating: boolean;
  schedule: Schedule | null;
  items: TaskItem[];
  history: TaskEvent[];
}
export interface Me {
  id: string;
  name: string;
  role: Role;
}
export interface Board {
  me: Me;
  today: string;
  tasks: TaskSummary[];
  people: Person[];
  groups: Group[];
  presets: Preset[];
  transfers: { taskId: string; title: string; who: string; detail: string; at: string }[];
  /** Active repeating schedules, for managers. */
  repeats: Repeat[];
}
export interface Repeat extends Schedule {
  id: string;
  title: string;
  clientName: string;
  clientCode: string | null;
  assigneeId: string | null;
  /** When the next copy will be made. */
  nextDate: string;
}
export interface ExportRow extends TaskDetail {
  groupName: string;
  assigneeName: string;
  /** For each item, who must tick it, or "". */
  checkerNames: string[];
}

// ---------- dates (all in Indian time) ----------

export function todayIST(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// ---------- repeating tasks ----------
// A repeating task is made once in each period, on a chosen day counted from
// the period's first day. Quarters, half-years and years follow the financial
// year, so they start in April.

export type Frequency = "monthly" | "quarterly" | "half-yearly" | "yearly";

export const FREQUENCIES: Record<Frequency, { label: string; unit: string; months: number }> = {
  monthly: { label: "Monthly", unit: "month", months: 1 },
  quarterly: { label: "Quarterly", unit: "quarter", months: 3 },
  "half-yearly": { label: "Half-yearly", unit: "half-year", months: 6 },
  yearly: { label: "Yearly", unit: "year", months: 12 },
};

export const isFrequency = (v: unknown): v is Frequency => typeof v === "string" && Object.hasOwn(FREQUENCIES, v);

export interface Schedule {
  frequency: Frequency;
  /** Month of the period (1 is its first month) and day on which the task is made. */
  createMonth: number;
  createDay: number;
  /** Month and day it is due. Earlier than the creation day means the next period. */
  dueMonth: number;
  dueDay: number;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The month ("YYYY-MM") in which the period containing this date starts. */
export function periodStart(date: string, frequency: Frequency): string {
  const [y, m] = date.split("-").map(Number);
  const past = ((m + 8) % 12) % FREQUENCIES[frequency].months; // months since April
  return isoDay(Date.UTC(y, m - 1 - past, 1)).slice(0, 7);
}

export function shiftPeriod(period: string, frequency: Frequency, by: number): string {
  const [y, m] = period.split("-").map(Number);
  return isoDay(Date.UTC(y, m - 1 + by * FREQUENCIES[frequency].months, 1)).slice(0, 7);
}

/** A day in the nth month of a period, never running past that month's end. */
export function dayOfPeriod(period: string, month: number, day: number): string {
  const [y, m] = period.split("-").map(Number);
  const first = m - 1 + month - 1;
  return isoDay(Math.min(Date.UTC(y, first, day), Date.UTC(y, first + 1, 0)));
}

export const creationDate = (period: string, s: Schedule) => dayOfPeriod(period, s.createMonth, s.createDay);

export function dueDateOf(period: string, s: Schedule): string {
  const sameP = s.dueMonth * 100 + s.dueDay >= s.createMonth * 100 + s.createDay;
  return dayOfPeriod(sameP ? period : shiftPeriod(period, s.frequency, 1), s.dueMonth, s.dueDay);
}

/** Periods after `last` whose creation day has arrived, keeping at most `cap`. */
export function duePeriods(last: string, s: Schedule, today: string, cap = 12): string[] {
  const out: string[] = [];
  // Starting from the period that holds `last` copes with a changed frequency.
  let p = shiftPeriod(periodStart(`${last}-01`, s.frequency), s.frequency, 1);
  while (creationDate(p, s) <= today) {
    out.push(p);
    p = shiftPeriod(p, s.frequency, 1);
  }
  return out.slice(-cap);
}

/** The next `count` periods after `last`, for showing what is coming. */
export function comingPeriods(last: string, s: Schedule, count: number): string[] {
  const first = shiftPeriod(periodStart(`${last}-01`, s.frequency), s.frequency, 1);
  return Array.from({ length: count }, (_, i) => shiftPeriod(first, s.frequency, i));
}

/**
 * The period to treat as already done for a new schedule with no task yet: the
 * current one if its creation day has gone by, otherwise the one before.
 */
export function startingPeriod(s: Schedule, today: string): string {
  const current = periodStart(today, s.frequency);
  return creationDate(current, s) < today ? current : shiftPeriod(current, s.frequency, -1);
}

const MONTHS = ["April", "May", "June", "July", "August", "September", "October", "November", "December", "January", "February", "March"];

/** What to call the nth month of a period: a month name for yearly ones. Kept short to fit a phone. */
export function periodMonthLabel(frequency: Frequency, month: number): string {
  if (frequency === "yearly") return MONTHS[month - 1];
  return `${["1st", "2nd", "3rd", "4th", "5th", "6th"][month - 1]} month`;
}

export function describeSchedule(s: Schedule): string {
  const when = (month: number, day: number) =>
    s.frequency === "monthly" ? `day ${day}` : `day ${day} of ${periodMonthLabel(s.frequency, month)}`;
  return `${FREQUENCIES[s.frequency].label}: made on ${when(s.createMonth, s.createDay)}, due on ${when(s.dueMonth, s.dueDay)}`;
}

export type Bucket = "overdue" | "today" | "upcoming";

export function bucketOf(dueDate: string | null, today: string): Bucket {
  if (!dueDate) return "upcoming";
  if (dueDate < today) return "overdue";
  return dueDate === today ? "today" : "upcoming";
}

/** How open tasks are split for one person. */
export function taskSections(tasks: TaskSummary[], me: Me, today: string) {
  // A step that anyone in your position may tick, on a task someone else holds.
  const isForMe = (t: TaskSummary) => t.waitingFor === me.role && t.assigneeId !== me.id;
  // Held up by the client, so not counted as late by us.
  const isHeld = (t: TaskSummary) => !isForMe(t) && Boolean(t.waitingClient);
  // Yours to prepare, but waiting on someone else's step.
  const isAway = (t: TaskSummary) =>
    !isForMe(t) && !isHeld(t) && ((t.workerId === me.id && t.assigneeId !== me.id) || (t.assigneeId === me.id && t.waitingFor !== null));
  const due = (bucket: Bucket) => tasks.filter((t) => !isForMe(t) && !isHeld(t) && !isAway(t) && bucketOf(t.dueDate, today) === bucket);
  return { forMe: tasks.filter(isForMe), overdue: due("overdue"), today: due("today"), upcoming: due("upcoming"), client: tasks.filter(isHeld), away: tasks.filter(isAway), isAway };
}

export function formatDate(iso: string | null): string {
  if (!iso) return "No due date";
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

// ---------- input cleaning ----------

export const cleanText = (v: unknown, max: number) =>
  (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, max);

/** Like cleanText, but keeps line breaks. */
export const cleanNotes = (v: unknown, max = 2000) =>
  (typeof v === "string" ? v : "").replace(/\r\n/g, "\n").trim().slice(0, max);

export function cleanItems(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => cleanText(x, 200)).filter(Boolean).slice(0, MAX_ITEMS);
}

export const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v && v >= "2000-01-01" && v <= "2100-12-31";
}

// ---------- groups and sub-groups ----------

/** The chain from the top group down to this one. */
export function groupChain(groups: Group[], id: string | null | undefined): Group[] {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const chain: Group[] = [];
  let g = id ? byId.get(id) : undefined;
  while (g && !chain.includes(g)) {
    chain.unshift(g);
    g = g.parentId ? byId.get(g.parentId) : undefined;
  }
  return chain;
}

export const groupPath = (groups: Group[], id: string | null | undefined) =>
  groupChain(groups, id).map((g) => g.name).join(" › ");

/** Is `id` the group `ancestorId`, or somewhere inside it? */
export const isWithin = (groups: Group[], id: string | null, ancestorId: string) =>
  groupChain(groups, id).some((g) => g.id === ancestorId);

// ---------- who ticks what ----------
// An item can name the person who must tick it. That step, and anything after
// it, waits for them.

/** A checklist line as the permission rules see it. */
export interface TickState {
  id: string;
  label: string;
  position: number;
  done: boolean;
  doneById: string | null;
  doneBy: string | null;
  doneAt: string | null;
  checker: string | null;
}

export const isCheckerRole = (v: unknown): v is CheckerRole => v === "manager" || v === "super_admin";

export function cleanSteps(items: unknown, checkers: unknown): Step[] {
  if (!Array.isArray(items)) return [];
  const who = Array.isArray(checkers) ? checkers : [];
  return items
    .map((x, i) => ({ label: cleanText(x, 200), checker: isCheckerRole(who[i]) || isUuid(who[i]) ? (who[i] as string) : null }))
    .filter((s) => s.label)
    .slice(0, MAX_ITEMS);
}

/**
 * The rule that applies today. A named person who has been deactivated, or is no
 * longer a Manager or Super Admin, mustn't block the work: any Manager covers.
 */
export function effectiveChecker(checker: string | null, people: Person[]): string | null {
  if (!checker || isCheckerRole(checker)) return checker;
  return people.some((p) => p.id === checker && p.active && canManage(p.role)) ? checker : "manager";
}

/** "any Manager", "any Super Admin" or the person's name. */
export function checkerLabel(people: Person[], checker: string): string {
  if (isCheckerRole(checker)) return `any ${ROLE_LABELS[checker]}`;
  return people.find((p) => p.id === checker)?.name ?? "a Manager";
}

// The same, worded for "Only … can tick this".
const whoMust = (people: Person[], checker: string) =>
  isCheckerRole(checker) ? `a ${ROLE_LABELS[checker]}` : checkerLabel(people, checker);

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const tickedByMe = (me: Me, i: TickState) => i.done && (i.doneById ? i.doneById === me.id : i.doneBy === me.name);

function mayTick(me: Me, item: TickState, holderId: string | null, people: Person[]) {
  if (isSuper(me.role)) return true;
  const checker = effectiveChecker(item.checker, people);
  if (!checker) return canManage(me.role) || holderId === me.id;
  return isCheckerRole(checker) ? me.role === checker : me.id === checker;
}

/** Why `me` can't tick (or untick) this item, or null if they can. */
export function lockReason(me: Me, item: TickState, items: TickState[], holderId: string | null, people: Person[]): string | null {
  // People can always take back their own tick, even after the task has moved on.
  if (!mayTick(me, item, holderId, people) && !tickedByMe(me, item)) {
    const checker = effectiveChecker(item.checker, people);
    if (checker) return `Only ${whoMust(people, checker)} can tick this`;
    return `With ${people.find((p) => p.id === holderId)?.name ?? "someone else"} now`;
  }
  const gate = items.find(
    (o) =>
      o.checker &&
      (item.done ? o.position > item.position && o.done : o.position < item.position && !o.done) &&
      !mayTick(me, o, holderId, people)
  );
  if (!gate) return null;
  const who = whoMust(people, effectiveChecker(gate.checker, people)!);
  return item.done ? `${capital(who)} has already checked a later step` : `Waiting for ${who}`;
}

const nextStep = (items: TickState[]) =>
  items.reduce<TickState | null>((next, i) => (!i.done && (!next || i.position < next.position) ? i : next), null);

/**
 * Who should hold a task whose next step has this checker. "Any" goes to the
 * only person in the position; where there are several, it stays with the
 * person preparing it and they are all told.
 */
export function holderFor(checker: string | null, holderId: string | null, workerId: string | null, people: Person[]) {
  const rule = effectiveChecker(checker, people);
  if (!rule) return workerId;
  if (!isCheckerRole(rule)) return rule;
  const pool = people.filter((p) => p.active && p.role === rule);
  if (pool.some((p) => p.id === holderId)) return holderId;
  return pool.length === 1 ? pool[0].id : workerId;
}

/** The position a task is waiting on, when nobody holding it is in that position. */
export function waitingRole(items: TickState[], holderId: string | null, people: Person[]): CheckerRole | null {
  const rule = effectiveChecker(nextStep(items)?.checker ?? null, people);
  if (!isCheckerRole(rule)) return null;
  return people.some((p) => p.id === holderId && p.active && p.role === rule) ? null : rule;
}

/** The most recent tick on a task. */
export function lastTick(items: TickState[]): TickState | null {
  let last: TickState | null = null;
  for (const i of items) {
    if (!i.done) continue;
    const later = !last || (i.doneAt ?? "") > (last.doneAt ?? "") || (i.doneAt === last.doneAt && i.position > last.position);
    if (later) last = i;
  }
  return last;
}

/**
 * The latest tick, if `me` may take it back. In the task list it is offered only
 * for your own tick or a task that is with you or waiting for you, so managers
 * aren't shown the button on everyone's work.
 */
export function undoFor(me: Me, items: TickState[], holderId: string | null, people: Person[], inList: boolean) {
  const last = lastTick(items);
  if (!last || lockReason(me, last, items, holderId, people)) return null;
  if (inList && !tickedByMe(me, last) && holderId !== me.id && waitingRole(items, holderId, people) !== me.role) return null;
  return { itemId: last.id, label: last.label };
}
