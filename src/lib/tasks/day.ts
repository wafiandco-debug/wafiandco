import type { SupabaseClient } from "@supabase/supabase-js";
import { listDsc } from "../dsc/server";
import { expiryState } from "../dsc/rules";
import { taskSections, type Me } from "./rules";
import { loadBoard } from "./server";

export interface Day {
  /** Null when that part could not be read. */
  tasks: { overdue: number; today: number; check: number; client: number } | null;
  dsc: { out: number; soon: number; expired: number } | null;
}

/** The dashboard's counters: your own tasks, and the shared DSC register. */
export async function loadDay(db: SupabaseClient, me: Me, onCreated?: (ids: string[]) => void): Promise<Day> {
  const [tasks, dsc] = await Promise.all([
    loadBoard(db, me, onCreated).then((board) => {
      const s = taskSections(board.tasks.filter((t) => t.status === "open"), board.me, board.today);
      const own = (list: typeof board.tasks) => list.filter((t) => t.assigneeId === me.id).length;
      return { overdue: own(s.overdue), today: own(s.today), check: s.forMe.length, client: own(s.client) };
    }),
    listDsc(db).then(({ records, today }) => ({
      out: records.filter((r) => r.status === "OUT").length,
      soon: records.filter((r) => expiryState(r.expiryDate, today) === "soon").length,
      expired: records.filter((r) => expiryState(r.expiryDate, today) === "expired").length,
    })),
  ].map((p: Promise<unknown>) => p.catch(() => null)));
  return { tasks, dsc } as Day;
}
