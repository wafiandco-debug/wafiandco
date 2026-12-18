import { strFromU8, unzipSync } from "fflate";
import type { CellValue, RawSheet, RawWorkbook } from "./types";

// Reads .xlsx and .csv files entirely in memory. Nothing is sent anywhere.
// An .xlsx file is a zip of XML parts; this reads the few parts we need:
// the sheet list, shared strings, number formats (to tell dates from numbers),
// the sheets themselves and their merged cells.

const MAX_ROWS = 300_000;
const MAX_COLS = 200;

export class UnsupportedFileError extends Error {}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e] ?? "";
  });
}

function attr(attrs: string, name: string): string | undefined {
  const m = attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`));
  return m ? decodeXml(m[1]) : undefined;
}

function textOfRuns(xml: string): string {
  // Joins <t> pieces of a (possibly rich-text) string, ignoring phonetic hints.
  const cleaned = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  const re = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned))) out += decodeXml(m[1] ?? "");
  return out;
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

function cellRef(ref: string): { row: number; col: number } | null {
  const m = ref.match(/^([A-Z]+)(\d+)$/);
  return m ? { col: colIndex(m[1]), row: Number(m[2]) - 1 } : null;
}

const BUILTIN_DATE_FORMATS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58,
]);

function isDateFormatCode(code: string): boolean {
  const stripped = code.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "");
  return /[dmyhs]/i.test(stripped) && !/^[#0?,.\s%]*$/.test(stripped);
}

function excelDate(serial: number, date1904: boolean): Date {
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return new Date(epoch + Math.round(serial * 86400000));
}

function parseStyles(xml: string): Set<number> {
  // Returns the cell-format indexes (the s="" attribute of a cell) that are dates.
  const custom = new Map<number, string>();
  for (const m of xml.matchAll(/<numFmt\b([^>]*?)\/?>/g)) {
    const id = attr(m[1], "numFmtId");
    const code = attr(m[1], "formatCode");
    if (id !== undefined && code !== undefined) custom.set(Number(id), code);
  }
  const dateStyles = new Set<number>();
  const cellXfs = xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
  if (!cellXfs) return dateStyles;
  let i = 0;
  for (const m of cellXfs[1].matchAll(/<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g)) {
    const id = Number(attr(m[1], "numFmtId") ?? 0);
    const isDate = BUILTIN_DATE_FORMATS.has(id) || (custom.has(id) && isDateFormatCode(custom.get(id)!));
    if (isDate) dateStyles.add(i);
    i++;
  }
  return dateStyles;
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) out.push(textOfRuns(m[1] ?? ""));
  return out;
}

function parseSheet(
  xml: string,
  shared: string[],
  dateStyles: Set<number>,
  date1904: boolean,
): { rows: CellValue[][]; truncated: boolean } {
  const rows: CellValue[][] = [];
  let truncated = false;
  let nextRow = 0;

  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rAttr = attr(rm[1], "r");
    const rowIdx = rAttr ? Number(rAttr) - 1 : nextRow;
    nextRow = rowIdx + 1;
    if (rowIdx >= MAX_ROWS) {
      truncated = true;
      break;
    }
    if (!rm[2]) continue;
    let nextCol = 0;
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(cm[1], "r");
      const pos = ref ? cellRef(ref) : null;
      const col = pos ? pos.col : nextCol;
      nextCol = col + 1;
      if (col >= MAX_COLS || !cm[2]) continue;

      const type = attr(cm[1], "t");
      const style = Number(attr(cm[1], "s") ?? 0);
      const body = cm[2];
      const v = body.match(/<v\b[^>]*?>([\s\S]*?)<\/v>/);
      let value: CellValue = null;

      if (type === "inlineStr") {
        const is = body.match(/<is\b[^>]*>([\s\S]*?)<\/is>/);
        value = is ? textOfRuns(is[1]) : null;
      } else if (v) {
        const raw = decodeXml(v[1]);
        if (type === "s") value = shared[Number(raw)] ?? null;
        else if (type === "str") value = raw;
        else if (type === "b") value = raw === "1";
        else if (type === "e") value = raw;
        else if (type === "d") {
          const t = Date.parse(raw);
          value = Number.isNaN(t) ? raw : new Date(t);
        } else {
          const n = Number(raw);
          value = Number.isFinite(n) ? (dateStyles.has(style) ? excelDate(n, date1904) : n) : raw;
        }
      }
      if (value === null || value === "") continue;
      while (rows.length <= rowIdx) rows.push([]);
      const target = rows[rowIdx];
      while (target.length <= col) target.push(null);
      target[col] = value;
    }
  }

  // Merged cells: every cell in the merged range takes the top-left value,
  // so a heading spread over four columns, or a party name over several rows, is read correctly.
  for (const mm of xml.matchAll(/<mergeCell\b([^>]*?)\/?>/g)) {
    const ref = attr(mm[1], "ref");
    if (!ref || !ref.includes(":")) continue;
    const [a, b] = ref.split(":");
    const from = cellRef(a);
    const to = cellRef(b);
    if (!from || !to) continue;
    const master = rows[from.row]?.[from.col] ?? null;
    if (master === null) continue;
    const lastRow = Math.min(to.row, MAX_ROWS - 1, rows.length + 5000);
    for (let r = from.row; r <= lastRow; r++) {
      while (rows.length <= r) rows.push([]);
      for (let c = from.col; c <= Math.min(to.col, MAX_COLS - 1); c++) {
        if (r === from.row && c === from.col) continue;
        const target = rows[r];
        while (target.length <= c) target.push(null);
        if (target[c] === null) target[c] = master;
      }
    }
  }

  // Square off the grid so every row can be indexed by column safely.
  const width = rows.reduce((w, r) => Math.max(w, r.length), 0);
  for (const r of rows) while (r.length < width) r.push(null);
  return { rows, truncated };
}

export function readXlsx(bytes: Uint8Array, fileName: string): RawWorkbook {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new UnsupportedFileError("This file could not be opened. Open it in Excel and save it again as .xlsx.");
  }
  const text = (path: string): string | null => (files[path] ? strFromU8(files[path]) : null);

  const workbookXml = text("xl/workbook.xml");
  if (!workbookXml) {
    throw new UnsupportedFileError("This does not look like an Excel (.xlsx) file.");
  }
  const date1904 = /<workbookPr\b[^>]*date1904="(1|true)"/.test(workbookXml);
  const rels = new Map<string, string>();
  for (const m of (text("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = attr(m[1], "Id");
    const target = attr(m[1], "Target");
    if (id && target) rels.set(id, target.replace(/^\/?(xl\/)?/, "xl/"));
  }

  const shared = parseSharedStrings(text("xl/sharedStrings.xml") ?? "");
  const dateStyles = parseStyles(text("xl/styles.xml") ?? "");

  const sheets: RawSheet[] = [];
  for (const m of workbookXml.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const name = attr(m[1], "name");
    const rid = attr(m[1], "r:id");
    const state = attr(m[1], "state");
    if (!name || !rid || state === "veryHidden") continue;
    const path = rels.get(rid);
    const xml = path ? text(path) : null;
    if (!xml) continue;
    const { rows, truncated } = parseSheet(xml, shared, dateStyles, date1904);
    sheets.push({ name, hidden: state === "hidden", rows, truncated });
  }
  if (sheets.length === 0) throw new UnsupportedFileError("No sheets were found in this file.");
  return { fileName, sheets };
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      if (rows.length >= MAX_ROWS) return rows;
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function readCsv(bytes: Uint8Array, fileName: string): RawWorkbook {
  let text = new TextDecoder("utf-8").decode(bytes);
  if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(bytes);
  text = text.replace(/^\uFEFF/, "");
  const grid = parseCsv(text);
  const width = grid.reduce((w, r) => Math.max(w, r.length), 0);
  const rows: CellValue[][] = grid.map((r) => {
    const out: CellValue[] = r.map((c) => (c.trim() === "" ? null : c));
    while (out.length < width) out.push(null);
    return out;
  });
  return { fileName, sheets: [{ name: "CSV", hidden: false, rows, truncated: rows.length >= MAX_ROWS }] };
}

/** Reads an uploaded file in the browser. */
export async function readWorkbookFile(file: File): Promise<RawWorkbook> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return readWorkbookBytes(bytes, file.name);
}

export function readWorkbookBytes(bytes: Uint8Array, fileName: string): RawWorkbook {
  const lower = fileName.toLowerCase();
  const startsWith = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);

  if (startsWith(0xd0, 0xcf, 0x11, 0xe0)) {
    throw new UnsupportedFileError(
      "This is an old Excel (.xls) file. Open it in Excel, choose Save As, and save it as .xlsx. Then load it again.",
    );
  }
  const head = strFromU8(bytes.slice(0, 300)).toLowerCase();
  if (head.includes("<html") || head.includes("<table") || head.includes("<?xml version") && !startsWith(0x50, 0x4b)) {
    throw new UnsupportedFileError(
      "This file is a web-page style export saved with an Excel name. Open it in Excel, save it as .xlsx, and load it again.",
    );
  }
  if (lower.endsWith(".csv")) return readCsv(bytes, fileName);
  if (startsWith(0x50, 0x4b)) return readXlsx(bytes, fileName);
  throw new UnsupportedFileError("Please load an Excel (.xlsx) or CSV file.");
}
