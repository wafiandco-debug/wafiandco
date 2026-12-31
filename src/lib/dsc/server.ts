// The DSC register on the server: one list shared by everyone. All signed-in
// staff can see it, add, edit, upload, record Inward and Outward, and see a PIN
// (which is logged). Exporting every PIN is for Managers and Super Admins, and
// only a Super Admin deletes. No history of movements is kept.
import type { SupabaseClient } from "@supabase/supabase-js";
import { allClients, searchClients } from "../tasks/clients";
import { isSuper, todayIST, type Me } from "../tasks/rules";
import { TaskError, check, readAll, requireManager } from "../tasks/server";
import { openPin, sealPin } from "./pin";
import {
  DSC_BATCH,
  byDscNo,
  checkDscRows,
  cleanDscRows,
  cleanMovement,
  cleanRecord,
  findSimilar,
  nextDscNo,
  type DscFields,
  type DscRecord,
} from "./rules";

export const DSC_SETUP_MESSAGE =
  "The DSC register isn't set up yet. Run supabase/dsc-register.sql in the Supabase SQL Editor.";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

const toRecord = (r: Row): DscRecord => ({
  id: r.id,
  dscNo: r.dsc_no,
  entityCode: r.entity_code ?? null,
  entityName: r.entity_name ?? "",
  partyName: r.party_name,
  status: r.status,
  inwardDate: r.inward_date ?? null,
  inwardBy: r.inward_by ?? "",
  outwardDate: r.outward_date ?? null,
  outwardBy: r.outward_by ?? "",
  expiryDate: r.expiry_date ?? null,
  hasPin: Boolean(r.pin_encrypted),
  updatedBy: r.updated_by_name ?? "",
  updatedAt: r.updated_at ?? "",
});

const stamp = (me: Me) => ({ updated_by_name: me.name, updated_at: new Date().toISOString() });

async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    // A missing table here means the DSC script hasn't been run.
    if (err instanceof TaskError && err.status === 503) throw new TaskError(503, DSC_SETUP_MESSAGE);
    throw err;
  }
}

const loadRows = (db: SupabaseClient) =>
  readAll((from, to) => db.from("dsc_register").select("*").order("dsc_no").range(from, to));

async function findRow(db: SupabaseClient, id: unknown): Promise<Row> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new TaskError(404, "That DSC is not in the register.");
  const row = check(await db.from("dsc_register").select("*").eq("id", id).maybeSingle()) as Row;
  if (!row) throw new TaskError(404, "That DSC is not in the register.");
  return row;
}

// Who looked at PINs is recorded; the PINs themselves never are.
async function logPinUse(db: SupabaseClient, me: Me, event: string, tool: string) {
  const res = await db.from("staff_activity").insert({ user_id: me.id, event, tool });
  if (res.error) console.error("dsc activity log failed:", res.error.message);
}

export function listDsc(db: SupabaseClient) {
  return guard(async () => ({ records: (await loadRows(db)).map(toRecord).sort(byDscNo), today: todayIST() }));
}

/**
 * Client names for the Entity Name box, for any staff member. Only the ID, name
 * and constitution are passed on.
 */
export async function dscClients(db: SupabaseClient, q: string, all: boolean) {
  const reader: Me = { id: "", name: "", role: "manager" };
  const found = all ? await allClients(db, reader) : await searchClients(db, reader, q, 0);
  return {
    clients: found.clients.map(({ code, name, constitution }) => ({ code, name, constitution })),
    total: "total" in found ? (found.total as number) : found.clients.length,
  };
}

const columns = (f: DscFields) => ({
  entity_code: f.entityCode || null,
  entity_name: f.entityName,
  party_name: f.partyName,
  status: f.status,
  inward_date: f.inwardDate,
  inward_by: f.inwardBy,
  outward_date: f.outwardDate,
  outward_by: f.outwardBy,
  expiry_date: f.expiryDate,
});

const SAME_NUMBER = "That DSC No. is already used.";

// Numbers come only from here. If two people add at the same moment, the
// second takes the next one.
async function insertNumbered(db: SupabaseClient, row: object, taken: Set<string>): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const dsc_no = nextDscNo(taken);
    const res = await db.from("dsc_register").insert({ ...row, dsc_no });
    taken.add(dsc_no);
    if (res.error?.code === "23505" && attempt < 5) continue;
    check(res, SAME_NUMBER);
    return;
  }
}

/**
 * Adds or corrects a DSC. When the name looks like one already registered,
 * nothing is saved and those entries are returned, until the person confirms.
 */
export function saveDsc(db: SupabaseClient, me: Me, body: Row) {
  return guard(async () => {
    const result = cleanRecord(body ?? {});
    if ("error" in result) throw new TaskError(400, `${result.error}.`);
    const f = result.fields;

    // The entity is None or one from the client list, under the name held there.
    if (f.entityCode) {
      const client = check(await db.from("clients").select("name").eq("client_code", f.entityCode).maybeSingle()) as Row;
      if (!client) throw new TaskError(400, "Choose None or an entity from the client list.");
      f.entityName = client.name;
    }
    const pin = f.pin ? { pin_encrypted: sealPin(f.pin) } : body?.removePin === true ? { pin_encrypted: "" } : {};

    const old = body?.id ? await findRow(db, body.id) : null;
    const rows = await loadRows(db);
    // Asked when adding, and when an edit changes whose DSC it is.
    const changed = !old || old.party_name !== f.partyName || (old.entity_name ?? "") !== f.entityName;
    if (changed && body?.confirmed !== true) {
      const similar = findSimilar(rows.map(toRecord), f.partyName, f.entityName, old?.id).sort(byDscNo);
      if (similar.length) return { ok: false, similar };
    }

    if (old) {
      check(await db.from("dsc_register").update({ ...columns(f), ...pin, ...stamp(me) }).eq("id", old.id));
    } else {
      await insertNumbered(db, { ...columns(f), ...pin, ...stamp(me) }, new Set(rows.map((r) => r.dsc_no)));
    }
    return { ok: true };
  });
}

/** Records an Inward or Outward. Only the latest of each is kept. */
export function moveDsc(db: SupabaseClient, me: Me, body: Row, today = todayIST()) {
  return guard(async () => {
    const result = cleanMovement(body ?? {}, today);
    if ("error" in result) throw new TaskError(400, `${result.error}.`);
    const { direction, date, by } = result.movement;
    const old = await findRow(db, body?.id);
    const change = direction === "IN" ? { inward_date: date, inward_by: by } : { outward_date: date, outward_by: by };
    check(await db.from("dsc_register").update({ status: direction, ...change, ...stamp(me) }).eq("id", old.id));
    return { ok: true };
  });
}

export function revealPin(db: SupabaseClient, me: Me, body: Row) {
  return guard(async () => {
    const row = await findRow(db, body?.id);
    if (!row.pin_encrypted) throw new TaskError(404, "No PIN is saved for this DSC.");
    const pin = openPin(row.pin_encrypted);
    if (pin === null) throw new TaskError(409, "This PIN can no longer be read. Enter it again.");
    await logPinUse(db, me, "dsc_pin_viewed", row.dsc_no);
    return { pin };
  });
}

/** Every PIN, for an Excel export that asks for them. */
export function exportPins(db: SupabaseClient, me: Me) {
  requireManager(me);
  return guard(async () => {
    const pins: Record<string, string> = {};
    for (const r of await loadRows(db)) if (r.pin_encrypted) pins[r.id] = openPin(r.pin_encrypted) ?? "";
    await logPinUse(db, me, "dsc_pins_exported", `${Object.keys(pins).length} PINs`);
    return { pins };
  });
}

export function deleteDsc(db: SupabaseClient, me: Me, body: Row) {
  if (!isSuper(me.role)) throw new TaskError(403, "Only a Super Admin can delete a DSC.");
  return guard(async () => {
    const row = await findRow(db, body?.id);
    check(await db.from("dsc_register").delete().eq("id", row.id));
    return { ok: true };
  });
}

/**
 * Adds rows from a file, and fills in details of DSCs already registered. An
 * upload never changes whether a registered DSC is IN or OUT, so uploading an
 * old list again can't undo what has been recorded since.
 */
export function importDsc(db: SupabaseClient, me: Me, body: Row) {
  return guard(async () => {
    const rows = cleanDscRows(body?.rows);
    if (!rows.length) throw new TaskError(400, "There is nothing to upload.");
    if (rows.length > DSC_BATCH) throw new TaskError(400, `Send at most ${DSC_BATCH} rows at a time.`);

    const [clients, registered] = await Promise.all([
      readAll((from, to) => db.from("clients").select("client_code, name").order("client_code").range(from, to)),
      loadRows(db),
    ]);
    const checked = checkDscRows(rows, {
      clients: clients.map((c) => ({ code: c.client_code, name: c.name })),
      records: registered.map(toRecord),
      today: todayIST(),
    });

    const taken = new Set<string>(registered.map((r) => r.dsc_no));
    let added = 0;
    let updated = 0;
    const problems: { row: number; problem: string }[] = [];
    for (const c of checked) {
      const f = c.fields;
      if (!f) {
        problems.push({ row: c.input.row, problem: c.errors.join("; ") });
        continue;
      }
      const pin = f.pin ? { pin_encrypted: sealPin(f.pin) } : {};
      try {
        if (c.existingId) {
          // Blank cells leave what is recorded as it is.
          const details = {
            party_name: f.partyName,
            // A blank entity cell keeps what is there; "None" clears it.
            ...(f.entityName || c.input.entityName.toLowerCase() === "none"
              ? { entity_name: f.entityName, entity_code: f.entityCode || null }
              : {}),
            ...(f.expiryDate ? { expiry_date: f.expiryDate } : {}),
          };
          check(await db.from("dsc_register").update({ ...details, ...pin, ...stamp(me) }).eq("id", c.existingId));
          updated++;
        } else {
          await insertNumbered(db, { ...columns(f), ...pin, ...stamp(me) }, taken);
          added++;
        }
      } catch (err) {
        if (!(err instanceof TaskError) || err.status === 503) throw err;
        problems.push({ row: c.input.row, problem: err.message });
      }
    }
    return { added, updated, problems };
  });
}
