// DSC register rules, shared by the screen and the server. No database access.
import { parseDate } from "../gst/dates";
import type { CellValue } from "../gst/types";
import type { WSheet } from "../gst/writeXlsx";
import { isoToSerial } from "../gst/writeXlsx";
import { formatDate, isDate } from "../tasks/rules";

export type DscStatus = "IN" | "OUT";

export interface DscRecord {
  id: string;
  dscNo: string;
  /** Client ID, when the entity was chosen from the client list. */
  entityCode: string | null;
  entityName: string;
  partyName: string;
  status: DscStatus;
  inwardDate: string | null;
  inwardBy: string;
  outwardDate: string | null;
  outwardBy: string;
  expiryDate: string | null;
  /** The PIN itself is only sent when someone asks to see it. */
  hasPin: boolean;
}

/** Days before expiry from which a DSC is flagged. */
export const EXPIRY_WARNING_DAYS = 30;
export const DSC_MAX_ROWS = 1000;
export const DSC_BATCH = 100;

export type ExpiryState = "expired" | "soon" | "ok" | "none";

export function expiryState(expiry: string | null, today: string): ExpiryState {
  if (!expiry) return "none";
  if (expiry < today) return "expired";
  const days = (Date.parse(expiry) - Date.parse(today)) / 86400000;
  return days <= EXPIRY_WARNING_DAYS ? "soon" : "ok";
}

export const byDscNo = (a: { dscNo: string }, b: { dscNo: string }) =>
  a.dscNo.localeCompare(b.dscNo, "en", { numeric: true });

/** "DSC-001", "DSC-002"... one past the highest already used. */
export function nextDscNo(taken: Iterable<string>): string {
  let max = 0;
  for (const no of taken) {
    const m = no.match(/^DSC-(\d+)$/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `DSC-${String(max + 1).padStart(3, "0")}`;
}

/** The Remark column: who brought it in and who took it out, latest of each. */
export function remarkLines(r: Pick<DscRecord, "inwardDate" | "inwardBy" | "outwardDate" | "outwardBy">) {
  const line = (label: "Inward" | "Outward", by: string, date: string | null) =>
    by || date ? { label, text: [by, date ? formatDate(date) : ""].filter(Boolean).join(" · ") } : null;
  return [line("Inward", r.inwardBy, r.inwardDate), line("Outward", r.outwardBy, r.outwardDate)].filter(
    (x) => x !== null
  );
}

const text = (v: unknown, max: number) =>
  (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, max);

export interface DscFields {
  dscNo: string;
  entityCode: string;
  entityName: string;
  partyName: string;
  status: DscStatus;
  inwardDate: string | null;
  inwardBy: string;
  outwardDate: string | null;
  outwardBy: string;
  expiryDate: string | null;
  pin: string;
}

/** Checks what was typed into the add or edit form. */
export function cleanRecord(raw: Record<string, unknown>): { error: string } | { fields: DscFields } {
  const partyName = text(raw.partyName, 120);
  if (!partyName) return { error: "Enter the party name" };
  const dates: Record<"inwardDate" | "outwardDate" | "expiryDate", string | null> = {
    inwardDate: null,
    outwardDate: null,
    expiryDate: null,
  };
  for (const key of Object.keys(dates) as (keyof typeof dates)[]) {
    const v = text(raw[key], 20);
    if (v && !isDate(v)) return { error: "Enter a valid date" };
    dates[key] = v || null;
  }
  return {
    fields: {
      dscNo: text(raw.dscNo, 30),
      entityCode: text(raw.entityCode, 30),
      entityName: text(raw.entityName, 200),
      partyName,
      status: raw.status === "OUT" ? "OUT" : "IN",
      inwardBy: text(raw.inwardBy, 120),
      outwardBy: text(raw.outwardBy, 120),
      pin: typeof raw.pin === "string" ? raw.pin.trim().slice(0, 64) : "",
      ...dates,
    },
  };
}

/** Checks an Inward or Outward entry. */
export function cleanMovement(raw: Record<string, unknown>, today: string) {
  const direction: DscStatus | null = raw.direction === "IN" || raw.direction === "OUT" ? raw.direction : null;
  if (!direction) return { error: "Choose Inward or Outward" } as const;
  const date = text(raw.date, 20);
  if (!isDate(date)) return { error: "Enter the date" } as const;
  if (date > today) return { error: "The date can't be in the future" } as const;
  const by = text(raw.by, 120);
  if (!by) return { error: direction === "IN" ? "Enter who brought it in, or choose New" : "Enter who took it out" } as const;
  return { movement: { direction, date, by } } as const;
}

// ---------- sorting and filtering ----------

export type DscColumn = "dscNo" | "entity" | "party" | "status" | "remark" | "expiry";
export type DscSort = { column: DscColumn; dir: "asc" | "desc" };
/** For each column, the values ticked. Nothing ticked means everything shows. */
export type DscFilters = Partial<Record<DscColumn, string[]>>;

/** The newest DSC number on top. */
export const DEFAULT_SORT: DscSort = { column: "dscNo", dir: "desc" };

export const DSC_COLUMNS: Record<DscColumn, { label: string; asc: string; desc: string }> = {
  dscNo: { label: "DSC No.", asc: "Oldest first", desc: "Latest first" },
  entity: { label: "Entity Name", asc: "A to Z", desc: "Z to A" },
  party: { label: "Party Name", asc: "A to Z", desc: "Z to A" },
  status: { label: "Status", asc: "IN first", desc: "OUT first" },
  remark: { label: "Remark", asc: "Earliest movement first", desc: "Latest movement first" },
  expiry: { label: "Expiry Date", asc: "Soonest first", desc: "Latest first" },
};

const NONE = "(none)";
const monthOf = (iso: string) => formatDate(iso).slice(3); // "19 Dec 2027" to "Dec 2027"

/** What a row can be filtered by in a column. */
export function columnValues(r: DscRecord, column: DscColumn): string[] {
  if (column === "dscNo") return [r.dscNo];
  if (column === "entity") return [r.entityName || NONE];
  if (column === "party") return [r.partyName];
  if (column === "status") return [r.status];
  if (column === "expiry") return [r.expiryDate ? monthOf(r.expiryDate) : NONE];
  const people = [r.inwardBy && `Inward: ${r.inwardBy}`, r.outwardBy && `Outward: ${r.outwardBy}`].filter(Boolean);
  return people.length ? people : [NONE];
}

// What a column sorts by. Empty stays at the bottom whichever way it is sorted.
function sortKey(r: DscRecord, column: DscColumn): string {
  if (column === "dscNo") return r.dscNo;
  if (column === "entity") return r.entityName;
  if (column === "party") return r.partyName;
  if (column === "status") return r.status; // "IN" sorts before "OUT"
  if (column === "expiry") return r.expiryDate ?? "";
  return (r.status === "IN" ? r.inwardDate : r.outwardDate) ?? "";
}

export function viewDsc(records: DscRecord[], sort: DscSort, filters: DscFilters): DscRecord[] {
  const active = Object.entries(filters).filter(([, v]) => v?.length) as [DscColumn, string[]][];
  const sign = sort.dir === "asc" ? 1 : -1;
  return records
    .filter((r) => active.every(([column, ticked]) => columnValues(r, column).some((v) => ticked.includes(v))))
    .sort((a, b) => {
      const x = sortKey(a, sort.column);
      const y = sortKey(b, sort.column);
      if (!x !== !y) return x ? -1 : 1;
      // Equal rows stay latest first.
      return sign * x.localeCompare(y, "en", { numeric: true }) || byDscNo(b, a);
    });
}

/** The choices in a column's filter, with how many rows have each. */
export function filterChoices(records: DscRecord[], column: DscColumn): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  // Months are listed in date order, the rest alphabetically; "(none)" last.
  const order = new Map<string, string>();
  for (const r of records) {
    for (const value of columnValues(r, column)) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
      order.set(value, column === "expiry" ? (r.expiryDate ?? "") : value);
    }
  }
  const newestFirst = column === "dscNo" ? -1 : 1;
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) =>
      a.value === NONE
        ? 1
        : b.value === NONE
          ? -1
          : newestFirst * order.get(a.value)!.localeCompare(order.get(b.value)!, "en", { numeric: true })
    );
}

// ---------- spreadsheet upload ----------

export interface DscRow {
  /** Row number in the file. */
  row: number;
  dscNo: string;
  entityCode: string;
  entityName: string;
  /** A "Name - Client ID" list, as some registers keep it. */
  linkedFile: string;
  partyName: string;
  status: string;
  /** Dates are YYYY-MM-DD once read, or the original text if unreadable. */
  inwardDate: string;
  inwardBy: string;
  outwardDate: string;
  outwardBy: string;
  expiryDate: string;
  pin: string;
}

type Field = Exclude<keyof DscRow, "row">;

// Only these columns are read. Anything else in a file, such as PAN, email or
// phone, is never looked at and never leaves the computer.
const HEADERS: Record<Field, string[]> = {
  dscNo: ["dsc no", "dsc number"],
  entityCode: ["client id", "client code"],
  entityName: ["entity name", "organisation", "organization"],
  linkedFile: ["linked file no", "linked file"],
  partyName: ["party name", "party name (dsc owner)", "dsc owner", "person name"],
  status: ["in/out", "status (in/out)", "status", "giving - receiving log / availability", "availability"],
  inwardDate: ["inward date"],
  inwardBy: ["inward by"],
  outwardDate: ["outward date"],
  outwardBy: ["outward by"],
  expiryDate: ["expiry date", "valid to", "expiry", "valid till", "valid upto"],
  pin: ["dsc pin", "pin", "token password"],
};

const headingKey = (v: CellValue) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/\*/g, "")
    .replace(/\.$/, "")
    .replace(/\s+/g, " ")
    .trim();

export function parseStatus(v: string): DscStatus | "" {
  const key = v.toLowerCase().replace(/[^a-z]/g, "");
  if (["in", "inward", "withca", "available", "office", "inoffice"].includes(key)) return "IN";
  if (["out", "outward", "withclient", "withowner", "withparty", "given", "givenout"].includes(key)) return "OUT";
  return "";
}

const SLASHED = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/;
export type DateOrder = "day-first" | "month-first" | "unsure" | "mixed";

/** Works out from all the dates in a file whether the day or the month is written first. */
export function dateOrder(values: CellValue[]): DateOrder {
  let dayFirst = false;
  let monthFirst = false;
  let either = false;
  for (const v of values) {
    const m = typeof v === "string" ? v.trim().match(SLASHED) : null;
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    // An impossible date says nothing about the order; it is reported on its own row.
    if (a > 31 || b > 31 || (a > 12 && b > 12)) continue;
    if (a > 12) dayFirst = true;
    else if (b > 12) monthFirst = true;
    else if (a !== b) either = true;
  }
  if (dayFirst && monthFirst) return "mixed";
  if (monthFirst) return "month-first";
  return !dayFirst && either ? "unsure" : "day-first";
}

function readDate(v: CellValue, order: DateOrder): string {
  const raw = String(v ?? "").trim();
  const m = typeof v === "string" ? raw.match(SLASHED) : null;
  if (m && order === "mixed") return raw;
  const parsed = parseDate(m && order === "month-first" ? `${m[2]}/${m[1]}/${m[3]}` : v);
  return parsed.status === "ok" ? parsed.iso! : raw;
}

const asText = (v: CellValue) => String(v ?? "").trim();

export function parseDscSheets(sheets: { rows: CellValue[][] }[]): {
  rows: DscRow[];
  noHeader: boolean;
  order: DateOrder;
} {
  for (const sheet of sheets) {
    for (let h = 0; h < Math.min(sheet.rows.length, 20); h++) {
      const cells = (sheet.rows[h] ?? []).map(headingKey);
      const columns = Object.fromEntries(
        (Object.keys(HEADERS) as Field[]).map((f) => [f, HEADERS[f].map((n) => cells.indexOf(n)).filter((i) => i >= 0)])
      ) as Record<Field, number[]>;
      if (!columns.partyName.length || !(columns.expiryDate.length || columns.status.length || columns.dscNo.length)) continue;

      const body = sheet.rows.slice(h + 1);
      const dateColumns = (["inwardDate", "outwardDate", "expiryDate"] as const).flatMap((f) => columns[f].slice(0, 1));
      const order = dateOrder(body.flatMap((r) => dateColumns.map((i) => r?.[i] ?? null)));

      const rows: DscRow[] = [];
      body.forEach((cellsIn, i) => {
        const cell = (f: Field) => (columns[f].length ? (cellsIn?.[columns[f][0]] ?? null) : null);
        // A "Status" column may say Valid or Expired, which is not IN or OUT, so
        // the first column that does say one of those wins.
        const states = columns.status.map((c) => asText(cellsIn?.[c] ?? null));
        const availability = columns.status.filter((c) => cells[c] !== "status").map((c) => asText(cellsIn?.[c] ?? null));
        const row: DscRow = {
          row: h + i + 2,
          dscNo: asText(cell("dscNo")),
          entityCode: asText(cell("entityCode")),
          entityName: asText(cell("entityName")),
          linkedFile: asText(cell("linkedFile")),
          partyName: asText(cell("partyName")),
          status: states.map(parseStatus).find(Boolean) || availability.find(Boolean) || "",
          inwardDate: readDate(cell("inwardDate"), order),
          inwardBy: asText(cell("inwardBy")),
          outwardDate: readDate(cell("outwardDate"), order),
          outwardBy: asText(cell("outwardBy")),
          expiryDate: readDate(cell("expiryDate"), order),
          pin: asText(cell("pin")),
        };
        if (Object.entries(row).some(([k, v]) => k !== "row" && v)) rows.push(row);
      });
      return { rows, noHeader: false, order };
    }
  }
  return { rows: [], noHeader: true, order: "day-first" };
}

/** Rows as received by the server: text only, whatever was sent. */
export function cleanDscRows(raw: unknown): DscRow[] {
  return (Array.isArray(raw) ? raw : []).map((x) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const out = { row: Number(r.row) || 0 } as DscRow;
    for (const f of Object.keys(HEADERS) as Field[]) out[f] = text(r[f], f === "linkedFile" ? 500 : 200);
    return out;
  });
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/private\s+limited|pvt\.?\s*ltd\.?/g, "pl")
    .replace(/[^a-z0-9]/g, "");
const similar = (a: string, b: string) => {
  const x = norm(a);
  const y = norm(b);
  return Boolean(x && y) && (x.includes(y) || y.includes(x));
};

/** Finds the row's entity in the client list, by Client ID first and then by name. */
export function resolveEntity(
  row: Pick<DscRow, "entityCode" | "entityName" | "linkedFile">,
  clients: Map<string, string>
): { code: string; name: string; warnings: string[] } {
  const linked = row.linkedFile.split(",").flatMap((part) => {
    const m = part.trim().match(/^(.*?)\s*-\s*(\d{4}-\d{2}\/\w+)$/);
    return m ? [{ name: m[1].trim(), code: m[2] }] : [];
  });
  const candidates = row.entityCode ? [{ name: row.entityName, code: row.entityCode }] : linked;
  const known = candidates.filter((c) => clients.has(c.code));
  const names = row.entityName.split("/").map((s) => s.trim()).filter(Boolean);
  const warnings = candidates
    .filter((c) => !clients.has(c.code))
    .map((c) => `Client ID ${c.code} is not in the client list`);

  if (known.length) {
    const pick =
      names.map((n) => known.find((c) => similar(clients.get(c.code)!, n))).find(Boolean) ?? known[0];
    const name = clients.get(pick.code)!;
    if (names.length && !names.some((n) => similar(name, n))) {
      warnings.push(`Linked to ${pick.code} "${name}", but the file says "${row.entityName}"`);
    }
    for (const other of known) if (other.code !== pick.code) warnings.push(`Also linked to ${other.code}; only one entity is kept`);
    return { code: pick.code, name, warnings };
  }
  const byName = row.entityName ? [...clients].filter(([, n]) => norm(n) === norm(row.entityName)) : [];
  if (byName.length === 1) return { code: byName[0][0], name: byName[0][1], warnings };
  return { code: "", name: row.entityName || candidates[0]?.name || "", warnings };
}

export interface CheckedDsc {
  input: DscRow;
  errors: string[];
  warnings: string[];
  /** The register entry this row changes; empty for a new one. */
  existingId: string;
  fields?: DscFields;
}

export function checkDscRows(
  rows: DscRow[],
  { clients, records, today }: { clients: { code: string; name: string }[]; records: DscRecord[]; today: string }
): CheckedDsc[] {
  const clientNames = new Map(clients.map((c) => [c.code, c.name]));
  const keyOf = (party: string, entity: string, expiry: string | null) => `${norm(party)}|${norm(entity)}|${expiry ?? ""}`;
  const byNo = new Map(records.map((r) => [r.dscNo.toLowerCase(), r]));
  const byKey = new Map(records.map((r) => [keyOf(r.partyName, r.entityName, r.expiryDate), r]));
  const seen = new Map<string, number>();

  return rows.map((input) => {
    const errors: string[] = [];
    const entity = resolveEntity(input, clientNames);
    const warnings = [...entity.warnings];
    if (!input.partyName) errors.push("Party Name is missing");
    const date = (value: string, label: string) => {
      if (!value) return null;
      if (isDate(value)) return value;
      errors.push(`${label} "${value}" can't be read as a date`);
      return null;
    };
    const expiryDate = date(input.expiryDate, "Expiry Date");
    const inwardDate = date(input.inwardDate, "Inward Date");
    const outwardDate = date(input.outwardDate, "Outward Date");
    const status = input.status ? parseStatus(input.status) : "IN";
    if (!status) errors.push(`Status "${input.status}" should be IN or OUT`);
    if (input.pin.length > 64) errors.push("The DSC PIN is too long");
    if (expiryState(expiryDate, today) === "expired") warnings.push("This DSC has expired");

    const key = input.dscNo ? input.dscNo.toLowerCase() : keyOf(input.partyName, entity.name, expiryDate);
    const earlier = seen.get(key);
    if (earlier) errors.push(`Same as row ${earlier}`);
    else seen.set(key, input.row);
    const existing = input.dscNo ? byNo.get(input.dscNo.toLowerCase()) : byKey.get(key);
    if (existing && norm(existing.partyName) !== norm(input.partyName)) {
      warnings.push(`${existing.dscNo} is "${existing.partyName}" in the register; this renames it`);
    }

    const checked: CheckedDsc = { input, errors, warnings, existingId: existing?.id ?? "" };
    if (!errors.length) {
      checked.fields = {
        dscNo: existing?.dscNo ?? input.dscNo.slice(0, 30),
        entityCode: entity.code,
        entityName: entity.name.slice(0, 200),
        partyName: input.partyName.slice(0, 120),
        status: status as DscStatus,
        inwardDate,
        inwardBy: input.inwardBy.slice(0, 120),
        outwardDate,
        outwardBy: input.outwardBy.slice(0, 120),
        expiryDate,
        pin: input.pin,
      };
    }
    return checked;
  });
}

// ---------- Excel export and template ----------

export const DSC_HEADINGS = [
  "DSC No.",
  "Client ID",
  "Entity Name",
  "Party Name",
  "Status",
  "Inward Date",
  "Inward By",
  "Outward Date",
  "Outward By",
  "Expiry Date",
];
const WIDTHS = [12, 14, 40, 28, 8, 13, 22, 13, 22, 13, 16];

/** The register as a worksheet. The same headings can be uploaded again. */
export function dscSheet(records: DscRecord[], pins?: Record<string, string>): WSheet {
  const date = (d: string | null) => (d ? { v: isoToSerial(d), s: "date" as const } : { v: "", s: "text" as const });
  const cell = (v: string) => ({ v, s: "text" as const });
  const headings = pins ? [...DSC_HEADINGS, "DSC PIN"] : DSC_HEADINGS;
  return {
    name: "DSC Register",
    colWidths: WIDTHS.slice(0, headings.length),
    freeze: { rows: 1 },
    autoFilter: `A1:${pins ? "K" : "J"}${records.length + 1}`,
    landscape: true,
    rows: [
      headings.map((v) => ({ v, s: "header" as const })),
      ...records.map((r) => [
        cell(r.dscNo),
        cell(r.entityCode ?? ""),
        cell(r.entityName),
        cell(r.partyName),
        { v: r.status, s: r.status === "IN" ? ("good" as const) : ("bad" as const) },
        date(r.inwardDate),
        cell(r.inwardBy),
        date(r.outwardDate),
        cell(r.outwardBy),
        date(r.expiryDate),
        ...(pins ? [cell(pins[r.id] ?? "")] : []),
      ]),
    ],
  };
}
