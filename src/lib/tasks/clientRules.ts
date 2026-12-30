// Client list rules, used by the server and by the upload screen.
import { cleanText } from "./rules";

export interface Client {
  code: string;
  name: string;
  constitution: string;
  joinedYear: number | null;
}

export const CONSTITUTIONS = [
  "Individual",
  "Proprietorship",
  "Partnership Firm",
  "LLP",
  "Private Limited Company",
  "One Person Company",
  "Public Limited Company",
  "Trust",
  "Society",
  "HUF",
  "AOP / BOI",
  "Others",
];

export type ClientSort = "code" | "name" | "constitution" | "year";

/** How the Clients page is sorted and filtered. Empty filters match everything. */
export interface ClientView {
  sort: ClientSort;
  dir: "asc" | "desc";
  code: string;
  name: string;
  constitution: string;
  year: string;
}

/** Client IDs are issued in order, so the highest ID is the newest client. */
export const NEWEST_FIRST: ClientView = { sort: "code", dir: "desc", code: "", name: "", constitution: "", year: "" };

/** The filter value for "nothing recorded". */
export const NOT_SET = "(not set)";

/** The values present in the list, to fill the filter drop-downs. */
export interface ClientFacets {
  years: string[];
  constitutions: string[];
}

export const PAGE_SIZE = 50;
export const IMPORT_BATCH = 500;

// Common spellings are tidied; anything unrecognised is kept as typed.
export function normaliseConstitution(v: unknown): string {
  const typed = cleanText(v, 60);
  const key = typed.toLowerCase().replace(/[.()]/g, "").replace(/\s+/g, " ").trim();
  const exact = CONSTITUTIONS.find((c) => c.toLowerCase() === key);
  if (exact) return exact;
  const rules: [RegExp, string][] = [
    [/^(pvt|private) ?(ltd|limited)?( company)?$|^pvt ltd co$/, "Private Limited Company"],
    [/^(public) ?(ltd|limited)?( company)?$/, "Public Limited Company"],
    [/^opc( pvt ltd| private limited)?$|^one person/, "One Person Company"],
    [/^(llp|limited liability partnership)$/, "LLP"],
    [/^(proprietor|proprietary|proprietory|sole propriet)|^prop$|proprietorship( concern| firm)?$/, "Proprietorship"],
    [/^(partnership|firm|partnership concern)$/, "Partnership Firm"],
    [/^(charitable )?trust$/, "Trust"],
    [/^(hindu undivided family)$/, "HUF"],
    [/^(aop|boi|association of persons)$/, "AOP / BOI"],
  ];
  return rules.find(([re]) => re.test(key))?.[1] ?? typed;
}

/** A year from "2019", "2019-20" or a date cell. null when blank, NaN when unreadable. */
export function parseYear(v: unknown, now = new Date()): number | null {
  if (v === null || v === undefined || v === "") return null;
  let year = NaN;
  if (v instanceof Date) year = v.getUTCFullYear();
  else {
    const m = String(v).match(/(?<!\d)(19|20)\d{2}(?!\d)/);
    if (m) year = Number(m[0]);
  }
  return year >= 1950 && year <= now.getUTCFullYear() + 1 ? year : NaN;
}

export function cleanClient(input: {
  code?: unknown;
  name?: unknown;
  constitution?: unknown;
  joinedYear?: unknown;
}): { client: Client } | { error: string } {
  const text = (v: unknown, max: number) => cleanText(typeof v === "number" ? String(v) : v, max);
  const code = text(input.code, 100);
  const name = text(input.name, 200);
  if (!code) return { error: "Client ID is missing" };
  if (code.length > 30) return { error: "Client ID is longer than 30 characters" };
  if (!name) return { error: "Client name is missing" };
  const joinedYear = parseYear(input.joinedYear);
  if (Number.isNaN(joinedYear)) return { error: "Year of joining must be a year such as 2019" };
  return { client: { code, name, constitution: normaliseConstitution(input.constitution), joinedYear } };
}

// ---------- reading an uploaded sheet ----------

type Cell = string | number | boolean | Date | null;

const HEADERS = {
  code: ["client id", "clientid", "client code", "id", "code", "file no", "file number"],
  name: ["client name", "name", "name of client", "name of the client"],
  constitution: ["constitution", "status", "type", "client type", "entity type"],
  joinedYear: ["year of joining", "joining year", "year joined", "year", "doj", "date of joining"],
};

export interface ParsedClients {
  clients: Client[];
  problems: { row: number; message: string }[];
  /** True when no sheet had both a Client ID and a Client Name heading. */
  noHeader: boolean;
}

export function parseClientSheets(sheets: { rows: Cell[][] }[]): ParsedClients {
  const key = (v: Cell) => String(v ?? "").toLowerCase().replace(/[._*:]/g, " ").replace(/\s+/g, " ").trim();
  for (const sheet of sheets) {
    for (let h = 0; h < Math.min(sheet.rows.length, 20); h++) {
      const cells = (sheet.rows[h] ?? []).map(key);
      const find = (names: string[]) => names.map((n) => cells.indexOf(n)).find((i) => i >= 0) ?? -1;
      const col = {
        code: find(HEADERS.code),
        name: find(HEADERS.name),
        constitution: find(HEADERS.constitution),
        joinedYear: find(HEADERS.joinedYear),
      };
      if (col.code < 0 || col.name < 0) continue;

      const out: ParsedClients = { clients: [], problems: [], noHeader: false };
      const seen = new Map<string, number>();
      for (let r = h + 1; r < sheet.rows.length; r++) {
        const row = sheet.rows[r] ?? [];
        if (row.every((v) => key(v) === "")) continue;
        const at = (i: number) => (i < 0 ? "" : row[i]);
        const result = cleanClient({
          code: at(col.code),
          name: at(col.name),
          constitution: at(col.constitution),
          joinedYear: at(col.joinedYear),
        });
        if ("error" in result) {
          out.problems.push({ row: r + 1, message: result.error });
          continue;
        }
        const id = result.client.code.toLowerCase();
        const first = seen.get(id);
        if (first) {
          out.problems.push({ row: r + 1, message: `Client ID ${result.client.code} is already on row ${first}` });
          continue;
        }
        seen.set(id, r + 1);
        out.clients.push(result.client);
      }
      return out;
    }
  }
  return { clients: [], problems: [], noHeader: true };
}
