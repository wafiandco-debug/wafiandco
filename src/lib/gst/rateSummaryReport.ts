import { formatIsoDate } from "./dates";
import { KIND_LABELS } from "./fields";
import type { RateSummary } from "./rateSummary";
import { stateName } from "./states";
import type { Bucket } from "./rateSummary";
import type { CellInput, WSheet } from "./writeXlsx";
import { colName, isoToSerial, writeXlsx } from "./writeXlsx";
import type { PreparedTable } from "./types";

export interface ReportContext {
  firmName: string;
  preparedBy: string;
  generatedAt: Date;
  sourceFileName: string;
  sheetName: string;
  summary: RateSummary;
  prepared: PreparedTable;
  /** Plain-language lines such as "Taxable value  ←  J: Taxable Value". */
  columnsUsed: string[];
  ownStateCode?: string;
}

const rupees = (paise: number) => paise / 100;
const fyLabel = (y: number) => `${y}-${String(y + 1).slice(2)}`;

export function reportFileName(summary: RateSummary): string {
  return `Rate-wise_Output_Summary_FY${fyLabel(summary.financialYear)}.xlsx`;
}

const BUCKET_HEAD = ["Rows", "Invoices", "Taxable value (₹)", "IGST (₹)", "CGST (₹)", "SGST / UTGST (₹)", "Cess (₹)", "Total tax (₹)"];

/** A table of rate or month lines with SUM totals. Returns the sheet rows and the total row number (1-based). */
function bucketTable(
  title: string,
  subtitle: string,
  firstHeader: string,
  lines: { label: string; b: Bucket }[],
  total: Bucket,
): { rows: CellInput[][]; totalRow: number } {
  const rows: CellInput[][] = [[{ v: title, s: "title" }], [{ v: subtitle, s: "subtitle" }], [], []];
  rows[3] = [{ v: firstHeader, s: "header" }, ...BUCKET_HEAD.map((h) => ({ v: h, s: "header" as const }))];
  const first = rows.length + 1;
  for (const { label, b } of lines) {
    const r = rows.length + 1;
    rows.push([
      { v: label, s: "text" },
      { v: b.rows, s: "int" },
      { v: b.invoices, s: "int" },
      { v: rupees(b.taxable), s: "money" },
      { v: rupees(b.igst), s: "money" },
      { v: rupees(b.cgst), s: "money" },
      { v: rupees(b.sgst), s: "money" },
      { v: rupees(b.cess), s: "money" },
      { v: rupees(b.igst + b.cgst + b.sgst + b.cess), f: `SUM(E${r}:H${r})`, s: "money" },
    ]);
  }
  const last = rows.length;
  const t = rows.length + 1;
  const sum = (c: string) => `SUM(${c}${first}:${c}${last})`;
  rows.push([
    { v: "Total", s: "totalLabel" },
    { v: total.rows, f: sum("B"), s: "totalInt" },
    { v: total.invoices, s: "totalInt" },
    { v: rupees(total.taxable), f: sum("D"), s: "totalMoney" },
    { v: rupees(total.igst), f: sum("E"), s: "totalMoney" },
    { v: rupees(total.cgst), f: sum("F"), s: "totalMoney" },
    { v: rupees(total.sgst), f: sum("G"), s: "totalMoney" },
    { v: rupees(total.cess), f: sum("H"), s: "totalMoney" },
    { v: rupees(total.tax), f: `SUM(E${t}:H${t})`, s: "totalMoney" },
  ]);
  rows.push([]);
  rows.push([
    {
      v: "The Invoices figure in the Total row counts each invoice once, even when it appears under more than one line.",
      s: "note",
    },
  ]);
  return { rows, totalRow: t };
}

function matrixBlock(
  heading: string,
  start: number,
  summary: RateSummary,
  pick: (b: Bucket) => number,
): { rows: CellInput[][]; totalRow: number; grandCell: string } {
  const monthKeys = summary.months.map((m) => m.key);
  const rows: CellInput[][] = [];
  rows.push([{ v: heading, s: "section" }]);
  rows.push([
    { v: "Rate", s: "header" },
    ...summary.months.map((m) => ({ v: m.label, s: "header" as const })),
    { v: "Total", s: "header" },
  ]);
  const firstRow = start + rows.length;
  const lastCol = colName(monthKeys.length); // column of the last month
  const totalCol = colName(monthKeys.length + 1);
  summary.rates.forEach((rate, i) => {
    const r = firstRow + i;
    const cells: CellInput[] = [{ v: rate.label, s: "text" }];
    let rowSum = 0;
    for (const key of monthKeys) {
      const cell = summary.matrix[rate.key]?.[key];
      if (cell && cell.rows > 0) {
        rowSum += pick(cell);
        cells.push({ v: rupees(pick(cell)), s: "money" });
      } else cells.push({ s: "money" });
    }
    cells.push({ v: rupees(rowSum), f: `SUM(B${r}:${lastCol}${r})`, s: "totalMoney" });
    rows.push(cells);
  });
  const lastRow = firstRow + summary.rates.length - 1;
  const totalRow = lastRow + 1;
  const totals: CellInput[] = [{ v: "Total", s: "totalLabel" }];
  let grand = 0;
  monthKeys.forEach((key, i) => {
    const col = colName(i + 1);
    let colSum = 0;
    for (const rate of summary.rates) {
      const cell = summary.matrix[rate.key]?.[key];
      if (cell && cell.rows > 0) colSum += pick(cell);
    }
    grand += colSum;
    totals.push({ v: rupees(colSum), f: `SUM(${col}${firstRow}:${col}${lastRow})`, s: "totalMoney" });
  });
  totals.push({ v: rupees(grand), f: `SUM(B${totalRow}:${lastCol}${totalRow})`, s: "totalMoney" });
  rows.push(totals);
  return { rows, totalRow, grandCell: `${totalCol}${totalRow}` };
}

export function buildRateSummaryReport(ctx: ReportContext): Uint8Array {
  const { summary, prepared } = ctx;
  const sourceLine = `Financial year ${fyLabel(summary.financialYear)}  ·  ${ctx.sourceFileName}`;
  const sheets: WSheet[] = [];

  // ---------- Rate-wise ----------
  const rateTable = bucketTable(
    "Rate-wise summary",
    sourceLine,
    "GST rate",
    summary.rates.map((r) => ({ label: r.standard || r.rate === null ? r.label : `${r.label} (non-standard)`, b: r })),
    summary.total,
  );
  // ---------- Month-wise ----------
  const monthTable = bucketTable(
    "Month-wise summary",
    sourceLine + "  ·  months by invoice date",
    "Month",
    summary.months.map((m) => ({ label: m.label, b: m })),
    summary.total,
  );
  // ---------- Rate x Month ----------
  const taxableBlock = matrixBlock("Taxable value (₹) by rate and month", 4, summary, (b) => b.taxable);
  const taxBlock = matrixBlock(
    "Total tax (₹) by rate and month (IGST + CGST + SGST + Cess)",
    4 + taxableBlock.rows.length + 2,
    summary,
    (b) => b.tax,
  );
  const matrixRows: CellInput[][] = [
    [{ v: "Rate by month", s: "title" }],
    [{ v: sourceLine, s: "subtitle" }],
    [],
    ...taxableBlock.rows,
    [],
    [],
    ...taxBlock.rows,
  ];
  // ---------- Cleaned data ----------
  const dataHeader = ["Source row", "Invoice date", "Invoice no.", "GSTIN", "Party", "Rate %", "Taxable value (₹)", "IGST (₹)", "CGST (₹)", "SGST / UTGST (₹)", "Cess (₹)", "Invoice value (₹)", "Tax worked out from rate"];
  const dataRows: CellInput[][] = [
    [{ v: "Cleaned data used in this report", s: "title" }],
    [{ v: "Sorted by invoice date. Source row is the row number in the file you loaded, so any figure can be traced back.", s: "subtitle" }],
    [],
    dataHeader.map((h) => ({ v: h, s: "header" as const })),
  ];
  const dataFirst = dataRows.length + 1;
  for (const l of summary.lines) {
    const r = l.row;
    dataRows.push([
      { v: r.srcRow, s: "int" },
      r.date ? { v: isoToSerial(r.date), s: "date" } : { v: "", s: "text" },
      { v: r.invoiceNo, s: "text" },
      { v: r.gstin, s: "text" },
      { v: r.partyName, s: "text" },
      l.rate === null ? { v: "", s: "textCenter" } : { v: l.rate, s: "textCenter" },
      { v: rupees(r.taxable), s: "money" },
      { v: rupees(l.igst), s: "money" },
      { v: rupees(l.cgst), s: "money" },
      { v: rupees(l.sgst), s: "money" },
      { v: rupees(r.cess), s: "money" },
      r.invoiceValue === null ? { s: "money" } : { v: rupees(r.invoiceValue), s: "money" },
      { v: l.derived ? "Yes" : "", s: "textCenter" },
    ]);
  }
  const dataLast = dataRows.length;
  const dataTotalRow = dataRows.length + 2;
  const sub = (c: string) => `SUBTOTAL(109,${c}${dataFirst}:${c}${Math.max(dataLast, dataFirst)})`;
  const sumOf = (get: (l: (typeof summary.lines)[number]) => number) => summary.lines.reduce((s, l) => s + get(l), 0);
  dataRows.push([]);
  dataRows.push([
    { v: "Total of rows shown (changes with the filter)", s: "totalLabel" },
    { s: "totalLabel" }, { s: "totalLabel" }, { s: "totalLabel" }, { s: "totalLabel" }, { s: "totalLabel" },
    { v: rupees(summary.total.taxable), f: sub("G"), s: "totalMoney" },
    { v: rupees(sumOf((l) => l.igst)), f: sub("H"), s: "totalMoney" },
    { v: rupees(sumOf((l) => l.cgst)), f: sub("I"), s: "totalMoney" },
    { v: rupees(sumOf((l) => l.sgst)), f: sub("J"), s: "totalMoney" },
    { v: rupees(sumOf((l) => l.row.cess)), f: sub("K"), s: "totalMoney" },
    { v: rupees(sumOf((l) => l.row.invoiceValue ?? 0)), f: sub("L"), s: "totalMoney" },
    { s: "totalLabel" },
  ]);

  // ---------- Data checks ----------
  const c = prepared.controls;
  const checks: CellInput[][] = [
    [{ v: "Data checks and settings", s: "title" }],
    [{ v: "What was found in the file, what was changed, and the settings behind the figures.", s: "subtitle" }],
    [],
    [{ v: "Settings used", s: "section" }],
    [{ v: "File type", s: "label" }, { v: KIND_LABELS[prepared.kind], s: "text" }],
    [{ v: "Source sheet", s: "label" }, { v: ctx.sheetName, s: "text" }],
    [{ v: "Financial year", s: "label" }, { v: fyLabel(summary.financialYear) + (summary.yearFromData ? "  (taken from the invoice dates)" : ""), s: "text" }],
    [{ v: "Month is taken from", s: "label" }, { v: "Invoice date", s: "text" }],
  ];
  if (ctx.ownStateCode) {
    checks.push([{ v: "Our state (for tax worked out from rate)", s: "label" }, { v: `${ctx.ownStateCode} ${stateName(ctx.ownStateCode)}`, s: "text" }]);
  }
  for (const line of ctx.columnsUsed) checks.push([{ v: "Column", s: "label" }, { v: line, s: "text" }]);
  checks.push([]);
  checks.push([{ v: "Control totals", s: "section" }]);
  checks.push([{ v: "Rows read below the headings", s: "label" }, { v: c.rowsRead, s: "int" }]);
  checks.push([{ v: "Rows used", s: "label" }, { v: c.rowsUsed, s: "int" }]);
  checks.push([{ v: "Set aside: total or sub-total rows", s: "label" }, { v: c.excluded.total, s: "int" }]);
  checks.push([{ v: "Set aside: repeated headings", s: "label" }, { v: c.excluded["repeated-header"], s: "int" }]);
  checks.push([{ v: "Set aside: headings or notes", s: "label" }, { v: c.excluded.note, s: "int" }]);
  checks.push([{ v: "Set aside: no invoice number and no amounts", s: "label" }, { v: c.excluded["no-data"], s: "int" }]);
  checks.push([{ v: "Blank rows skipped", s: "label" }, { v: c.blankRows, s: "int" }]);
  checks.push([
    { v: "File's own total row", s: "label" },
    { v: c.totalsAgree === null ? "The file has no total row" : c.totalsAgree ? "Agrees with the rows used" : "DIFFERS from the rows used", s: c.totalsAgree === false ? "bad" : "text" },
  ]);
  checks.push([]);
  checks.push([{ v: "Issues found", s: "section" }]);
  checks.push(["Level", "Issue", "Source row", "Detail"].map((h) => ({ v: h, s: "header" as const })));
  let listed = 0;
  const LABEL = { must: "Must fix", review: "Review", info: "Information" } as const;
  for (const g of prepared.issues) {
    for (const r of g.rows) {
      if (listed++ >= 5000) break;
      checks.push([{ v: LABEL[g.severity], s: g.severity }, { v: g.title, s: "text" }, { v: r.row, s: "int" }, { v: r.detail ?? "", s: "text" }]);
    }
  }
  if (listed === 0) checks.push([{ v: "No issues found", s: "good" }]);
  checks.push([]);
  checks.push([{ v: "Changes made while tidying (counts)", s: "section" }]);
  const CH: Record<string, string> = {
    "gstin-cleaned": "GSTINs tidied",
    "invoice-no-cleaned": "Invoice numbers tidied",
    "date-converted": "Dates converted",
    "amount-converted": "Amounts converted from text",
    "text-cleaned": "Names tidied",
  };
  for (const [k, n] of Object.entries(prepared.changeCounts)) checks.push([{ v: CH[k] ?? k, s: "label" }, { v: n, s: "int" }]);
  if (prepared.excluded.length) {
    checks.push([]);
    checks.push([{ v: "Rows set aside", s: "section" }]);
    checks.push(["Source row", "Reason", "What the row held"].map((h) => ({ v: h, s: "header" as const })));
    const REASON: Record<string, string> = { total: "Total row", "repeated-header": "Repeated heading", note: "Heading or note", "no-data": "No invoice number and no amounts" };
    for (const e of prepared.excluded.slice(0, 2000)) checks.push([{ v: e.row, s: "int" }, { v: REASON[e.reason], s: "text" }, { v: e.preview, s: "text" }]);
  }

  // ---------- Summary (first sheet) ----------
  const T = rateTable.totalRow;
  const MT = monthTable.totalRow;
  const dT = dataTotalRow;
  const t = summary.total;
  const ok = (cond: boolean) => (cond ? "OK" : "DIFFERENCE");
  const matrixOk = summary.tieOut.ok;

  const sRows: CellInput[][] = [];
  const merges: string[] = [];
  // Adds a row; "BD" merges B:D, "CD" merges C:D, "AD" merges A:D.
  const push = (cells: CellInput[], merge?: "BD" | "CD" | "AD") => {
    sRows.push(cells);
    const n = sRows.length;
    if (merge === "BD") merges.push(`B${n}:D${n}`);
    if (merge === "CD") merges.push(`C${n}:D${n}`);
    if (merge === "AD") merges.push(`A${n}:D${n}`);
  };
  const blank: CellInput = { s: "text" };
  const info = (label: string, value: string) => push([{ v: label, s: "label" }, { v: value, s: "text" }, blank, blank], "BD");
  const head = (a: string, b: string, c: string) =>
    push([{ v: a, s: "header" }, { v: b, s: "header" }, { v: c, s: "header" }, { s: "header" }], "CD");
  const fig = (label: string, paise: number, formula: string, from: string, total = false) =>
    push(
      [
        { v: label, s: total ? "totalLabel" : "label" },
        { v: rupees(paise), f: formula, s: total ? "totalMoney" : "money" },
        { v: from, s: "text" },
        blank,
      ],
      "CD",
    );
  const check = (label: string, result: string, style: "good" | "bad" | "warn", meaning: string, formula?: string) =>
    push(
      [
        { v: label, s: "label" },
        formula ? { v: result, f: formula, s: style } : { v: result, s: style },
        { v: meaning, s: "textWrap" },
        blank,
      ],
      "CD",
    );

  push([{ v: "Rate-wise Output Summary", s: "title" }]);
  push([{ v: `${ctx.firmName}  ·  working paper for review`, s: "subtitle" }]);
  push([]);
  push([{ v: "About this report", s: "section" }]);
  info("Source file", ctx.sourceFileName);
  info("Source sheet", ctx.sheetName);
  info("File type", KIND_LABELS[prepared.kind]);
  info("Financial year", fyLabel(summary.financialYear) + (summary.yearFromData ? "  (taken from the invoice dates)" : ""));
  info("Prepared by", ctx.preparedBy);
  info("Prepared on", ctx.generatedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }));
  info("Rows used", `${prepared.controls.rowsUsed} of ${prepared.controls.rowsRead} rows read (the rest are totals, headings or notes set aside)`);
  push([]);
  push([{ v: "Key figures", s: "section" }]);
  head("Figure", "Amount (₹)", "Where it comes from");
  fig("Taxable value", t.taxable, `'Rate-wise'!D${T}`, "Total on the Rate-wise sheet");
  fig("IGST", t.igst, `'Rate-wise'!E${T}`, "Total on the Rate-wise sheet");
  fig("CGST", t.cgst, `'Rate-wise'!F${T}`, "Total on the Rate-wise sheet");
  fig("SGST / UTGST", t.sgst, `'Rate-wise'!G${T}`, "Total on the Rate-wise sheet");
  fig("Cess", t.cess, `'Rate-wise'!H${T}`, "Total on the Rate-wise sheet");
  fig("Total tax", t.tax, `'Rate-wise'!I${T}`, "IGST + CGST + SGST + Cess", true);
  push([]);
  push([{ v: "Checks", s: "section" }]);
  head("Check", "Result", "What it means");
  check(
    "Rate-wise total equals month-wise total",
    ok(matrixOk),
    matrixOk ? "good" : "bad",
    "The two ways of adding up the same rows must agree to the paisa.",
    `IF(AND(ROUND('Rate-wise'!D${T}-'Month-wise'!D${MT},2)=0,ROUND('Rate-wise'!I${T}-'Month-wise'!I${MT},2)=0),"OK","DIFFERENCE")`,
  );
  check(
    "Rate-by-month table equals rate-wise total",
    ok(matrixOk),
    matrixOk ? "good" : "bad",
    "The grid of rates against months must add up to the same totals.",
    `IF(AND(ROUND('Rate by month'!${taxableBlock.grandCell}-'Rate-wise'!D${T},2)=0,ROUND('Rate by month'!${taxBlock.grandCell}-'Rate-wise'!I${T},2)=0),"OK","DIFFERENCE")`,
  );
  check(
    "Totals equal the rows in Cleaned data",
    ok(matrixOk),
    matrixOk ? "good" : "bad",
    "Nothing was dropped or added between the cleaned rows and these figures. Clear any filter on the Cleaned data sheet first.",
    `IF(ROUND('Rate-wise'!D${T}-'Cleaned data'!G${dT},2)=0,"OK","DIFFERENCE")`,
  );
  check(
    "Data check",
    prepared.counts.review > 0 ? `${prepared.counts.review} to review` : "Clean",
    prepared.counts.review > 0 ? "warn" : "good",
    prepared.counts.review > 0
      ? "Items were flagged for review in the source file. See the Data checks sheet."
      : "No problems were found in the file.",
  );
  if (summary.negative.rows > 0) {
    check(
      "Credit notes or negatives",
      `${summary.negative.rows} rows`,
      "warn",
      `These reduce the totals by ₹${(Math.abs(summary.negative.taxable) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })} of taxable value.`,
    );
  }
  if (summary.derivedTaxRows > 0) {
    check(
      "Tax worked out from rate",
      `${summary.derivedTaxRows} rows`,
      "warn",
      `This file has no tax amounts. Tax = taxable value × rate: CGST and SGST where the place of supply is ${ctx.ownStateCode ? stateName(ctx.ownStateCode) : "our state"}, IGST elsewhere.`,
    );
  }
  if (summary.unsplitRows.length > 0) {
    check(
      "Tax could not be split",
      `${summary.unsplitRows.length} rows`,
      "bad",
      `No place of supply or GSTIN, so tax for these rows is not included. Source rows: ${summary.unsplitRows.slice(0, 15).join(", ")}${summary.unsplitRows.length > 15 ? " …" : ""}`,
    );
  }
  push([]);
  push([{ v: "Sheets in this report", s: "section" }]);
  const guide: [string, string][] = [
    ["Rate-wise", "Taxable value and tax for each GST rate, with totals."],
    ["Month-wise", "The same figures for each month of the financial year, by invoice date."],
    ["Rate by month", "Each rate against each month, for taxable value and for tax."],
    ["Cleaned data", "Every row used, after tidying, with its row number in your file. Use the filters to look at one rate or month."],
    ["Data checks", "Problems found, changes made, rows set aside and the settings used."],
  ];
  for (const [name, text] of guide) push([{ v: name, s: "label" }, { v: text, s: "textWrap" }, blank, blank], "BD");
  push([]);
  push(
    [{ v: "Prepared from the data in the file named above. The totals are formulas: click a figure to see how it is built. This is a working paper for review, not a return.", s: "note" }],
    "AD",
  );

  sheets.push({ name: "Summary", rows: sRows, colWidths: [38, 24, 34, 34], merges, hideGrid: true, tabColor: "F58220", landscape: false });
  sheets.push({ name: "Rate-wise", rows: rateTable.rows, colWidths: [24, 10, 11, 20, 18, 18, 18, 14, 20], freeze: { rows: 4 }, tabColor: "1F2A44" });
  sheets.push({ name: "Month-wise", rows: monthTable.rows, colWidths: [28, 10, 11, 20, 18, 18, 18, 14, 20], freeze: { rows: 4 }, tabColor: "1F2A44" });
  sheets.push({ name: "Rate by month", rows: matrixRows, colWidths: [20, ...summary.months.map(() => 16), 18], freeze: { cols: 1 }, tabColor: "1F2A44" });
  sheets.push({ name: "Cleaned data", rows: dataRows, colWidths: [10, 13, 18, 18, 30, 8, 18, 16, 16, 16, 14, 18, 14], freeze: { rows: 4 }, autoFilter: `A4:M${Math.max(dataLast, 5)}`, tabColor: "8E98AB" });
  sheets.push({ name: "Data checks", rows: checks, colWidths: [40, 46, 12, 60], tabColor: "8E98AB", landscape: false });

  void formatIsoDate;
  return writeXlsx(sheets, { title: "Rate-wise Output Summary", creator: ctx.preparedBy });
}
