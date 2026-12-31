// Bulk task upload: reading the sheet and checking every row against what is
// saved. The upload screen and the server run these same checks.
import { parseDate } from "@/lib/gst/dates";
import type { CellInput, WSheet } from "@/lib/gst/writeXlsx";
import {
  ROLE_LABELS,
  FREQUENCIES,
  cleanNotes,
  cleanText,
  comingPeriods,
  creationDate,
  dueDateOf,
  effectiveChecker,
  formatDate,
  groupChain,
  groupPath,
  isDate,
  isWithin,
  periodMonthLabel,
  periodStart,
  startingPeriod,
  type Frequency,
  type Group,
  type Person,
  type Preset,
  type Schedule,
} from "./rules";

export const BULK_MAX_ROWS = 500;
export const BULK_BATCH = 20;

/** One line of the file, as text. */
export interface BulkRow {
  row: number;
  clientCode: string;
  clientName: string;
  title: string;
  group: string;
  subGroup: string;
  checklist: string;
  assignTo: string;
  dueDate: string;
  repeat: string;
  createDay: string;
  dueDay: string;
  createMonth: string;
  dueMonth: string;
  createNow: string;
  notes: string;
}

/** The saved data a row is checked against. */
export interface BulkLists {
  clients: { code: string; name: string }[];
  people: Person[];
  groups: Group[];
  presets: Preset[];
  openTasks: { clientCode: string | null; title: string }[];
  /** Repeating schedules still running. */
  repeats: { clientCode: string | null; title: string }[];
}

export interface ReadyTask {
  title: string;
  clientCode: string;
  clientName: string;
  groupId: string;
  presetId: string;
  presetName: string;
  items: string[];
  checkers: (string | null)[];
  assigneeId: string;
  dueDate: string;
  notes: string;
  /** Present for a repeating task. */
  repeat?: Schedule & { createNow: boolean };
}

export interface CheckedRow {
  input: BulkRow;
  errors: string[];
  warnings: string[];
  duplicate: boolean;
  /** Present only when there are no errors. */
  task?: ReadyTask;
  /** What was understood, for the preview. */
  client: string;
  assignee: string;
  where: string;
  /** How a repeating row will run, in words. */
  schedule: string;
}

export const BULK_HEADINGS = [
  "Client ID*",
  "Client Name",
  "Task Title",
  "Group",
  "Sub-group",
  "Checklist",
  "Assign To*",
  "Due Date (DD-MM-YYYY)",
  "Repeat",
  "Create Day",
  "Due Day",
  "Create Month",
  "Due Month",
  "Create Now",
  "Notes",
];

// The second sheet of help in the template.
const HELP: [string, string][] = [
  ["Client ID", "As in the Client list sheet."],
  ["Client Name", "Optional. If filled, it must match the Client ID."],
  ["Task Title", "Can be left blank when a Checklist is given."],
  ["Group, Sub-group, Checklist", "As in the Checklists sheet. Optional."],
  ["Assign To", "A name from the Staff sheet."],
  ["Due Date", "For a one-off task, or the first task of a repeating one."],
  ["Repeat", "Monthly, Quarterly, Half-yearly or Yearly. Leave blank for a one-off task."],
  ["Create Day", "Repeating only: day the task is made, 1 to 31. Blank means 1."],
  ["Due Day", "Repeating only, needed: day it is due, 1 to 31."],
  ["Create Month, Due Month", "Not for Monthly. Month within the quarter, half-year or year: 1 is the first. For Yearly you may write April to March. Blank means 1."],
  ["Create Now", "Repeating only. Yes (or blank) also makes one now and needs a Due Date. No waits for the next creation day."],
  ["Notes", "Optional. Don't type passwords, PAN or Aadhaar numbers."],
];

// The template carries the saved names, so they can be copied rather than typed.
export function bulkTemplate(lists: Pick<BulkLists, "people" | "groups" | "presets" | "clients">): WSheet[] {
  const list = (name: string, widths: number[], head: string[], rows: string[][]): WSheet => ({
    name,
    colWidths: widths,
    rows: [head.map((v) => ({ v, s: "header" as const })), ...rows.map((r) => r.map((v): CellInput => ({ v, s: "text" })))],
    freeze: { rows: 1 },
    ...(rows.length ? { autoFilter: `A1:${String.fromCharCode(64 + head.length)}${rows.length + 1}` } : {}),
  });
  const checklists = lists.presets.map((p) => {
    const [group = "", ...rest] = groupChain(lists.groups, p.groupId).map((g) => g.name);
    return [group, rest.join(" > "), p.name];
  });
  return [
    list("Tasks", [14, 34, 34, 16, 22, 30, 24, 22, 14, 12, 10, 14, 12, 12, 34], BULK_HEADINGS, []),
    list("Client list", [16, 50], ["Client ID", "Client Name"], lists.clients.map((c) => [c.code, c.name])),
    list("Checklists", [18, 30, 46], ["Group", "Sub-group", "Checklist"], checklists.sort((a, b) => a.join().localeCompare(b.join()))),
    list("Staff", [34, 18], ["Assign To", "Position"], lists.people.filter((p) => p.active).map((p) => [p.name, ROLE_LABELS[p.role]])),
    list("How to fill", [26, 110], ["Column", "What to type"], HELP),
  ];
}

type Cell = string | number | boolean | Date | null;
type Field = Exclude<keyof BulkRow, "row">;

const HEADERS: Record<Field, string[]> = {
  clientCode: ["client id", "clientid", "client code", "id", "code"],
  clientName: ["client name", "name of client", "name of the client", "client"],
  title: ["task title", "title", "task", "task name"],
  group: ["group"],
  subGroup: ["sub-group", "sub group", "subgroup"],
  checklist: ["checklist", "check list", "checklist name"],
  assignTo: ["assign to", "assigned to", "assignee"],
  dueDate: ["due date", "due on", "due"],
  repeat: ["repeat", "frequency", "how often"],
  createDay: ["create day", "creation day"],
  dueDay: ["due day"],
  createMonth: ["create month", "creation month"],
  dueMonth: ["due month"],
  createNow: ["create now", "create first now", "also create one now"],
  notes: ["notes", "note", "remarks"],
};

const headingKey = (v: Cell) =>
  String(v ?? "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/[._*:]/g, " ").replace(/\s+/g, " ").trim();

// Excel hands over dates as dates; they are kept as YYYY-MM-DD.
function asText(v: Cell, field: Field): string {
  if (field === "dueDate") {
    const parsed = parseDate(v as string | number | Date | null);
    if (parsed.iso) return parsed.iso;
  }
  if (v === null || v === undefined) return "";
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
}

export function parseBulkSheets(sheets: { rows: Cell[][] }[]): { rows: BulkRow[]; noHeader: boolean } {
  for (const sheet of sheets) {
    for (let h = 0; h < Math.min(sheet.rows.length, 20); h++) {
      const cells = (sheet.rows[h] ?? []).map(headingKey);
      const col = Object.fromEntries(
        (Object.keys(HEADERS) as Field[]).map((f) => [f, HEADERS[f].map((n) => cells.indexOf(n)).find((i) => i >= 0) ?? -1])
      ) as Record<Field, number>;
      if ((col.clientCode < 0 && col.clientName < 0) || col.assignTo < 0 || (col.title < 0 && col.checklist < 0)) continue;

      const rows: BulkRow[] = [];
      for (let r = h + 1; r < sheet.rows.length; r++) {
        const cellsIn = sheet.rows[r] ?? [];
        const row = { row: r + 1 } as BulkRow;
        for (const f of Object.keys(HEADERS) as Field[]) row[f] = col[f] < 0 ? "" : asText(cellsIn[col[f]] ?? null, f).trim();
        if ((Object.keys(HEADERS) as Field[]).some((f) => row[f])) rows.push(row);
      }
      return { rows, noHeader: false };
    }
  }
  return { rows: [], noHeader: true };
}

/** Rows as received by the server: text only, whatever was sent. */
export function cleanBulkRows(raw: unknown): BulkRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => {
    const x = (r ?? {}) as Record<string, unknown>;
    return {
      row: Number(x.row) || 0,
      clientCode: cleanText(x.clientCode, 100),
      clientName: cleanText(x.clientName, 200),
      title: cleanText(x.title, 200),
      group: cleanText(x.group, 200),
      subGroup: cleanText(x.subGroup, 200),
      checklist: cleanText(x.checklist, 200),
      assignTo: cleanText(x.assignTo, 200),
      dueDate: cleanText(x.dueDate, 40),
      repeat: cleanText(x.repeat, 40),
      createDay: cleanText(x.createDay, 20),
      dueDay: cleanText(x.dueDay, 20),
      createMonth: cleanText(x.createMonth, 20),
      dueMonth: cleanText(x.dueMonth, 20),
      createNow: cleanText(x.createNow, 10),
      notes: cleanNotes(x.notes),
    };
  });
}

// Spacing, capitals and punctuation don't count when names are compared.
const same = (v: string) =>
  v.toLowerCase().replace(/&/g, "and").replace(/[^\p{L}\p{N}]/gu, "") || v.toLowerCase().trim();
const clientKey = (v: string) => same(v.replace(/^\s*m\/s\.?\s*/i, ""));
const personKey = (v: string) => same(v.replace(/^\s*ca[\s.]+/i, ""));

function groupBy<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return map;
}

// "ROC > Filings > Company" in one cell, or spread over Group and Sub-group.
const pathParts = (...cells: string[]) => cells.flatMap((c) => c.split(/[>›»|]/)).map((p) => p.trim()).filter(Boolean);

function findGroup(groups: Group[], row: BulkRow): { id: string | null } | { error: string } {
  const parts = pathParts(row.group, row.subGroup);
  if (!parts.length) return { id: null };
  const named = (list: Group[], name: string) => list.filter((g) => same(g.name) === same(name));
  let found = named(groups.filter((g) => !g.parentId), parts[0]);
  // A sub-group alone will do if only one is called that.
  if (!found.length && !row.group) found = named(groups, parts[0]);
  if (!found.length) return { error: `There is no group called "${parts[0]}"` };
  if (found.length > 1) return { error: `"${parts[0]}" is in more than one place: fill in Group` };
  let group = found[0];
  for (const part of parts.slice(1)) {
    const next = named(groups.filter((g) => g.parentId === group.id), part)[0];
    if (!next) return { error: `"${group.name}" has no sub-group called "${part}"` };
    group = next;
  }
  return { id: group.id };
}

const FREQUENCY_WORDS: Record<string, Frequency> = {
  monthly: "monthly",
  month: "monthly",
  everymonth: "monthly",
  quarterly: "quarterly",
  quarter: "quarterly",
  everyquarter: "quarterly",
  halfyearly: "half-yearly",
  halfyear: "half-yearly",
  yearly: "yearly",
  year: "yearly",
  annual: "yearly",
  annually: "yearly",
};
const YEAR_MONTHS = ["apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec", "jan", "feb", "mar"];

// The repeat columns. A row with no Repeat is a one-off task, and says so if the
// other repeat columns were filled, so nothing is dropped without notice.
function readSchedule(row: BulkRow): { schedule?: Schedule & { createNow: boolean }; errors: string[] } {
  const extra = [row.createDay, row.dueDay, row.createMonth, row.dueMonth, row.createNow].some(Boolean);
  const word = row.repeat.toLowerCase().replace(/[^a-z]/g, "");
  if (["", "no", "none", "oneoff", "once"].includes(word) && !/\d/.test(row.repeat)) {
    return { errors: extra ? ["Repeat is blank: fill it in, or clear the repeat columns"] : [] };
  }
  const frequency = Object.hasOwn(FREQUENCY_WORDS, word) ? FREQUENCY_WORDS[word] : undefined;
  if (!frequency) return { errors: [`Repeat "${row.repeat}" isn't one of Monthly, Quarterly, Half-yearly, Yearly`] };

  const errors: string[] = [];
  const { months, unit } = FREQUENCIES[frequency];
  const day = (text: string, label: string, blank: number | null) => {
    if (!text && blank !== null) return blank;
    const n = Number(text.match(/^(\d{1,2})\s*(st|nd|rd|th)?$/i)?.[1]);
    if (n >= 1 && n <= 31) return n;
    errors.push(text ? `${label} "${text}" must be a day from 1 to 31` : `${label} is missing`);
    return 1;
  };
  const month = (text: string, label: string) => {
    if (!text) return 1;
    const named = frequency === "yearly" ? YEAR_MONTHS.indexOf(text.toLowerCase().slice(0, 3)) + 1 : 0;
    const n = named || Number(text.match(/^(\d{1,2})\s*(st|nd|rd|th)?( month)?$/i)?.[1]);
    if (n >= 1 && n <= months) return n;
    errors.push(months === 1 ? `${label} isn't used for a monthly task: leave it blank` : `${label} "${text}" must be from 1 to ${months}, the month within the ${unit}`);
    return 1;
  };
  const yes = row.createNow.toLowerCase();
  if (!["", "yes", "y", "no", "n", "true", "false"].includes(yes)) errors.push(`Create Now "${row.createNow}" must be Yes or No`);
  const schedule = {
    frequency,
    createMonth: month(row.createMonth, "Create Month"),
    createDay: day(row.createDay, "Create Day", 1),
    dueMonth: month(row.dueMonth, "Due Month"),
    dueDay: day(row.dueDay, "Due Day", null),
    createNow: !["no", "n", "false"].includes(yes),
  };
  return errors.length ? { errors } : { schedule, errors };
}

// "Monthly, made on day 1. Next: 01 Jan 2027, due 20 Jan 2027."
function scheduleWords(s: Schedule & { createNow: boolean }, today: string) {
  const last = s.createNow ? periodStart(today, s.frequency) : startingPeriod(s, today);
  const [next] = comingPeriods(last, s, 1);
  const made = creationDate(next, s);
  const when = `day ${s.createDay}${FREQUENCIES[s.frequency].months > 1 ? ` of ${periodMonthLabel(s.frequency, s.createMonth)}` : ""}`;
  const first = s.createNow ? "One now, then" : "First one";
  return `${FREQUENCIES[s.frequency].label}, made on ${when}. ${first} ${made <= today ? "today" : formatDate(made)}, due ${formatDate(dueDateOf(next, s))}`;
}

export function checkBulkRows(rows: BulkRow[], lists: BulkLists, today: string): CheckedRow[] {
  const byCode = new Map(lists.clients.map((c) => [c.code.toLowerCase(), c]));
  const byName = groupBy(lists.clients, (c) => clientKey(c.name));
  const taskKey = (code: string, title: string) => `${code.toLowerCase()}|${same(title)}`;
  const open = new Set(lists.openTasks.map((t) => taskKey(t.clientCode ?? "", t.title)));
  const repeating = new Set(lists.repeats.map((t) => taskKey(t.clientCode ?? "", t.title)));
  const inFile = new Map<string, number>();

  return rows.map((input) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    // ---- client ----
    let client: { code: string; name: string } | undefined;
    const sameName = input.clientName ? (byName.get(clientKey(input.clientName)) ?? []) : [];
    if (input.clientCode) {
      client = byCode.get(input.clientCode.toLowerCase());
      const hint = sameName.length === 1 ? `; "${sameName[0].name}" is Client ID ${sameName[0].code}` : "";
      if (!client) errors.push(`Client ID ${input.clientCode} is not in the client list${hint}`);
      else if (input.clientName && clientKey(input.clientName) !== clientKey(client.name)) {
        errors.push(`Client ID ${client.code} is "${client.name}" in your list, not "${input.clientName}"${hint}`);
      }
    } else if (!input.clientName) errors.push("Client ID is missing");
    else if (sameName.length === 1) {
      client = sameName[0];
      warnings.push(`Client ID ${client.code} taken from the name`);
    } else if (sameName.length) errors.push(`More than one client is called "${input.clientName}": fill in Client ID`);
    else errors.push(`"${input.clientName}" is not in the client list`);

    // ---- who it is for ----
    let assignee: Person | undefined;
    if (!input.assignTo) errors.push("Assign To is missing");
    else {
      const matches = lists.people.filter((p) => personKey(p.name) === personKey(input.assignTo));
      const active = matches.filter((p) => p.active);
      if (active.length === 1) assignee = active[0];
      else if (active.length) errors.push(`More than one person is called "${input.assignTo}"`);
      else if (matches.length) errors.push(`${matches[0].name} is deactivated`);
      else {
        const close = lists.people.filter((p) => p.active && personKey(p.name).includes(personKey(input.assignTo)));
        errors.push(`"${input.assignTo}" is not in the staff list${close.length === 1 ? `: did you mean ${close[0].name}?` : ""}`);
      }
    }

    // ---- group and checklist ----
    let preset: Preset | undefined;
    const group = findGroup(lists.groups, input);
    if ("error" in group) errors.push(group.error);
    else if (input.checklist) {
      let matches = lists.presets.filter((p) => same(p.name) === same(input.checklist));
      if (group.id) {
        matches = matches.filter((p) => isWithin(lists.groups, p.groupId, group.id!));
        const direct = matches.filter((p) => p.groupId === group.id);
        if (direct.length) matches = direct;
      }
      if (matches.length === 1) preset = matches[0];
      else if (matches.length) {
        const places = matches.map((p) => groupPath(lists.groups, p.groupId)).join(", ");
        errors.push(`"${input.checklist}" is in more than one place (${places}): fill in Sub-group`);
      } else errors.push(`There is no checklist "${input.checklist}"${group.id ? ` under ${groupPath(lists.groups, group.id)}` : ""}`);
    }

    // ---- title, date, notes ----
    const title = cleanText(input.title || preset?.name, 200);
    if (!title) errors.push("Task Title is missing");
    let dueDate = "";
    if (input.dueDate) {
      const parsed = parseDate(input.dueDate);
      if (parsed.iso && isDate(parsed.iso)) dueDate = parsed.iso;
      else errors.push(`Due Date "${input.dueDate}" is not a date: use DD-MM-YYYY`);
      if (dueDate && dueDate < today) warnings.push("The due date has already passed");
    }
    const { schedule, errors: scheduleErrors } = readSchedule(input);
    errors.push(...scheduleErrors);
    if (schedule?.createNow && !input.dueDate) errors.push("Due Date is needed for the task made now, or set Create Now to No");
    if (schedule && !schedule.createNow && dueDate) {
      warnings.push("Due Date isn't used: no task is made now");
      dueDate = "";
    }

    // ---- the same task twice ----
    let duplicate = false;
    if (client && title) {
      const key = taskKey(client.code, title);
      const earlier = inFile.get(key);
      if (earlier) warnings.push(`Same client and title as row ${earlier}`);
      // A schedule with no task yet clashes only with another schedule.
      const scheduled = Boolean(schedule) && repeating.has(key);
      const openNow = (!schedule || schedule.createNow) && open.has(key);
      if (!earlier && scheduled) warnings.push("This client already has a repeating task with this title");
      else if (!earlier && openNow) warnings.push("This client already has an open task with this title");
      duplicate = Boolean(earlier) || scheduled || openNow;
      if (!errors.length) inFile.set(key, input.row);
    }

    const groupId = preset?.groupId ?? ("id" in group ? group.id : null) ?? "";
    const checked: CheckedRow = {
      input,
      errors,
      warnings,
      duplicate,
      client: client ? `${client.name} (${client.code})` : [input.clientName, input.clientCode].filter(Boolean).join(" · "),
      assignee: assignee?.name ?? input.assignTo,
      where: [groupChain(lists.groups, groupId).map((g) => g.name).join(" › "), preset?.name].filter(Boolean).join(" · "),
      schedule: schedule ? scheduleWords(schedule, today) : "",
    };
    if (!errors.length && client && assignee) {
      checked.task = {
        title,
        clientCode: client.code,
        clientName: client.name,
        groupId,
        presetId: preset?.id ?? "",
        presetName: preset?.name ?? "",
        items: preset?.items ?? [],
        // Someone named who has since left is covered by any Manager.
        checkers: preset ? preset.items.map((_, i) => effectiveChecker(preset.checkers[i] ?? null, lists.people)) : [],
        assigneeId: assignee.id,
        dueDate,
        notes: input.notes,
        ...(schedule ? { repeat: schedule } : {}),
      };
    }
    return checked;
  });
}
