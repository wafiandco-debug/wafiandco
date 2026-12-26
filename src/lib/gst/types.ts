// Shared types for the GST tools. Everything here runs in the staff member's
// browser; nothing in this folder talks to the server.

export type CellValue = string | number | boolean | Date | null;

/** One worksheet as a grid. rows[0] is sheet row 1, rows[0][0] is cell A1. */
export interface RawSheet {
  name: string;
  hidden: boolean;
  rows: CellValue[][];
  /** True when the sheet was longer than the reader's row limit. */
  truncated: boolean;
}

export interface RawWorkbook {
  fileName: string;
  sheets: RawSheet[];
}

export type FileKind = "gstr1" | "gstr2b" | "sales" | "purchase";

export type FieldKey =
  | "gstin"
  | "partyName"
  | "invoiceNo"
  | "invoiceDate"
  | "invoiceValue"
  | "taxable"
  | "igst"
  | "cgst"
  | "sgst"
  | "cess"
  | "rate"
  | "pos"
  | "reverseCharge"
  | "docType"
  | "itc"
  | "period";

export interface FieldDef {
  key: FieldKey;
  label: string;
  /** How the cell values are read. */
  type: "text" | "date" | "amount" | "rate";
  /** True when several columns can be added together (for example sales ledgers). */
  multi: boolean;
  /** Header wording that identifies the column, most specific first. */
  phrases: string[];
  /** Looser wording, used only when none of the main phrases is found (for example Tally ledger names). */
  weakPhrases?: string[];
  /** A header that is exactly this text (after tidying) belongs to this field. */
  exact?: string[];
  /** Header wording that must NOT be taken for this field. */
  exclude?: string[];
  /** Plain-language hint shown next to the field in the mapping step. */
  help: string;
}

export interface DetectedTable {
  sheetName: string;
  /** Source row numbers (1-based) that make up the header. */
  headerRows: number[];
  /** Source row number (1-based) where the data starts. */
  firstDataRow: number;
  /** One combined header text per column (index 0 = column A). */
  headers: string[];
  /** How well the header matched known GST column names. Higher is better. */
  score: number;
}

/** field -> list of column indexes (0-based). More than one means "add them up". */
export type ColumnMapping = Partial<Record<FieldKey, number[]>>;

/** All amounts are whole paise, so sums never drift by floating point. */
export interface CleanRow {
  /** Row number in the source sheet (1-based), for tracing every figure. */
  srcRow: number;
  gstin: string;
  partyName: string;
  invoiceNo: string;
  /** Normalised invoice number used for matching. */
  invoiceKey: string;
  /** ISO date YYYY-MM-DD, or null when missing or unreadable. */
  date: string | null;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  /** null when the file has no invoice value column. */
  invoiceValue: number | null;
  /** Tax rate in percent, from the file or worked out from the tax. */
  rate: number | null;
  pos: string;
  reverseCharge: boolean | null;
  docType: string;
  itc: string;
  period: string;
  /** File and sheet the row came from, when more than one is loaded. */
  source?: string;
}

export type Severity = "must" | "review" | "info";

export interface IssueRow {
  row: number;
  detail?: string;
}

export interface IssueGroup {
  severity: Severity;
  code: string;
  title: string;
  /** Why this matters, in plain words. */
  explain: string;
  /** What the staff member should do. */
  action: string;
  rows: IssueRow[];
}

export type ChangeKind =
  | "gstin-cleaned"
  | "invoice-no-cleaned"
  | "date-converted"
  | "amount-converted"
  | "text-cleaned";

export interface Change {
  row: number;
  kind: ChangeKind;
  field: string;
  from: string;
  to: string;
}

export type ExcludeReason = "total" | "repeated-header" | "note" | "no-data";

export interface ExcludedRow {
  row: number;
  reason: ExcludeReason;
  /** First few cell values, so the staff member can recognise the row. */
  preview: string;
}

export interface Totals {
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  invoiceValue: number;
}

export interface ControlTotals {
  /** Rows below the header that held any content. */
  rowsRead: number;
  rowsUsed: number;
  blankRows: number;
  excluded: Record<ExcludeReason, number>;
  used: Totals;
  /** The file's own "Total" row, when it had one. */
  sourceTotal: { row: number; totals: Partial<Totals> } | null;
  /** null when the file has no total row to compare with. */
  totalsAgree: boolean | null;
}

export interface PreparedTable {
  kind: FileKind;
  rows: CleanRow[];
  issues: IssueGroup[];
  changes: Change[];
  changeCounts: Record<ChangeKind, number>;
  excluded: ExcludedRow[];
  controls: ControlTotals;
  /** Required columns that are not mapped yet. Empty when the mapping is complete. */
  missingColumns: string[];
  counts: { must: number; review: number; info: number };
  /** True when nothing blocks reconciliation. */
  ready: boolean;
}
