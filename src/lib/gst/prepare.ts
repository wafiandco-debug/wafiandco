import { parseDate } from "./dates";
import { FIELD_BY_KEY, normHeader } from "./fields";
import { checkGstin, cleanGstin, isUnregisteredMarker } from "./gstin";
import { cleanInvoiceNo, invoiceKey } from "./invoice";
import { missingColumns } from "./mapping";
import { parseAmount, parseRate } from "./numbers";
import { cellText } from "./table";
import type {
  CellValue,
  Change,
  ChangeKind,
  CleanRow,
  ColumnMapping,
  ControlTotals,
  DetectedTable,
  ExcludeReason,
  ExcludedRow,
  FieldKey,
  FileKind,
  IssueGroup,
  PreparedTable,
  RawSheet,
  Severity,
  Totals,
} from "./types";

export interface PrepareOptions {
  kind: FileKind;
  /** Start year of the financial year, for example 2025 for FY 2025-26. Optional. */
  financialYear?: number;
  date1904?: boolean;
  /** Rows are totals, not invoices (GSTR-1 B2C small): no invoice number or date is expected. */
  summaryRows?: boolean;
  /** A row without a GSTIN need not have an invoice number (its figures are compared in total only). */
  numberOptionalWithoutGstin?: boolean;
}

const VALID_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 14, 18, 28, 40];
const ONE_RUPEE = 100; // paise
const MAX_LOGGED_CHANGES = 400;
const TOTAL_LABEL = /^(grand\s+)?totals?\s*:?$|^sub[\s-]*totals?\s*:?$|^closing balance|^carried forward|^brought forward|^total\s*\(.*\)$/i;

const ISSUE_INFO: Record<string, { severity: Severity; title: string; explain: string; action: string }> = {
  DATE_MISSING: {
    severity: "must",
    title: "Invoice date is missing",
    explain: "Without a date the invoice cannot be placed in a month.",
    action: "Add the date in the source file and load it again.",
  },
  DATE_UNREADABLE: {
    severity: "must",
    title: "Invoice date could not be read",
    explain: "The text is not a date the tool can read with certainty.",
    action: "Correct it in the source file (for example 15-04-2025) and load it again.",
  },
  INVOICE_NO_MISSING: {
    severity: "must",
    title: "Invoice number is missing",
    explain: "A row with no invoice number cannot be matched to anything.",
    action: "Add the invoice number in the source file and load it again.",
  },
  AMOUNT_NOT_NUMBER: {
    severity: "must",
    title: "An amount column holds text, not a number",
    explain: "The tool cannot add up text, and guessing could change a figure.",
    action: "Correct the cell in the source file and load it again.",
  },
  GSTIN_MISSING: {
    severity: "review",
    title: "GSTIN is missing",
    explain: "Rows without a GSTIN can only be matched on invoice number and amount.",
    action: "Check whether the party is unregistered. If not, add the GSTIN in the source file.",
  },
  GSTIN_MISSING_OK: {
    severity: "info",
    title: "No GSTIN (customers without registration)",
    explain: "Sales to unregistered customers normally have no GSTIN.",
    action: "No action needed unless one of these customers is registered.",
  },
  GSTIN_INVALID: {
    severity: "review",
    title: "GSTIN does not look valid",
    explain: "The GSTIN has the wrong length or pattern, or its check character does not work out. A typo here will stop the invoice matching.",
    action: "Compare it with the invoice or the GST portal and correct it in the source file.",
  },
  DUPLICATE_INVOICE: {
    severity: "review",
    title: "Same invoice appears more than once",
    explain: "Two rows share the same party and invoice number. They could be a real duplicate, or one invoice entered in parts.",
    action: "Check each pair. If it is a duplicate, remove one in the source file.",
  },
  TOTAL_MISMATCH: {
    severity: "review",
    title: "Invoice value does not equal taxable value plus tax",
    explain: "The difference is more than ₹1. It could be round-off, freight, TCS, or a wrong entry.",
    action: "Check the invoice. If the difference is genuine (other charges), no change is needed.",
  },
  ODD_TAX_RATE: {
    severity: "review",
    title: "Tax rate is not a standard GST rate",
    explain: "The rate shown, or the rate worked out from the tax, is not one of the usual GST rates.",
    action: "Check the taxable value and tax on the invoice.",
  },
  TAX_SPLIT: {
    severity: "review",
    title: "Tax split looks wrong",
    explain: "A row has both IGST and CGST/SGST, or its CGST and SGST are not equal.",
    action: "Check the place of supply and the tax amounts on the invoice.",
  },
  DATE_OUTSIDE_FY: {
    severity: "review",
    title: "Invoice date is outside the financial year chosen",
    explain: "It may belong to an earlier or later year, or the date may be a typing mistake.",
    action: "Check the date. Late-reported invoices from earlier months are normal in GSTR-2B.",
  },
  DR_CR_SUFFIX: {
    severity: "review",
    title: "Amount had a Dr or Cr marker",
    explain: "The marker was removed but the sign was not changed, because its meaning depends on the register.",
    action: "Check that these amounts have the right sign for the register.",
  },
  NEGATIVE_AMOUNT: {
    severity: "info",
    title: "Negative amounts (credit notes or returns)",
    explain: "These rows will reduce the totals.",
    action: "Check that they are meant to be negative.",
  },
  SOURCE_TOTAL_MISMATCH: {
    severity: "review",
    title: "The file's own total row differs from the sum of its rows",
    explain: "Some rows may be missing, or the file's total may include something else.",
    action: "Compare the two totals shown. Find the difference before relying on this file.",
  },
};

function rowIsBlank(row: CellValue[]): boolean {
  return row.every((c) => cellText(c) === "");
}

function emptyTotals(): Totals {
  return { taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, invoiceValue: 0 };
}

function firstText(row: CellValue[], cols: number[] | undefined): string {
  for (const c of cols ?? []) {
    const t = cellText(row[c] ?? null);
    if (t) return t;
  }
  return "";
}

export function prepareTable(
  sheet: RawSheet,
  table: DetectedTable,
  mapping: ColumnMapping,
  opts: PrepareOptions,
): PreparedTable {
  const { kind } = opts;
  const missing = missingColumns(mapping, kind, opts.summaryRows);
  const changeCounts: Record<ChangeKind, number> = {
    "gstin-cleaned": 0,
    "invoice-no-cleaned": 0,
    "date-converted": 0,
    "amount-converted": 0,
    "text-cleaned": 0,
  };
  const excludedCounts: Record<ExcludeReason, number> = { total: 0, "repeated-header": 0, note: 0, "no-data": 0 };
  const changes: Change[] = [];
  const excluded: ExcludedRow[] = [];
  const rows: CleanRow[] = [];
  const issueMap = new Map<string, { row: number; detail?: string }[]>();
  const used = emptyTotals();
  let sourceTotal: { row: number; totals: Partial<Totals>; grand: boolean } | null = null;
  let rowsRead = 0;
  let blankRows = 0;

  const addIssue = (code: string, row: number, detail?: string) => {
    const list = issueMap.get(code) ?? [];
    list.push({ row, detail });
    issueMap.set(code, list);
  };
  const logChange = (row: number, kind: ChangeKind, field: string, from: string, to: string) => {
    changeCounts[kind]++;
    if (changes.length < MAX_LOGGED_CHANGES) changes.push({ row, kind, field, from, to });
  };

  const empty = (): PreparedTable => ({
    kind,
    rows: [],
    issues: [],
    changes: [],
    changeCounts,
    excluded: [],
    controls: {
      rowsRead: 0,
      rowsUsed: 0,
      blankRows: 0,
      excluded: excludedCounts,
      used,
      sourceTotal: null,
      totalsAgree: null,
    },
    missingColumns: missing,
    counts: { must: 0, review: 0, info: 0 },
    ready: false,
  });
  if (missing.length) return empty();

  const headerNorms = new Set(table.headers.filter(Boolean).map((h) => normHeader(h).trim()));
  const amountFields = ["taxable", "igst", "cgst", "sgst", "cess"] as const satisfies readonly FieldKey[];
  const totalFields: (keyof Totals)[] = [...amountFields, "invoiceValue"];
  const isB2BKind = kind === "gstr2b" || kind === "purchase";

  for (let i = table.firstDataRow - 1; i < sheet.rows.length; i++) {
    const row = sheet.rows[i];
    const srcRow = i + 1;
    if (rowIsBlank(row)) {
      blankRows++;
      continue;
    }
    rowsRead++;
    const filled = row.filter((c) => cellText(c) !== "");
    const preview = filled.slice(0, 4).map((c) => cellText(c)).join(" | ");
    const exclude = (reason: ExcludeReason) => {
      excludedCounts[reason]++;
      excluded.push({ row: srcRow, reason, preview });
    };

    // Totals row: its label is "Total", "Grand Total", "Sub Total"...
    const labels = filled.filter((c) => typeof c === "string").slice(0, 3) as string[];
    if (labels.some((l) => TOTAL_LABEL.test(l.trim()))) {
      const totals: Partial<Totals> = {};
      for (const f of totalFields) {
        const cols = mapping[f];
        if (!cols?.length) continue;
        let sum = 0;
        let any = false;
        for (const c of cols) {
          const a = parseAmount(row[c] ?? null);
          if (a.paise !== null) {
            sum += a.paise;
            any = true;
          }
        }
        if (any) totals[f] = sum;
      }
      const grand = labels.some((l) => /grand/i.test(l));
      if (!sourceTotal || grand || !sourceTotal.grand) sourceTotal = { row: srcRow, totals, grand };
      exclude("total");
      continue;
    }

    // The same header repeated at a page break of an export.
    const repeated = filled.filter((c) => headerNorms.has(normHeader(cellText(c)).trim())).length;
    if (repeated >= 3) {
      exclude("repeated-header");
      continue;
    }

    const invNoCell = firstText(row, mapping.invoiceNo);
    const dateCell = (mapping.invoiceDate ?? []).map((c) => row[c] ?? null).find((v) => cellText(v) !== "") ?? null;
    const anyAmount = [...amountFields, "invoiceValue" as const].some((f) =>
      (mapping[f] ?? []).some((c) => cellText(row[c] ?? null) !== ""),
    );
    if (!invNoCell && !anyAmount) {
      exclude(filled.length <= 1 ? "note" : "no-data");
      continue;
    }

    // ---- identity ----
    let gstin = "";
    const gstinRaw = firstText(row, mapping.gstin);
    if (gstinRaw && !isUnregisteredMarker(gstinRaw)) {
      gstin = cleanGstin(gstinRaw);
      if (gstin !== gstinRaw.trim()) logChange(srcRow, "gstin-cleaned", "GSTIN", gstinRaw, gstin);
    }
    if (!gstin) {
      if (!opts.summaryRows) addIssue(isB2BKind ? "GSTIN_MISSING" : "GSTIN_MISSING_OK", srcRow);
    } else {
      const st = checkGstin(gstin);
      if (st !== "valid") {
        const why =
          st === "bad-format" ? "wrong length or pattern" : st === "bad-state" ? "state code is not valid" : "check character does not match";
        addIssue("GSTIN_INVALID", srcRow, `${gstin} (${why})`);
      }
    }

    const partyRaw = firstText(row, mapping.partyName);
    const partyName = partyRaw.replace(/\s+/g, " ").trim();

    const invRawCell = (mapping.invoiceNo ?? []).map((c) => row[c] ?? null).find((v) => cellText(v) !== "") ?? null;
    const invoiceNo = invRawCell === null ? "" : cleanInvoiceNo(typeof invRawCell === "number" ? invRawCell : cellText(invRawCell));
    if (!invoiceNo) {
      if (!opts.summaryRows && !(opts.numberOptionalWithoutGstin && !gstin)) addIssue("INVOICE_NO_MISSING", srcRow);
    } else if (typeof invRawCell === "string" && invRawCell !== invoiceNo) {
      logChange(srcRow, "invoice-no-cleaned", "Invoice number", invRawCell, invoiceNo);
    }

    // ---- date ----
    let date: string | null = null;
    if (dateCell === null) {
      if (!opts.summaryRows) addIssue("DATE_MISSING", srcRow);
    } else {
      const d = parseDate(dateCell, opts.date1904);
      if (d.status === "ok") {
        date = d.iso;
        if (d.converted) logChange(srcRow, "date-converted", "Invoice date", cellText(dateCell), d.iso!);
        if (opts.financialYear && d.iso) {
          const start = `${opts.financialYear}-04-01`;
          const end = `${opts.financialYear + 1}-03-31`;
          if (d.iso < start || d.iso > end) addIssue("DATE_OUTSIDE_FY", srcRow, d.iso.split("-").reverse().join("-"));
        }
      } else addIssue("DATE_UNREADABLE", srcRow, `"${cellText(dateCell)}"`);
    }

    // ---- amounts ----
    const amt: Record<string, number> = { taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 };
    let negative = false;
    for (const f of amountFields) {
      for (const c of mapping[f] ?? []) {
        const a = parseAmount(row[c] ?? null);
        if (a.status === "text") {
          addIssue("AMOUNT_NOT_NUMBER", srcRow, `${table.headers[c] || "column " + (c + 1)}: "${cellText(row[c] ?? null)}"`);
          continue;
        }
        if (a.paise === null) continue;
        amt[f] += a.paise;
        if (a.paise < 0) negative = true;
        if (a.converted) logChange(srcRow, "amount-converted", FIELD_BY_KEY[f].label, cellText(row[c] ?? null), (a.paise / 100).toFixed(2));
        if (a.drCr) addIssue("DR_CR_SUFFIX", srcRow, `${FIELD_BY_KEY[f].label}: "${cellText(row[c] ?? null)}"`);
      }
    }
    if (negative) addIssue("NEGATIVE_AMOUNT", srcRow);

    let invoiceValue: number | null = null;
    const ivCol = mapping.invoiceValue?.[0];
    if (ivCol !== undefined) {
      const a = parseAmount(row[ivCol] ?? null);
      if (a.status === "text") addIssue("AMOUNT_NOT_NUMBER", srcRow, `${table.headers[ivCol] || "Invoice value"}: "${cellText(row[ivCol] ?? null)}"`);
      else if (a.paise !== null) {
        invoiceValue = a.paise;
        if (a.converted) logChange(srcRow, "amount-converted", "Invoice value", cellText(row[ivCol] ?? null), (a.paise / 100).toFixed(2));
        if (a.drCr) addIssue("DR_CR_SUFFIX", srcRow, `Invoice value: "${cellText(row[ivCol] ?? null)}"`);
      }
    }

    // ---- rate ----
    const taxTotal = amt.igst + amt.cgst + amt.sgst;
    let rate: number | null = null;
    let rateIsDerived = false;
    const rateCol = mapping.rate?.[0];
    if (rateCol !== undefined) rate = parseRate(row[rateCol] ?? null);
    if (rate === null && amt.taxable !== 0 && (mapping.igst || mapping.cgst || mapping.sgst)) {
      rate = Math.round((taxTotal / amt.taxable) * 10000) / 100;
      rateIsDerived = true;
    }

    // ---- row checks ----
    if (rate !== null && amt.taxable !== 0) {
      const tol = rateIsDerived ? 0.5 : 0.001;
      if (!VALID_RATES.some((v) => Math.abs(v - Math.abs(rate!)) <= tol)) {
        addIssue("ODD_TAX_RATE", srcRow, `${rate}%${rateIsDerived ? " (worked out from the tax)" : ""}`);
      }
    }
    if (amt.igst !== 0 && (amt.cgst !== 0 || amt.sgst !== 0)) {
      addIssue("TAX_SPLIT", srcRow, "IGST together with CGST/SGST");
    } else if (Math.abs(amt.cgst - amt.sgst) > 1) {
      addIssue("TAX_SPLIT", srcRow, `CGST ${(amt.cgst / 100).toFixed(2)} and SGST ${(amt.sgst / 100).toFixed(2)} are not equal`);
    }
    if (invoiceValue !== null && kind !== "gstr1") {
      const expected = amt.taxable + taxTotal + amt.cess;
      if (Math.abs(invoiceValue - expected) > ONE_RUPEE) {
        addIssue("TOTAL_MISMATCH", srcRow, `invoice value ${(invoiceValue / 100).toFixed(2)}, taxable + tax ${(expected / 100).toFixed(2)}`);
      }
    }

    const flagRaw = firstText(row, mapping.reverseCharge);
    const reverseCharge = /^(y|yes|true)$/i.test(flagRaw) ? true : /^(n|no|false)$/i.test(flagRaw) ? false : null;
    const cleanRow: CleanRow = {
      srcRow,
      gstin,
      partyName,
      invoiceNo,
      invoiceKey: invoiceKey(invoiceNo),
      date,
      taxable: amt.taxable,
      igst: amt.igst,
      cgst: amt.cgst,
      sgst: amt.sgst,
      cess: amt.cess,
      invoiceValue,
      rate,
      pos: firstText(row, mapping.pos),
      reverseCharge,
      docType: firstText(row, mapping.docType),
      itc: firstText(row, mapping.itc),
      period: firstText(row, mapping.period),
    };
    rows.push(cleanRow);
    used.taxable += amt.taxable;
    used.igst += amt.igst;
    used.cgst += amt.cgst;
    used.sgst += amt.sgst;
    used.cess += amt.cess;
    used.invoiceValue += invoiceValue ?? 0;
  }

  // ---- duplicates ----
  const seen = new Map<string, CleanRow[]>();
  for (const r of rows) {
    if (!r.invoiceKey) continue;
    const key = `${r.gstin}|${r.invoiceKey}${kind === "gstr1" ? `|${r.rate ?? ""}` : ""}`;
    seen.set(key, [...(seen.get(key) ?? []), r]);
  }
  for (const group of seen.values()) {
    if (group.length < 2) continue;
    const same = group.every((g) => g.taxable === group[0].taxable && g.igst === group[0].igst && g.cgst === group[0].cgst);
    for (const g of group.slice(1)) {
      addIssue(
        "DUPLICATE_INVOICE",
        g.srcRow,
        `same as row ${group[0].srcRow} (${group[0].invoiceNo})${same ? ", with identical amounts" : ", with different amounts"}`,
      );
    }
  }

  // ---- the file's own total row ----
  let totalsAgree: boolean | null = null;
  if (sourceTotal) {
    totalsAgree = true;
    for (const f of totalFields) {
      const theirs = sourceTotal.totals[f];
      if (theirs === undefined) continue;
      const ours = used[f];
      if (Math.abs(theirs - ours) > ONE_RUPEE) {
        totalsAgree = false;
        const label = f === "invoiceValue" ? "Invoice value" : FIELD_BY_KEY[f].label;
        addIssue("SOURCE_TOTAL_MISMATCH", sourceTotal.row, `${label}: file says ${(theirs / 100).toFixed(2)}, rows add to ${(ours / 100).toFixed(2)}`);
      }
    }
  }

  rows.sort((a, b) => {
    if (a.date !== b.date) {
      if (a.date === null) return 1;
      if (b.date === null) return -1;
      return a.date < b.date ? -1 : 1;
    }
    if (a.invoiceKey !== b.invoiceKey) return a.invoiceKey < b.invoiceKey ? -1 : 1;
    return a.srcRow - b.srcRow;
  });

  const order: Record<Severity, number> = { must: 0, review: 1, info: 2 };
  const issues: IssueGroup[] = [...issueMap.entries()]
    .map(([code, list]) => ({ code, ...ISSUE_INFO[code], rows: list.sort((a, b) => a.row - b.row) }))
    .sort((a, b) => order[a.severity] - order[b.severity] || b.rows.length - a.rows.length);

  const counts = { must: 0, review: 0, info: 0 };
  for (const g of issues) counts[g.severity] += g.rows.length;

  const controls: ControlTotals = {
    rowsRead,
    rowsUsed: rows.length,
    blankRows,
    excluded: excludedCounts,
    used,
    sourceTotal: sourceTotal ? { row: sourceTotal.row, totals: sourceTotal.totals } : null,
    totalsAgree,
  };

  return {
    kind,
    rows,
    issues,
    changes,
    changeCounts,
    excluded,
    controls,
    missingColumns: [],
    counts,
    ready: counts.must === 0,
  };
}
