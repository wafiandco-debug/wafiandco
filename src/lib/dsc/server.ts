// The DSC register on the server. Everyone signed in can see it and record
// Inward and Outward. Managers and Super Admins add, edit, upload and see PINs.
// Only a Super Admin deletes. No history of movements is kept.
import type { SupabaseClient } from "@supabase/supabase-js";
import { canManage, isSuper, todayIST, type Me } from "../tasks/rules";
import { TaskError, check, readAll, requireManager } from "../tasks/server";
import { openPin, sealPin } from "./pin";
import {
  DSC_BATCH,
  byDscNo,
  checkDscRows,
  cleanDscRows,
  cleanMovement,
  cleanRecord,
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

export function saveDsc(db: SupabaseClient, me: Me, body: Row) {
  requireManager(me);
  return guard(async () => {
    const result = cleanRecord(body ?? {});
    if ("error" in result) throw new TaskError(400, `${result.error}.`);
    const f = result.fields;

    // An entity picked from the client list takes its name from there.
    if (f.entityCode) {
      const client = check(await db.from("clients").select("name").eq("client_code", f.entityCode).maybeSingle()) as Row;
      if (client) f.entityName = client.name;
      else f.entityCode = "";
    }
    const pin = f.pin ? { pin_encrypted: sealPin(f.pin) } : body?.removePin === true ? { pin_encrypted: "" } : {};

    if (body?.id) {
      const old = await findRow(db, body.id);
      const row = { ...columns(f), ...pin, ...stamp(me), dsc_no: f.dscNo || old.dsc_no };
      check(await db.from("dsc_register").update(row).eq("id", old.id), SAME_NUMBER);
    } else {
      const dsc_no = f.dscNo || nextDscNo((await loadRows(db)).map((r) => r.dsc_no));
      check(await db.from("dsc_register").insert({ ...columns(f), ...pin, ...stamp(me), dsc_no }), SAME_NUMBER);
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
  requireManager(me);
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
  if (!canManage(me.role)) throw new TaskError(403, "Only a Manager or Super Admin can upload the register.");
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
            ...(f.entityName ? { entity_name: f.entityName, entity_code: f.entityCode || null } : {}),
            ...(f.expiryDate ? { expiry_date: f.expiryDate } : {}),
          };
          check(await db.from("dsc_register").update({ ...details, ...pin, ...stamp(me) }).eq("id", c.existingId));
          updated++;
        } else {
          const dsc_no = f.dscNo || nextDscNo(taken);
          check(await db.from("dsc_register").insert({ ...columns(f), ...pin, ...stamp(me), dsc_no }), SAME_NUMBER);
          taken.add(dsc_no);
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
