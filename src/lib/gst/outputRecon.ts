import { guessMapping } from "./mapping";
import { prepareTable } from "./prepare";
import { detectTable } from "./table";
import { buildDocs, finalize, reconcile, signCreditNotes, REASON_TEXT, type Decision, type Doc, type FinalResult, type Pair, type PairReason, type ReconResult } from "./reconcile";
import { snapRate, rateLabel } from "./rateSummary";
import { stateCodeFromText } from "./states";
import type { CleanRow, ColumnMapping, DetectedTable, PreparedTable, RawSheet, RawWorkbook } from "./types";

// Output reconciliation: GSTR-1 against the sales register.
// Sales to registered customers are matched invoice by invoice. Sales without a
// customer GSTIN are compared in total, because GSTR-1 reports most of them only
// as totals (B2C small), with no invoice numbers.
// All amounts are whole paise. "a" (or "return") is GSTR-1, "b" is the books.

export type Gstr1Section = "b2b" | "notes" | "b2cl" | "b2cs" | "notes-unreg" | "exports" | "skip";

export const SECTION_LABELS: Record<Gstr1Section, string> = {
  b2b: "Invoices to registered customers (B2B)",
  notes: "Credit / debit notes to registered customers (CDNR)",
  b2cl: "Large invoices to unregistered customers (B2C large)",
  b2cs: "Summary of other unregistered sales (B2C small)",
  "notes-unreg": "Credit / debit notes to unregistered customers (CDNUR)",
  exports: "Exports",
  skip: "Do not include",
};

export const OUTPUT_REASON_TEXT: Record<PairReason, string> = {
  ...REASON_TEXT,
  "amount-agrees-number-differs": "Same customer and amounts, but a different invoice number",
  "gstin-differs": "Same invoice number and amounts, but the books have a different or missing customer GSTIN",
};

/** A first guess at what a GSTR-1 sheet holds, from its name. Null when the name says nothing. */
export function guessSection(sheetName: string): { section: Gstr1Section; amendment: boolean } | null {
  const n = sheetName.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/^(b2ba|b2cla|b2csa|cdnra|cdnura|expa|ata|atadja)/.test(n)) return { section: "skip", amendment: true };
  if (n.startsWith("b2cl")) return { section: "b2cl", amendment: false };
  if (n.startsWith("b2cs")) return { section: "b2cs", amendment: false };
  if (n.startsWith("b2b")) return { section: "b2b", amendment: false };
  if (n.startsWith("cdnur")) return { section: "notes-unreg", amendment: false };
  if (n.startsWith("cdnr")) return { section: "notes", amendment: false };
  if (n.startsWith("exp")) return { section: "exports", amendment: false };
  if (/^(hsn|doc|exemp|nil|at$|atadj|help|readme|master|instruction|summary|eco|supeco)/.test(n)) return { section: "skip", amendment: false };
  return null;
}

export interface Gstr1Sheet {
  sheet: RawSheet;
  table: DetectedTable;
  section: Gstr1Section;
  amendment: boolean;
}

/** The sheets of a GSTR-1 file that hold a table, with a first guess at what each is. */
export function readGstr1Sheets(workbook: RawWorkbook): Gstr1Sheet[] {
  const found: (Gstr1Sheet & { named: boolean })[] = [];
  for (const sheet of workbook.sheets) {
    const table = detectTable(sheet);
    if (!table) continue;
    const guess = guessSection(sheet.name);
    found.push({ sheet, table, section: guess?.section ?? "skip", amendment: guess?.amendment ?? false, named: guess !== null });
  }
  // A file from another utility may use its own sheet names: take the strongest table as the invoices.
  if (!found.some((f) => f.section !== "skip")) {
    const best = found.filter((f) => !f.named && !f.sheet.hidden).sort((a, b) => b.table.score - a.table.score)[0];
    if (best) best.section = "b2b";
  }
  return found.map((f) => ({ sheet: f.sheet, table: f.table, section: f.section, amendment: f.amendment }));
}

/** Cleans one GSTR-1 sheet. The B2C small sheet is a summary, with no invoice numbers or dates. */
export function prepareGstr1Sheet(s: Gstr1Sheet, section: Gstr1Section, mapping?: ColumnMapping, financialYear?: number) {
  const used = mapping ?? guessMapping(s.table.headers);
  const prepared = prepareTable(s.sheet, s.table, used, { kind: "gstr1", financialYear, summaryRows: section === "b2cs" });
  return { mapping: used, prepared, hasTaxColumns: !!(used.igst?.length || used.cgst?.length || used.sgst?.length) };
}

/** The value for a file's month when its rows cover several months. */
export const BY_DATE = "by-date";

/** The return month a file most likely belongs to: the month most of its invoices are dated in. */
export function guessReturnMonth(tables: PreparedTable[]): string {
  const counts = new Map<string, number>();
  let dated = 0;
  for (const t of tables)
    for (const r of t.rows)
      if (r.date) {
        const k = r.date.slice(0, 7);
        counts.set(k, (counts.get(k) ?? 0) + 1);
        dated++;
      }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
  if (!top) return "";
  // One month's return can carry a few late invoices, but not mostly other months.
  return top[1] / dated >= 0.6 ? top[0] : BY_DATE;
}

export interface Gstr1Part {
  fileName: string;
  sheetName: string;
  section: Exclude<Gstr1Section, "skip">;
  /** YYYY-MM, BY_DATE, or "" when not yet chosen. */
  month: string;
  /** True when the sheet has its own tax amount columns (the portal layout has none). */
  hasTaxColumns: boolean;
  prepared: PreparedTable;
  columnsUsed: string[];
}

export interface ReturnRow extends CleanRow {
  section: Gstr1Part["section"];
  /** True when it could not be told whether the tax is IGST or CGST/SGST. */
  headUnknown: boolean;
}

export interface ReturnRows {
  rows: ReturnRow[];
  /** Problems that stop the reconciliation, in plain words. */
  blockers: string[];
  derived: number;
  reverseCharge: number;
  withoutPayment: number;
  headUnknown: string[];
}

const rowRef = (part: Gstr1Part, r: CleanRow) => `${part.fileName} · ${part.sheetName} row ${r.srcRow}`;

const flipped = <T extends CleanRow>(r: T): T => ({ ...r, taxable: -r.taxable, igst: -r.igst, cgst: -r.cgst, sgst: -r.sgst, cess: -r.cess });

/** Turns the GSTR-1 sheets into rows with tax amounts, a month and the right sign. */
export function buildReturnRows(parts: Gstr1Part[], ownState: string): ReturnRows {
  const out: ReturnRows = { rows: [], blockers: [], derived: 0, reverseCharge: 0, withoutPayment: 0, headUnknown: [] };
  const noRate: string[] = [];
  const noMonth: string[] = [];
  const noNoteType: string[] = [];

  for (const part of parts) {
    const isNotes = part.section === "notes" || part.section === "notes-unreg";
    for (const r of part.prepared.rows) {
      let row: ReturnRow = { ...r, section: part.section, headUnknown: false, source: `${part.fileName} · ${part.sheetName}` };

      const month = part.month === BY_DATE ? r.date?.slice(0, 7) : part.month;
      if (!month) noMonth.push(rowRef(part, r));
      row.period = month ?? "";

      const type = r.docType.trim();
      const noTaxByType = /without payment|wopay/i.test(type);

      if (!part.hasTaxColumns && row.taxable !== 0) {
        if (r.reverseCharge) out.reverseCharge++;
        else if (noTaxByType) out.withoutPayment++;
        else if (r.rate === null) noRate.push(rowRef(part, r));
        else if (r.rate !== 0) {
          const tax = Math.round((row.taxable * r.rate) / 100);
          const interState = part.section === "exports" || /sez|wpay|with payment/i.test(type);
          const state = stateCodeFromText(r.pos) ?? (r.gstin ? r.gstin.slice(0, 2) : null);
          if (interState) row.igst = tax;
          else if (state === null) {
            row.igst = tax;
            row.headUnknown = true;
            out.headUnknown.push(rowRef(part, r));
          } else if (state === ownState) {
            row.cgst = Math.round(tax / 2);
            row.sgst = tax - row.cgst;
          } else row.igst = tax;
          out.derived++;
        }
      }

      if (isNotes) {
        if (/^\s*c|credit/i.test(type)) {
          row.docType = "Credit Note";
          if (row.taxable > 0) row = flipped(row);
        } else if (/^\s*d|debit/i.test(type)) row.docType = "Debit Note";
        else noNoteType.push(rowRef(part, r));
      }
      out.rows.push(row);
    }
  }

  const list = (items: string[]) => items.slice(0, 4).join("; ") + (items.length > 4 ? ` and ${items.length - 4} more` : "");
  if (noMonth.length) out.blockers.push(`Choose the return month: ${noMonth.length} GSTR-1 row(s) have no month (${list(noMonth)}).`);
  if (noRate.length) out.blockers.push(`${noRate.length} GSTR-1 row(s) have no tax rate, so the tax cannot be worked out (${list(noRate)}). Check the rate column.`);
  if (noNoteType.length) out.blockers.push(`${noNoteType.length} note(s) do not say whether they are credit or debit notes (${list(noNoteType)}). Check the note type column.`);
  return out;
}

/** A sales return entered with positive figures is turned negative, so it reduces sales. */
export function buildBookRows(rows: CleanRow[]): CleanRow[] {
  return signCreditNotes(rows);
}

export interface OutputBase {
  returnRows: ReturnRow[];
  bookRows: CleanRow[];
  recon: ReconResult;
}

export function reconcileOutput(returnRows: ReturnRow[], bookRows: CleanRow[], tolerance = 100): OutputBase {
  const registered = returnRows.filter((r) => r.gstin);
  const registeredKeys = new Set(registered.map((r) => r.invoiceKey).filter((k) => k.length >= 3));
  const unregisteredKeys = new Set(returnRows.filter((r) => !r.gstin).map((r) => r.invoiceKey).filter(Boolean));
  // A books entry with no GSTIN may be a registered sale with the GSTIN left out.
  // It is offered to the matcher; if nothing pairs with it, it returns to the totals.
  const books = bookRows.filter((r) => r.gstin || (registeredKeys.has(r.invoiceKey) && !unregisteredKeys.has(r.invoiceKey)));
  return { returnRows, bookRows, recon: reconcile(buildDocs(registered, "gstr1"), buildDocs(books, "books"), tolerance) };
}

export interface Amounts {
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  /** IGST + CGST + SGST + cess. */
  tax: number;
}

const zero = (): Amounts => ({ taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, tax: 0 });
function addTo(t: Amounts, r: { taxable: number; igst: number; cgst: number; sgst: number; cess: number }) {
  t.taxable += r.taxable;
  t.igst += r.igst;
  t.cgst += r.cgst;
  t.sgst += r.sgst;
  t.cess += r.cess;
  t.tax += r.igst + r.cgst + r.sgst + r.cess;
}
const total = (rows: { taxable: number; igst: number; cgst: number; sgst: number; cess: number }[]) => {
  const t = zero();
  for (const r of rows) addTo(t, r);
  return t;
};

export interface OutputMonth {
  key: string;
  label: string;
  ret: Amounts;
  books: Amounts;
  /** Invoices dated in another month in the books than the GSTR-1 month, counted in the GSTR-1 month. */
  timing: number;
}

export interface RateCompare {
  key: string;
  label: string;
  ret: Amounts;
  books: Amounts;
}

export interface CauseLine {
  key: "onlyReturn" | "onlyBooks" | "differences" | "pending" | "manual" | "withinTolerance" | "unregistered";
  label: string;
  sheet: string;
  count: number;
  taxable: number;
  tax: number;
}

export interface OutputResult {
  /** The registered-customer groups. "only2b" holds the entries only in GSTR-1. */
  final: FinalResult;
  totals: { ret: Amounts; books: Amounts };
  unregistered: { ret: Amounts; books: Amounts; retRows: number; bookRows: number; byMonth: OutputMonth[]; byRate: RateCompare[] };
  causes: CauseLine[];
  unexplained: { taxable: number; tax: number };
  months: OutputMonth[];
  /** Ids of pairs where one side shows IGST and the other CGST/SGST. */
  headMismatch: string[];
  timing: number;
  tieOut: { ok: boolean; differences: string[] };
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function monthLabel(key: string): string {
  const m = key.match(/^(\d{4})-(\d{2})$/);
  return m ? `${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}` : "No date";
}

function byMonth(returnRows: CleanRow[], bookRows: CleanRow[]): OutputMonth[] {
  const map = new Map<string, OutputMonth>();
  const line = (key: string) => {
    let l = map.get(key);
    if (!l) map.set(key, (l = { key, label: monthLabel(key), ret: zero(), books: zero(), timing: 0 }));
    return l;
  };
  for (const r of returnRows) addTo(line(r.period || "undated").ret, r);
  for (const r of bookRows) addTo(line(r.date?.slice(0, 7) ?? "undated").books, r);
  return [...map.values()].sort((a, b) => (a.key === "undated" ? 1 : b.key === "undated" ? -1 : a.key.localeCompare(b.key)));
}

function rateOf(r: CleanRow): number | null {
  if (r.rate !== null) return snapRate(Math.abs(r.rate));
  if (r.taxable === 0) return null;
  return snapRate(Math.abs(((r.igst + r.cgst + r.sgst) / r.taxable) * 100));
}

function byRate(returnRows: CleanRow[], bookRows: CleanRow[]): RateCompare[] {
  const map = new Map<string, RateCompare & { rate: number }>();
  const line = (rate: number | null) => {
    // A blended rate (one books row holding several rates) is not a GST rate.
    const known = rate !== null && Number.isInteger(rate * 4);
    const key = known ? String(rate) : "other";
    let l = map.get(key);
    if (!l) map.set(key, (l = { key, rate: known ? rate! : Infinity, label: known ? rateLabel(rate) : "Mixed or unknown rate", ret: zero(), books: zero() }));
    return l;
  };
  for (const r of returnRows) addTo(line(rateOf(r)).ret, r);
  for (const r of bookRows) addTo(line(rateOf(r)).books, r);
  return [...map.values()].sort((a, b) => a.rate - b.rate);
}

function headDiffers(p: Pair): boolean {
  const ai = p.a.igst !== 0;
  const al = p.a.cgst !== 0 || p.a.sgst !== 0;
  const bi = p.b.igst !== 0;
  const bl = p.b.cgst !== 0 || p.b.sgst !== 0;
  return (ai && !al && bl && !bi) || (al && !ai && bi && !bl);
}

export function finalizeOutput(
  base: OutputBase,
  decisions: Record<string, Decision | undefined>,
  reviewer: { name: string; on: string },
): OutputResult {
  const { returnRows, bookRows, recon } = base;
  const raw = finalize(recon, decisions, reviewer);

  // Books entries with no GSTIN that nothing paired with go back to the totals.
  const onlyBooks = raw.onlyBooks.filter((d) => d.gstin);
  const final: FinalResult = { ...raw, onlyBooks, counts: { ...raw.counts, onlyBooks: onlyBooks.length } };

  const pairs: Pair[] = [...final.matched, ...final.differences, ...final.manual, ...final.pending];
  const booksUsed = new Set<Doc>([...pairs.map((p) => p.b), ...onlyBooks]);
  const usedRefs = new Set<string>();
  for (const d of booksUsed) for (const n of d.srcRows) usedRefs.add(`${n}`);
  const retUnreg = returnRows.filter((r) => !r.gstin);
  const bookUnreg = bookRows.filter((r) => !r.gstin && !usedRefs.has(`${r.srcRow}`));

  const totals = { ret: total(returnRows), books: total(bookRows) };
  const unregistered = {
    ret: total(retUnreg),
    books: total(bookUnreg),
    retRows: retUnreg.length,
    bookRows: bookUnreg.length,
    byMonth: byMonth(retUnreg, bookUnreg),
    byRate: byRate(retUnreg, bookUnreg),
  };

  const cause = (key: CauseLine["key"], label: string, sheet: string, count: number, taxable: number, tax: number): CauseLine => ({ key, label, sheet, count, taxable, tax });
  const docs = (list: Doc[], sign: 1 | -1) => ({ taxable: sign * list.reduce((s, d) => s + d.taxable, 0), tax: sign * list.reduce((s, d) => s + d.tax, 0) });
  const diffs = (list: Pair[]) => ({ taxable: list.reduce((s, p) => s + p.taxableDiff, 0), tax: list.reduce((s, p) => s + p.taxDiff, 0) });
  const only1 = docs(final.only2b, 1);
  const onlyB = docs(onlyBooks, -1);
  const differ = diffs(final.differences);
  const pend = diffs(final.pending);
  const manual = diffs(final.manual);
  const within = diffs(final.matched);
  const causes: CauseLine[] = [
    cause("onlyReturn", "In GSTR-1, not in books", "Only in GSTR-1", final.only2b.length, only1.taxable, only1.tax),
    cause("onlyBooks", "In books, not in GSTR-1", "Only in books", onlyBooks.length, onlyB.taxable, onlyB.tax),
    cause("differences", "Same invoice, amounts differ", "Matched with differences", final.differences.length, differ.taxable, differ.tax),
    cause("pending", "Proposed pairs not yet decided", "Pending review", final.pending.length, pend.taxable, pend.tax),
    cause("manual", "Pairs confirmed by a person", "Manually confirmed", final.manual.length, manual.taxable, manual.tax),
    cause("withinTolerance", "Small differences within the tolerance", "Matched", final.matched.length, within.taxable, within.tax),
    cause("unregistered", "Sales without a customer GSTIN (compared in total)", "Sales without GSTIN", retUnreg.length + bookUnreg.length, unregistered.ret.taxable - unregistered.books.taxable, unregistered.ret.tax - unregistered.books.tax),
  ];
  const unexplained = {
    taxable: totals.ret.taxable - totals.books.taxable - causes.reduce((s, c) => s + c.taxable, 0),
    tax: totals.ret.tax - totals.books.tax - causes.reduce((s, c) => s + c.tax, 0),
  };

  const months = byMonth(returnRows, bookRows);
  let timing = 0;
  for (const p of pairs) {
    const booked = p.b.date?.slice(0, 7);
    if (p.a.period && booked && p.a.period !== booked) {
      timing++;
      const m = months.find((x) => x.key === p.a.period);
      if (m) m.timing++;
    }
  }

  // ---- tie-out: independent additions must agree ----
  const bad = [...raw.tieOut.differences.filter((d) => !d.startsWith("Month-wise"))];
  const check = (name: string, got: number, want: number) => {
    if (got !== want) bad.push(`${name}: ${got} against ${want}`);
  };
  check("Unexplained taxable difference", unexplained.taxable, 0);
  check("Unexplained tax difference", unexplained.tax, 0);
  for (const side of ["ret", "books"] as const) {
    const name = side === "ret" ? "GSTR-1" : "books";
    for (const f of ["taxable", "tax"] as const) check(`Month-wise ${f} per ${name}`, months.reduce((s, m) => s + m[side][f], 0), totals[side][f]);
  }
  const rowCount = (list: Doc[]) => list.reduce((s, d) => s + d.srcRows.length, 0);
  check("GSTR-1 rows accounted for", rowCount([...pairs.map((p) => p.a), ...final.only2b]) + retUnreg.length, returnRows.length);
  check("Books rows accounted for", rowCount([...booksUsed]) + bookUnreg.length, bookRows.length);

  return {
    final,
    totals,
    unregistered,
    causes,
    unexplained,
    months,
    headMismatch: pairs.filter(headDiffers).map((p) => p.id),
    timing,
    tieOut: { ok: bad.length === 0, differences: bad },
  };
}
