import type { SupabaseClient } from "@supabase/supabase-js";
import { BULK_BATCH, checkBulkRows, cleanBulkRows } from "./bulkRules";
import { canManage, todayIST, type Me } from "./rules";
import { TaskError, createTask, loadGroups, loadPeople, loadPresets, readAll } from "./server";

export interface BulkResult {
  row: number;
  /** The task made now, if one was. */
  id?: string;
  /** True when the row set up a repeating task. */
  repeats?: boolean;
  /** Why the row was not created. */
  problem?: string;
}

/** Creates one batch of an upload. Every row is checked again here. */
export async function bulkCreate(db: SupabaseClient, me: Me, body: unknown, today = todayIST()) {
  if (!canManage(me.role)) throw new TaskError(403, "Only a Manager or Super Admin can do this.");
  const input = (body ?? {}) as { rows?: unknown; allowDuplicates?: unknown };
  const rows = cleanBulkRows(input.rows);
  if (!rows.length) throw new TaskError(400, "There are no tasks to create.");
  if (rows.length > BULK_BATCH) throw new TaskError(400, `Send at most ${BULK_BATCH} tasks at a time.`);

  const [clients, open, series, people, groups, presets] = await Promise.all([
    readAll((from, to) => db.from("clients").select("client_code, name").order("client_code").range(from, to)),
    readAll((from, to) => db.from("tasks").select("client_code, title").eq("status", "open").order("id").range(from, to)),
    readAll((from, to) => db.from("task_series").select("*").eq("active", true).order("id").range(from, to)),
    loadPeople(db),
    loadGroups(db),
    loadPresets(db),
  ]);
  const checked = checkBulkRows(
    rows,
    {
      clients: clients.map((c) => ({ code: c.client_code, name: c.name })),
      openTasks: open.map((t) => ({ clientCode: t.client_code ?? null, title: t.title })),
      repeats: series.map((t) => ({ clientCode: t.client_code ?? null, title: t.title })),
      people,
      groups,
      presets,
    },
    today
  );

  const results: BulkResult[] = [];
  for (const c of checked) {
    const row = c.input.row;
    if (!c.task) results.push({ row, problem: c.errors.join("; ") });
    else if (c.duplicate && input.allowDuplicates !== true) results.push({ row, problem: "Left out: the task already exists" });
    else {
      try {
        const { id } = await createTask(db, me, c.task, today);
        results.push({ row, ...(id ? { id } : {}), ...(c.task.repeat ? { repeats: true } : {}) });
      } catch (err) {
        // One bad row must not lose the rest.
        if (!(err instanceof TaskError)) console.error("bulk task failed:", err);
        results.push({ row, problem: err instanceof TaskError ? err.message : "Could not be saved" });
      }
    }
  }
  return { results };
}
