import { FIELDS, normHeader, scoreHeader } from "./fields";
import type { CellValue, DetectedTable, FileKind, RawSheet, RawWorkbook } from "./types";

const SCAN_ROWS = 60;
const MAX_HEADER_ROWS = 3;

export function cellText(v: CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function isFilled(v: CellValue): boolean {
  return cellText(v) !== "";
}

function isNumberLike(v: CellValue): boolean {
  return typeof v === "number" || v instanceof Date;
}

/** Number of distinct GST fields the cells of this row look like column names for. */
function headerHits(row: CellValue[]): number {
  const found = new Set<string>();
  for (const cell of row) {
    if (typeof cell !== "string" || !cell.trim()) continue;
    const norm = normHeader(cell);
    let best: { key: string; score: number } | null = null;
    for (const f of FIELDS) {
      const s = scoreHeader(f, norm);
      if (s > 0 && (!best || s > best.score)) best = { key: f.key, score: s };
    }
    if (best) found.add(best.key);
  }
  return found.size;
}

function distinctTexts(row: CellValue[]): number {
  return new Set(row.filter(isFilled).map((c) => cellText(c).toLowerCase())).size;
}

function numericCount(row: CellValue[]): number {
  return row.filter(isNumberLike).length;
}

/**
 * Finds the header of the real table, skipping company names, titles, filters and
 * blank rows above it. Headers that run over two or three rows (a group heading
 * such as "Tax Amount" above "Integrated Tax") are joined into one name per column.
 */
export function detectTable(sheet: RawSheet): DetectedTable | null {
  const rows = sheet.rows;
  const limit = Math.min(rows.length, SCAN_ROWS);

  let best = -1;
  let bestScore = 0;
  for (let r = 0; r < limit; r++) {
    const hits = headerHits(rows[r]);
    if (hits < 3) continue;
    const score = hits * 10 + Math.min(distinctTexts(rows[r]), 30);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  if (best < 0) return null;

  let start = best;
  let end = best;
  // Rows directly below that are also column names (two-level headers).
  while (end + 1 < rows.length && end - start + 1 < MAX_HEADER_ROWS) {
    const next = rows[end + 1];
    if (headerHits(next) >= 2 && numericCount(next) <= 1) end++;
    else break;
  }
  // Group headings directly above ("Invoice details", "Tax Amount").
  while (start - 1 >= 0 && end - start + 1 < MAX_HEADER_ROWS) {
    const prev = rows[start - 1];
    if (distinctTexts(prev) >= 3 && numericCount(prev) === 0) start--;
    else break;
  }

  let width = 0;
  for (let r = start; r <= Math.min(rows.length - 1, end + 20); r++) width = Math.max(width, rows[r].length);

  const headers: string[] = [];
  for (let c = 0; c < width; c++) {
    const parts: string[] = [];
    for (let r = start; r <= end; r++) {
      const t = cellText(rows[r][c] ?? null);
      if (t && parts[parts.length - 1]?.toLowerCase() !== t.toLowerCase()) parts.push(t);
    }
    headers.push(parts.join(" "));
  }

  let firstData = end + 1;
  // A row of column numbers (1, 2, 3 ...) under the header is not data.
  const under = rows[firstData];
  if (under) {
    const nums = under.filter((c) => typeof c === "number") as number[];
    if (nums.length >= 3 && nums.every((n, i) => n === nums[0] + i) && under.filter(isFilled).length === nums.length) {
      firstData++;
    }
  }

  const headerRows: number[] = [];
  for (let r = start; r <= end; r++) headerRows.push(r + 1);
  return { sheetName: sheet.name, headerRows, firstDataRow: firstData + 1, headers, score: bestScore };
}

export interface SheetCandidate {
  sheet: RawSheet;
  table: DetectedTable;
  score: number;
}

/** Sheets that contain a recognisable table, best first. GSTR files put invoices on the "B2B" sheet. */
export function rankSheets(workbook: RawWorkbook, kind: FileKind): SheetCandidate[] {
  const out: SheetCandidate[] = [];
  for (const sheet of workbook.sheets) {
    const table = detectTable(sheet);
    if (!table) continue;
    let score = table.score + Math.min(sheet.rows.length, 200) / 20;
    if ((kind === "gstr1" || kind === "gstr2b") && /^b2b$/i.test(sheet.name.trim())) score += 50;
    if (sheet.hidden) score -= 15;
    out.push({ sheet, table, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Spreadsheet column letter for a 0-based index: 0 -> A, 26 -> AA. */
export function columnLetter(index: number): string {
  let s = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
