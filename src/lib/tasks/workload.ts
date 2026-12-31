import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIST, type Me, type Role } from "./rules";
import { generateRepeats, loadPeople, readAll, requireManager } from "./server";

export interface WorkloadTask {
  assigneeId: string | null;
  workerId: string | null;
  dueDate: string | null;
  status: "open" | "completed";
  /** Held up for something from the client. */
  waiting?: boolean;
}

export interface WorkloadCounts {
  open: number;
  overdue: number;
  today: number;
  /** Theirs, but with someone else for checking. */
  checking: number;
  /** Finished this month. */
  completed: number;
  /** Open, but held up by the client; not counted as overdue or due today. */
  client: number;
}

export interface WorkloadRow extends WorkloadCounts {
  /** Null for tasks that nobody has. */
  id: string | null;
  name: string;
  role: Role | null;
}

export interface Workload {
  month: string;
  rows: WorkloadRow[];
}

const none = (): WorkloadCounts => ({ open: 0, overdue: 0, today: 0, checking: 0, completed: 0, client: 0 });

/**
 * Counts per person. An open task counts for whoever holds it now; a finished
 * one for whoever it was meant for, even if a checker had the last word.
 * `tasks` holds the open tasks and those finished this month.
 */
export function countWorkload(
  tasks: WorkloadTask[],
  people: { id: string; name: string; role: Role; active: boolean }[],
  today: string
): WorkloadRow[] {
  const counts = new Map<string | null, WorkloadCounts>(people.map((p) => [p.id, none()]));
  const of = (id: string | null) => {
    const key = id && counts.has(id) ? id : null;
    let c = counts.get(key);
    if (!c) counts.set(key, (c = none()));
    return c;
  };
  for (const t of tasks) {
    if (t.status === "completed") {
      of(t.workerId ?? t.assigneeId).completed++;
      continue;
    }
    const holder = of(t.assigneeId);
    holder.open++;
    if (t.waiting) holder.client++;
    else if (t.dueDate && t.dueDate < today) holder.overdue++;
    else if (t.dueDate === today) holder.today++;
    if (t.workerId && t.workerId !== t.assigneeId) of(t.workerId).checking++;
  }

  const busy = (c: WorkloadCounts) => c.open || c.checking || c.completed;
  const rows: WorkloadRow[] = people
    // Someone who has left is listed only while work is still in their name.
    .filter((p) => p.active || busy(counts.get(p.id)!))
    .map((p) => ({ id: p.id, name: p.active ? p.name : `${p.name} (deactivated)`, role: p.role, ...counts.get(p.id)! }));
  rows.sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name));
  const unassigned = counts.get(null);
  if (unassigned && busy(unassigned)) rows.push({ id: null, name: "Unassigned", role: null, ...unassigned });
  return rows;
}

export async function loadWorkload(db: SupabaseClient, me: Me, onCreated?: (ids: string[]) => void): Promise<Workload> {
  requireManager(me);
  // So that repeating tasks that have become due are counted too.
  const created = await generateRepeats(db);
  if (created.length) onCreated?.(created);
  const today = todayIST();
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+05:30`).toISOString();
  // "*" so this also works before the waiting columns exist.
  const columns = "*";

  const [people, open, done] = await Promise.all([
    loadPeople(db),
    readAll((from, to) => db.from("tasks").select(columns).eq("status", "open").order("id").range(from, to)),
    readAll((from, to) =>
      db.from("tasks").select(columns).eq("status", "completed").gte("completed_at", monthStart).order("id").range(from, to)
    ),
  ]);
  const tasks: WorkloadTask[] = [...open, ...done].map((t) => ({
    assigneeId: t.assignee_id,
    workerId: t.worker_id ?? null,
    dueDate: t.due_date,
    status: t.status,
    waiting: Boolean(t.waiting_since),
  }));
  const month = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  return { month, rows: countWorkload(tasks, people, today) };
}
