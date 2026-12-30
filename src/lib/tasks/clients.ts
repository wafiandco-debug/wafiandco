import type { SupabaseClient } from "@supabase/supabase-js";
import { IMPORT_BATCH, PAGE_SIZE, cleanClient, type Client } from "./clientRules";
import { cleanText, isSuper, type Me } from "./rules";
import { TaskError, check, readAll, requireManager } from "./server";

// The client list. Super Admins and Managers only.

export const CLIENT_SETUP_MESSAGE =
  "The client list isn't set up yet. Run supabase/task-manager-2.sql in the Supabase SQL Editor.";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

const fromRow = (r: Row): Client => ({
  code: r.client_code,
  name: r.name,
  constitution: r.constitution,
  joinedYear: r.joined_year,
});
const toRow = (c: Client) => ({
  client_code: c.code,
  name: c.name,
  constitution: c.constitution,
  joined_year: c.joinedYear,
});

async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    // A missing table here means the second script hasn't been run.
    if (err instanceof TaskError && err.status === 503) throw new TaskError(503, CLIENT_SETUP_MESSAGE);
    throw err;
  }
}

/** One page of clients, searched by ID or name. */
export function searchClients(db: SupabaseClient, me: Me, q: string, page: number) {
  requireManager(me);
  return guard(async () => {
    // These characters have a special meaning in the search filter.
    const term = cleanText(q, 100).replace(/[,()%*\\"]/g, " ").trim();
    const from = Math.max(0, Math.floor(page) || 0) * PAGE_SIZE;
    let query = db.from("clients").select("*", { count: "exact" });
    if (term) query = query.or(`client_code.ilike.%${term}%,name.ilike.%${term}%`);
    const res = await query.order("name").order("client_code").range(from, from + PAGE_SIZE - 1);
    // Asking for a page past the end is not an error worth showing.
    if (res.error?.code === "PGRST103") return { clients: [] as Client[], total: 0 };
    return { clients: (check(res) as Row[]).map(fromRow), total: res.count ?? 0 };
  });
}

// Tasks keep a copy of the name, so they follow a correction.
async function renameOnTasks(db: SupabaseClient, c: Client) {
  check(await db.from("tasks").update({ client_name: c.name }).eq("client_code", c.code));
  check(await db.from("task_series").update({ client_name: c.name }).eq("client_code", c.code));
}

export function saveClient(db: SupabaseClient, me: Me, body: Row) {
  requireManager(me);
  return guard(async () => {
    const result = cleanClient(body ?? {});
    if ("error" in result) throw new TaskError(400, `${result.error}.`);
    const { client } = result;
    if (body?.mode === "update") {
      const old = check(await db.from("clients").select("*").eq("client_code", client.code).maybeSingle()) as Row;
      if (!old) throw new TaskError(404, "That client is no longer in the list.");
      check(await db.from("clients").update(toRow(client)).eq("client_code", client.code));
      if (old.name !== client.name) await renameOnTasks(db, client);
    } else {
      check(await db.from("clients").insert(toRow(client)), "That Client ID is already used.");
    }
    return { ok: true };
  });
}

/** Adds new clients and updates existing ones, matched on Client ID. */
export function importClients(db: SupabaseClient, me: Me, body: Row) {
  requireManager(me);
  return guard(async () => {
    const rows: Row[] = Array.isArray(body?.clients) ? body.clients : [];
    if (!rows.length) throw new TaskError(400, "There are no clients to import.");
    if (rows.length > IMPORT_BATCH) throw new TaskError(400, `Send at most ${IMPORT_BATCH} clients at a time.`);

    const incoming = new Map<string, Client>();
    for (const row of rows) {
      const result = cleanClient(row ?? {});
      if ("error" in result) throw new TaskError(400, `${result.error}.`);
      incoming.set(result.client.code, result.client);
    }

    const codes = [...incoming.keys()];
    const existing = new Map<string, Client>();
    // Looked up in small groups to keep each request short.
    for (let i = 0; i < codes.length; i += 100) {
      const found = check(await db.from("clients").select("*").in("client_code", codes.slice(i, i + 100))) as Row[];
      for (const r of found) existing.set(r.client_code, fromRow(r));
    }

    const merged = [...incoming.values()].map((c) => {
      const old = existing.get(c.code);
      // A blank cell in the file doesn't wipe what is already recorded.
      return old
        ? { ...c, constitution: c.constitution || old.constitution, joinedYear: c.joinedYear ?? old.joinedYear }
        : c;
    });
    check(await db.from("clients").upsert(merged.map(toRow), { onConflict: "client_code" }));
    for (const c of merged) {
      const old = existing.get(c.code);
      if (old && old.name !== c.name) await renameOnTasks(db, c);
    }
    return { added: merged.length - existing.size, updated: existing.size };
  });
}

export function deleteClient(db: SupabaseClient, me: Me, body: Row) {
  if (!isSuper(me.role)) throw new TaskError(403, "Only a Super Admin can delete a client.");
  return guard(async () => {
    check(await db.from("clients").delete().eq("client_code", cleanText(body?.code, 30)));
    return { ok: true };
  });
}

export function allClients(db: SupabaseClient, me: Me) {
  requireManager(me);
  return guard(async () => ({
    clients: (await readAll((from, to) => db.from("clients").select("*").order("client_code").range(from, to))).map(fromRow),
  }));
}
