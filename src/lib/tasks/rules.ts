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
}
export interface Preset {
  id: string;
  groupId: string;
  name: string;
  items: string[];
}
export interface TaskSummary {
  id: string;
  title: string;
  clientName: string;
  groupId: string | null;
  assigneeId: string | null;
  dueDate: string | null;
  status: "open" | "completed";
  completedAt: string | null;
  monthly: boolean;
  done: number;
  total: number;
}
export interface TaskItem {
  id: string;
  label: string;
  done: boolean;
  doneBy: string | null;
  doneAt: string | null;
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
  /** True while new monthly copies are still being made. */
  repeating: boolean;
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
}
export interface ExportRow extends TaskDetail {
  groupName: string;
  assigneeName: string;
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

export const monthOf = (date: string) => date.slice(0, 7);

/** The due date in a month, keeping the day but never running past month end. */
export function dueDateFor(period: string, day: number): string {
  const [y, m] = period.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${period}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/** Months after `last` up to and including `current`, keeping at most `cap`. */
export function periodsAfter(last: string, current: string, cap = 12): string[] {
  const out: string[] = [];
  let [y, m] = last.split("-").map(Number);
  for (;;) {
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    const p = `${y}-${String(m).padStart(2, "0")}`;
    if (p > current) break;
    out.push(p);
  }
  return out.slice(-cap);
}

export type Bucket = "overdue" | "today" | "upcoming";

export function bucketOf(dueDate: string | null, today: string): Bucket {
  if (!dueDate) return "upcoming";
  if (dueDate < today) return "overdue";
  return dueDate === today ? "today" : "upcoming";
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
