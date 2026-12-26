import { signCreditNotes } from "./reconcile";
import { stateCodeFromText } from "./states";
import type { CleanRow } from "./types";

// Rate-wise output summary: taxable value and tax by GST rate and by month.
// Amounts are whole paise. Every figure is built from the cleaned rows, and the
// result carries its own tie-out so a mistake in adding up cannot go unnoticed.

export const STANDARD_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 14, 18, 28, 40];

export interface Bucket {
  /** Rows (one per invoice line or rate line). */
  rows: number;
  /** Different invoices. */
  invoices: number;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  /** IGST + CGST + SGST + cess. */
  tax: number;
}

export interface RateLine extends Bucket {
  key: string;
  /** null for rows whose rate could not be told. */
  rate: number | null;
  label: string;
  standard: boolean;
}

export interface MonthLine extends Bucket {
  /** YYYY-MM, or "outside" for dates outside the financial year. */
  key: string;
  label: string;
}

/** One cleaned row as it was added up, so every figure can be traced to its source row. */
export interface SummaryLine {
  row: CleanRow;
  rate: number | null;
  igst: number;
  cgst: number;
  sgst: number;
  /** True when the tax was worked out from the rate. */
  derived: boolean;
}

export interface RateSummary {
  financialYear: number;
  /** True when the year was taken from the invoice dates rather than chosen. */
  yearFromData: boolean;
  rates: RateLine[];
  months: MonthLine[];
  /** matrix[rateKey][monthKey] */
  matrix: Record<string, Record<string, Bucket>>;
  total: Bucket;
  negative: { rows: number; taxable: number };
  /** Rows whose tax was worked out from the rate (GSTR-1 files carry no tax amounts). */
  derivedTaxRows: number;
  /** Source rows whose tax could not be split into IGST and CGST/SGST. */
  unsplitRows: number[];
  lines: SummaryLine[];
  tieOut: { ok: boolean; differences: string[] };
}

export interface SummaryOptions {
  /** Start year of the financial year. Worked out from the dates when omitted. */
  financialYear?: number;
  /** When given, tax is worked out from the rate for rows that carry no tax amounts. */
  deriveTax?: { ownStateCode: string } | null;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function emptyBucket(): Bucket {
  return { rows: 0, invoices: 0, taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, tax: 0 };
}

function add(b: Bucket, r: { taxable: number; igst: number; cgst: number; sgst: number; cess: number }) {
  b.rows++;
  b.taxable += r.taxable;
  b.igst += r.igst;
  b.cgst += r.cgst;
  b.sgst += r.sgst;
  b.cess += r.cess;
  b.tax += r.igst + r.cgst + r.sgst + r.cess;
}

function fyOf(iso: string): number {
  const [y, m] = iso.split("-").map(Number);
  return m >= 4 ? y : y - 1;
}

/** Whole-number rates stay whole; others keep up to two decimals. */
export function rateLabel(rate: number | null): string {
  if (rate === null) return "Rate not known";
  return `${Number.isInteger(rate) ? rate : rate.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}%`;
}

/** Nearest standard GST rate when the worked-out rate is within half a point of one. */
export function snapRate(rate: number): number {
  let best = rate;
  let bestDiff = 0.5;
  for (const s of STANDARD_RATES) {
    const d = Math.abs(s - Math.abs(rate));
    if (d <= bestDiff) {
      best = rate < 0 ? -s : s;
      bestDiff = d;
    }
  }
  return best === rate ? Math.round(rate * 100) / 100 : best;
}

export function buildRateSummary(input: CleanRow[], opts: SummaryOptions = {}): RateSummary {
  const rows = signCreditNotes(input);
  // --- which financial year ---
  let financialYear = opts.financialYear;
  let yearFromData = false;
  if (financialYear === undefined) {
    const counts = new Map<number, number>();
    for (const r of rows) if (r.date) counts.set(fyOf(r.date), (counts.get(fyOf(r.date)) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    financialYear = top ? top[0] : new Date().getFullYear();
    yearFromData = true;
  }
  const fy = financialYear;

  const months: MonthLine[] = [];
  for (let i = 0; i < 12; i++) {
    const m = ((3 + i) % 12) + 1;
    const y = m >= 4 ? fy : fy + 1;
    months.push({ key: `${y}-${String(m).padStart(2, "0")}`, label: `${MONTH_NAMES[m - 1]} ${y}`, ...emptyBucket() });
  }
  const outside: MonthLine = { key: "outside", label: "Outside this financial year", ...emptyBucket() };
  const monthByKey = new Map(months.map((m) => [m.key, m]));

  const rateMap = new Map<string, RateLine>();
  const matrix: Record<string, Record<string, Bucket>> = {};
  const total = emptyBucket();
  const seenInvoices = {
    total: new Set<string>(),
    rate: new Map<string, Set<string>>(),
    month: new Map<string, Set<string>>(),
    cell: new Map<string, Set<string>>(),
  };
  const negative = { rows: 0, taxable: 0 };
  const unsplitRows: number[] = [];
  let derivedTaxRows = 0;
  const lines: SummaryLine[] = [];

  let sumTaxable = 0;
  let sumTax = 0;

  for (const r of rows) {
    let { igst, cgst, sgst } = r;
    const hasTaxAmounts = igst !== 0 || cgst !== 0 || sgst !== 0;
    let derived = false;

    // Rate for the slab: the file's rate, or worked out from the tax.
    let rate: number | null = r.rate;
    if (rate !== null) rate = snapRate(rate);
    else if (r.taxable === 0 && !hasTaxAmounts) rate = 0;

    // GSTR-1 style files: tax is not in the file, so work it out from the rate.
    if (opts.deriveTax && !hasTaxAmounts && rate !== null && rate !== 0 && r.taxable !== 0) {
      const tax = Math.round((r.taxable * rate) / 100);
      const state = stateCodeFromText(r.pos) ?? (r.gstin ? r.gstin.slice(0, 2) : null);
      if (state === null) {
        unsplitRows.push(r.srcRow);
      } else if (state === opts.deriveTax.ownStateCode) {
        cgst = Math.round(tax / 2);
        sgst = tax - cgst;
        derivedTaxRows++;
        derived = true;
      } else {
        igst = tax;
        derivedTaxRows++;
        derived = true;
      }
    }

    const amounts = { taxable: r.taxable, igst, cgst, sgst, cess: r.cess };
    lines.push({ row: r, rate, igst, cgst, sgst, derived });
    if (r.taxable < 0) {
      negative.rows++;
      negative.taxable += r.taxable;
    }

    const rateKey = rate === null ? "unknown" : String(rate);
    let line = rateMap.get(rateKey);
    if (!line) {
      line = {
        key: rateKey,
        rate,
        label: rateLabel(rate),
        standard: rate !== null && STANDARD_RATES.includes(Math.abs(rate)),
        ...emptyBucket(),
      };
      rateMap.set(rateKey, line);
      matrix[rateKey] = {};
    }
    const monthKey = r.date && monthByKey.has(r.date.slice(0, 7)) ? r.date.slice(0, 7) : "outside";
    const monthLine = monthKey === "outside" ? outside : monthByKey.get(monthKey)!;
    const cell = (matrix[rateKey][monthKey] ??= emptyBucket());

    add(line, amounts);
    add(monthLine, amounts);
    add(cell, amounts);
    add(total, amounts);
    sumTaxable += amounts.taxable;
    sumTax += amounts.igst + amounts.cgst + amounts.sgst + amounts.cess;

    // Distinct invoices (an invoice on two rates is one invoice in the total, one in each rate).
    const inv = r.invoiceKey ? `${r.gstin}|${r.invoiceKey}` : `row${r.srcRow}`;
    const count = (set: Set<string>, b: Bucket) => {
      if (!set.has(inv)) {
        set.add(inv);
        b.invoices++;
      }
    };
    count(seenInvoices.total, total);
    count(seenInvoices.rate.get(rateKey) ?? seenInvoices.rate.set(rateKey, new Set()).get(rateKey)!, line);
    count(seenInvoices.month.get(monthKey) ?? seenInvoices.month.set(monthKey, new Set()).get(monthKey)!, monthLine);
    count(
      seenInvoices.cell.get(`${rateKey}|${monthKey}`) ?? seenInvoices.cell.set(`${rateKey}|${monthKey}`, new Set()).get(`${rateKey}|${monthKey}`)!,
      cell,
    );
  }

  const rates = [...rateMap.values()].sort((a, b) => {
    if (a.rate === null) return 1;
    if (b.rate === null) return -1;
    return a.rate - b.rate;
  });
  const monthLines = outside.rows > 0 ? [...months, outside] : months;

  // --- tie-out: three independent additions must agree with the rows ---
  const differences: string[] = [];
  const check = (name: string, got: number, want: number) => {
    if (got !== want) differences.push(`${name}: ${(got / 100).toFixed(2)} against ${(want / 100).toFixed(2)}`);
  };
  check("Rate-wise taxable value", rates.reduce((s, l) => s + l.taxable, 0), sumTaxable);
  check("Rate-wise tax", rates.reduce((s, l) => s + l.tax, 0), sumTax);
  check("Month-wise taxable value", monthLines.reduce((s, l) => s + l.taxable, 0), sumTaxable);
  check("Month-wise tax", monthLines.reduce((s, l) => s + l.tax, 0), sumTax);
  let cellTaxable = 0;
  let cellTax = 0;
  for (const byMonth of Object.values(matrix)) {
    for (const c of Object.values(byMonth)) {
      cellTaxable += c.taxable;
      cellTax += c.tax;
    }
  }
  check("Rate-by-month taxable value", cellTaxable, sumTaxable);
  check("Rate-by-month tax", cellTax, sumTax);
  check("Total taxable value", total.taxable, sumTaxable);
  check("Total tax", total.tax, sumTax);

  return {
    financialYear: fy,
    yearFromData,
    rates,
    months: monthLines,
    matrix,
    total,
    negative,
    derivedTaxRows,
    unsplitRows,
    lines,
    tieOut: { ok: differences.length === 0, differences },
  };
}
