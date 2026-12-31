import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIST, type Me, type TaskSummary } from "./rules";
import { TaskError, check, loadPeople, readAll, requireManager, summary } from "./server";

// Everything about one client on one screen. Super Admins and Managers only.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

export interface ClientDsc {
  id: string;
  dscNo: string;
  partyName: string;
  status: "IN" | "OUT";
  expiryDate: string | null;
}

export interface ClientPage {
  today: string;
  client: { code: string; name: string; constitution: string; joinedYear: number | null };
  open: (TaskSummary & { assigneeName: string })[];
  completed: (TaskSummary & { assigneeName: string })[];
  completedTotal: number;
  dscs: ClientDsc[];
}

const COMPLETED_SHOWN = 50;
const same = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

export async function loadClientPage(db: SupabaseClient, me: Me, code: unknown): Promise<ClientPage> {
  requireManager(me);
  const id = typeof code === "string" ? code.slice(0, 30) : "";
  const client = id ? (check(await db.from("clients").select("*").eq("client_code", id).maybeSingle()) as Row) : null;
  if (!client) throw new TaskError(404, "That client is not in the list.");

  const [tasks, people, register] = await Promise.all([
    readAll((from, to) => db.from("tasks").select("*, task_checklist_items(*)").eq("client_code", id).order("id").range(from, to)),
    loadPeople(db),
    db.from("dsc_register").select("*"),
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const view = (t: Row) => ({ ...summary(t, undefined, null), assigneeName: names.get(t.assignee_id) ?? "Unassigned" });
  const completed = tasks.filter((t) => t.status === "completed").sort((a, b) => String(b.completed_at).localeCompare(String(a.completed_at)));

  return {
    today: todayIST(),
    client: { code: client.client_code, name: client.name, constitution: client.constitution, joinedYear: client.joined_year },
    open: tasks
      .filter((t) => t.status === "open")
      .sort((a, b) => String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")))
      .map(view),
    completed: completed.slice(0, COMPLETED_SHOWN).map(view),
    completedTotal: completed.length,
    // The entity's signatures, and an individual client's own.
    dscs: ((register.data ?? []) as Row[])
      .filter((r) => r.entity_code === id || (!r.entity_code && same(r.party_name ?? "", client.name)))
      .map((r) => ({ id: r.id, dscNo: r.dsc_no, partyName: r.party_name, status: r.status, expiryDate: r.expiry_date }))
      .sort((a, b) => a.dscNo.localeCompare(b.dscNo, undefined, { numeric: true })),
  };
}
