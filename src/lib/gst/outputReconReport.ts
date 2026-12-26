import { OUTPUT_REASON_TEXT, SECTION_LABELS, monthLabel, type Amounts, type Gstr1Part, type OutputMonth, type OutputResult, type ReturnRow, type ReturnRows } from "./outputRecon";
import { rateLabel } from "./rateSummary";
import type { Doc, Pair, Proposal, Reviewed } from "./reconcile";
import { docSheet, pairSheet, type ReportFile, type ReturnSide } from "./reconcileReport";
import { fileCheckRows, fileSettingsRows } from "./reportCommon";
import { stateName } from "./states";
import type { CleanRow } from "./types";
import type { CellInput, WSheet } from "./writeXlsx";
import { colName, isoToSerial, writeXlsx } from "./writeXlsx";

export interface OutputReportContext {
  firmName: string;
  preparedBy: string;
  generatedAt: Date;
  result: OutputResult;
  parts: Gstr1Part[];
  returnInfo: ReturnRows;
  bookRows: CleanRow[];
  books: ReportFile;
  ownState: string;
  tolerance: number;
}

const rupees = (paise: number) => paise / 100;
const inr = (paise: number) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const blank: CellInput = { s: "text" };
const money = (paise: number): CellInput => ({ v: rupees(paise), s: "money" });
const header = (v: string): CellInput => ({ v, s: "header" });
const dateCell = (iso: string | null): CellInput => (iso ? { v: isoToSerial(iso), s: "date" } : { v: "", s: "textCenter" });

const GSTR1_SIDE: ReturnSide = { name: "GSTR-1", columnHead: "GSTR-1 return month", columnValue: (d: Doc) => monthLabel(d.period) };

export function outputReportFileName(result: OutputResult): string {
  const keys = [...new Set(result.months.filter((m) => m.ret.taxable !== 0 || m.ret.tax !== 0).map((m) => m.key))].filter((k) => k !== "undated");
  const fmt = (k: string) => monthLabel(k).replace(" ", "");
  if (keys.length === 0) return "Output_Reconciliation.xlsx";
  return keys.length === 1 ? `Output_Reconciliation_${fmt(keys[0])}.xlsx` : `Output_Reconciliation_${fmt(keys[0])}-${fmt(keys[keys.length - 1])}.xlsx`;
}

// ------------------------------------------------------------------ month tables

const HEADS: [keyof Amounts, string][] = [
  ["taxable", "Taxable value"],
  ["igst", "IGST"],
  ["cgst", "CGST"],
  ["sgst", "SGST / UTGST"],
  ["cess", "Cess"],
  ["tax", "Total tax"],
];

/** Appends a table of months: for each head, GSTR-1, books and the difference. */
function monthTable(rows: CellInput[][], merges: string[], months: OutputMonth[], heads: [keyof Amounts, string][], timing: boolean) {
  const top: CellInput[] = [header("Month")];
  const sub: CellInput[] = [header("")];
  heads.forEach(([, label], i) => {
    top.push(header(`${label} (₹)`), header(""), header(""));
    sub.push(header("GSTR-1"), header("Books"), header("Difference"));
    merges.push(`${colName(1 + i * 3)}${rows.length + 1}:${colName(3 + i * 3)}${rows.length + 1}`);
  });
  if (timing) {
    top.push(header("Booked in another month"));
    sub.push(header("Invoices"));
  }
  merges.push(`A${rows.length + 1}:A${rows.length + 2}`);
  rows.push(top, sub);
  const first = rows.length + 1;
  for (const m of months) {
    const r = rows.length + 1;
    const line: CellInput[] = [{ v: m.label, s: "text" }];
    heads.forEach(([k], i) => {
      const a = colName(1 + i * 3);
      const b = colName(2 + i * 3);
      const diff = m.ret[k] - m.books[k];
      line.push(money(m.ret[k]), money(m.books[k]), { v: rupees(diff), f: `${a}${r}-${b}${r}`, s: diff === 0 ? "good" : "warn" });
    });
    if (timing) line.push({ v: m.timing, s: "int" });
    rows.push(line);
  }
  const last = rows.length;
  const t = rows.length + 1;
  const sum = (c: number) => `SUM(${colName(c)}${first}:${colName(c)}${last})`;
  const totalLine: CellInput[] = [{ v: "Total", s: "totalLabel" }];
  heads.forEach(([k], i) => {
    const ret = months.reduce((n, m) => n + m.ret[k], 0);
    const books = months.reduce((n, m) => n + m.books[k], 0);
    totalLine.push(
      { v: rupees(ret), f: months.length ? sum(1 + i * 3) : undefined, s: "totalMoney" },
      { v: rupees(books), f: months.length ? sum(2 + i * 3) : undefined, s: "totalMoney" },
      { v: rupees(ret - books), f: `${colName(1 + i * 3)}${t}-${colName(2 + i * 3)}${t}`, s: "totalMoney" },
    );
  });
  if (timing) totalLine.push({ v: months.reduce((n, m) => n + m.timing, 0), f: months.length ? sum(1 + heads.length * 3) : undefined, s: "totalInt" });
  rows.push(totalLine);
  return { totalRow: t };
}

// ------------------------------------------------------------------ rows without GSTIN

function rowList(rows: CellInput[][], title: string, list: CleanRow[], monthHead: string, monthOf: (r: CleanRow) => string) {
  rows.push([], [{ v: `${title} (${list.length})`, s: "section" }]);
  rows.push([monthHead, "Where it is", "Invoice no.", "Date", "Party", "Place of supply", "Rate %", "Taxable value (₹)", "IGST (₹)", "CGST (₹)", "SGST / UTGST (₹)", "Cess (₹)"].map(header));
  const first = rows.length + 1;
  const sorted = [...list].sort((a, b) => monthOf(a).localeCompare(monthOf(b)) || (a.date ?? "").localeCompare(b.date ?? "") || a.srcRow - b.srcRow);
  for (const r of sorted) {
    rows.push([
      { v: monthOf(r), s: "text" },
      { v: `${r.source ? r.source + " " : ""}row ${r.srcRow}`, s: "text" },
      { v: r.invoiceNo, s: "text" },
      dateCell(r.date),
      { v: r.partyName, s: "text" },
      { v: r.pos, s: "text" },
      { v: r.rate === null ? "" : rateLabel(Math.round(Math.abs(r.rate) * 100) / 100), s: "textCenter" },
      money(r.taxable), money(r.igst), money(r.cgst), money(r.sgst), money(r.cess),
    ]);
  }
  if (!list.length) {
    rows.push([{ v: "Nothing here.", s: "note" }]);
    return;
  }
  const last = rows.length;
  const cell = (col: string, v: number): CellInput => ({ v: rupees(v), f: `SUM(${col}${first}:${col}${last})`, s: "totalMoney" });
  const S = (f: (r: CleanRow) => number) => list.reduce((n, r) => n + f(r), 0);
  rows.push([
    { v: "Total", s: "totalLabel" }, blank, blank, blank, blank, blank, blank,
    cell("H", S((r) => r.taxable)), cell("I", S((r) => r.igst)), cell("J", S((r) => r.cgst)), cell("K", S((r) => r.sgst)), cell("L", S((r) => r.cess)),
  ]);
}

// ------------------------------------------------------------------ the report

export function buildOutputReport(ctx: OutputReportContext): Uint8Array {
  const { result, returnInfo } = ctx;
  const { final, unregistered, totals } = result;
  const sheets: WSheet[] = [];
  const tol = `₹${inr(ctx.tolerance)}`;
  const head = new Set(result.headMismatch);
  const headNote = (p: Pair) => (head.has(p.id) ? " Tax head differs (IGST on one side, CGST/SGST on the other). Check the place of supply." : "");
  const multi = (d: Doc) => (d.srcRows.length > 1 ? ` Appears on ${d.srcRows.length} rows; the rows were added together.` : "");
  const rejectedNote = new Map<Doc, string>();
  for (const p of final.rejected) {
    rejectedNote.set(p.a, `Checked against books invoice ${p.b.invoiceNo} and marked as a different invoice.`);
    rejectedNote.set(p.b, `Checked against GSTR-1 invoice ${p.a.invoiceNo} and marked as a different invoice.`);
  }

  const matched = pairSheet(
    "Matched",
    `Same customer and invoice number, amounts within ${tol}. Small differences stay visible in the difference columns.`,
    final.matched,
    (p) => ((p.taxableDiff === 0 && p.taxDiff === 0 ? "" : "Small difference within the tolerance.") + headNote(p) + multi(p.a) + multi(p.b)).trim(),
    undefined,
    GSTR1_SIDE,
  );
  const differences = pairSheet(
    "Matched with differences",
    `Same customer and invoice number, but taxable value or tax differs by more than ${tol}.`,
    final.differences,
    (p) => `Taxable value differs by ₹${inr(p.taxableDiff)} and tax by ₹${inr(p.taxDiff)}. Check the invoice, the books entry and what was filed.` + headNote(p) + multi(p.a) + multi(p.b),
    undefined,
    GSTR1_SIDE,
  );
  const allPairs: Pair[] = [...final.matched, ...final.differences, ...final.manual, ...final.pending];
  const headPairs = allPairs.filter((p) => head.has(p.id));
  const headSheet: CellInput[][] = [
    [{ v: "Tax head differs", s: "title" }],
    [{ v: "One side shows IGST and the other CGST/SGST. These rows are also on the matched sheets; the figures are not counted twice.", s: "subtitle" }],
    [],
    ["GSTIN", "Party", "Invoice no.", "Date", "IGST GSTR-1 (₹)", "CGST GSTR-1 (₹)", "SGST GSTR-1 (₹)", "IGST books (₹)", "CGST books (₹)", "SGST books (₹)", "What to check"].map(header),
    ...headPairs.map((p): CellInput[] => [
      { v: p.a.gstin, s: "text" }, { v: p.a.partyName || p.b.partyName, s: "text" }, { v: p.a.invoiceNo, s: "text" }, dateCell(p.a.date),
      money(p.a.igst), money(p.a.cgst), money(p.a.sgst), money(p.b.igst), money(p.b.cgst), money(p.b.sgst),
      { v: "Check the place of supply. If GSTR-1 is wrong it needs an amendment; if the books are wrong, correct the entry.", s: "textWrap" },
    ]),
    ...(headPairs.length ? [] : [[{ v: "Nothing here.", s: "note" }] as CellInput[]]),
  ];
  const manual = pairSheet(
    "Manually confirmed",
    "Pairs the tool proposed and a person confirmed as the same invoice. The reason the tool proposed each pair is shown at the end.",
    final.manual,
    (p) => ((Math.abs(p.taxDiff) > ctx.tolerance ? `Amounts differ by ₹${inr(p.taxDiff)} tax. Check.` : "") + headNote(p)).trim(),
    {
      heads: ["Why the tool proposed it", "Staff remark", "Confirmed by", "Confirmed on"],
      cells: (p) => {
        const m = p as Reviewed;
        return [{ v: OUTPUT_REASON_TEXT[m.reason], s: "textWrap" }, { v: m.remark, s: "textWrap" }, { v: m.by, s: "text" }, { v: m.on, s: "text" }];
      },
    },
    GSTR1_SIDE,
  );
  const pending = pairSheet(
    "Pending review",
    "Pairs the tool proposed that nobody has decided yet. They are counted as pairs in the totals. Decide each one: same invoice or different.",
    final.pending,
    (p) => `${OUTPUT_REASON_TEXT[(p as Proposal).reason]}.${(p as Proposal).otherCandidates > 0 ? ` ${(p as Proposal).otherCandidates} other possible match(es).` : ""} Decide whether these are the same invoice.` + headNote(p),
    undefined,
    GSTR1_SIDE,
  );
  const only1 = docSheet(
    "Only in GSTR-1",
    "Filed in GSTR-1 but not found in the books.",
    final.only2b,
    true,
    (d) => ("Not in the books. Check whether it is booked under another number, in another period, cancelled, or not yet booked. " + (rejectedNote.get(d) ?? "") + multi(d)).trim(),
    GSTR1_SIDE,
  );
  const onlyBooks = docSheet(
    "Only in books",
    "In the books with a customer GSTIN but not found in GSTR-1.",
    final.onlyBooks,
    false,
    (d) =>
      ((d.tax === 0
        ? "No tax charged. Nil-rated and exempt sales are filed as totals in GSTR-1 table 8, which is not matched invoice by invoice. "
        : "Not in GSTR-1. Check whether it was left out, filed as a sale without GSTIN, or falls in a return not loaded here. ") +
        (rejectedNote.get(d) ?? "") + multi(d)).trim(),
    GSTR1_SIDE,
  );

  // ---- month-wise ----
  const monthRows: CellInput[][] = [
    [{ v: "Month-wise reconciliation", s: "title" }],
    [{ v: "GSTR-1 figures are in their return month. Books figures are in the month of the invoice date. All sales are included.", s: "subtitle" }],
    [],
  ];
  const monthMerges: string[] = [];
  const { totalRow } = monthTable(monthRows, monthMerges, result.months, HEADS, true);
  monthRows.push([], [{ v: "A difference in one month with an opposite difference in another is usually an invoice reported in a different month. The last column counts those the tool matched.", s: "note" }]);

  // ---- sales without GSTIN ----
  const unreg: CellInput[][] = [
    [{ v: "Sales without a customer GSTIN", s: "title" }],
    [{ v: "Compared in total, not invoice by invoice: unregistered customers and exports. GSTR-1 reports most of these only as totals.", s: "subtitle" }],
    [],
    [{ v: "By month", s: "section" }],
  ];
  const unregMerges: string[] = [];
  monthTable(unreg, unregMerges, unregistered.byMonth, [["taxable", "Taxable value"], ["tax", "Total tax"]], false);
  unreg.push([], [{ v: "By tax rate", s: "section" }]);
  unreg.push(["Rate", "Taxable GSTR-1 (₹)", "Taxable books (₹)", "Difference (₹)", "Tax GSTR-1 (₹)", "Tax books (₹)", "Difference (₹)"].map(header));
  for (const l of unregistered.byRate) {
    const r = unreg.length + 1;
    unreg.push([
      { v: l.label, s: "text" },
      money(l.ret.taxable), money(l.books.taxable), { v: rupees(l.ret.taxable - l.books.taxable), f: `B${r}-C${r}`, s: l.ret.taxable === l.books.taxable ? "good" : "warn" },
      money(l.ret.tax), money(l.books.tax), { v: rupees(l.ret.tax - l.books.tax), f: `E${r}-F${r}`, s: l.ret.tax === l.books.tax ? "good" : "warn" },
    ]);
  }
  if (!unregistered.byRate.length) unreg.push([{ v: "Nothing here.", s: "note" }]);
  const returnUnreg = returnInfo.rows.filter((r) => !r.gstin);
  const pairedRows = new Set(allPairs.flatMap((p) => p.b.srcRows).concat(final.onlyBooks.flatMap((d) => d.srcRows)));
  const bookUnreg = ctx.bookRows.filter((r) => !r.gstin && !pairedRows.has(r.srcRow));
  rowList(unreg, "GSTR-1 rows without a GSTIN", returnUnreg, "Return month", (r) => monthLabel(r.period));
  rowList(unreg, "Books rows without a GSTIN", bookUnreg, "Invoice month", (r) => monthLabel(r.date?.slice(0, 7) ?? ""));

  // ---- summary ----
  const rows: CellInput[][] = [];
  const merges: string[] = [];
  const push = (cells: CellInput[], merge?: "BE" | "CE" | "AE") => {
    rows.push(cells);
    const n = rows.length;
    if (merge) merges.push(`${merge[0]}${n}:${merge[1]}${n}`);
  };
  const info = (label: string, value: string) => push([{ v: label, s: "label" }, { v: value, s: "textWrap" }, blank, blank, blank], "BE");
  const section = (v: string) => {
    push([]);
    push([{ v, s: "section" }]);
  };
  const months = [...new Set(ctx.parts.map((p) => (p.month === "by-date" ? "by invoice date" : monthLabel(p.month))))];

  push([{ v: "Output Reconciliation: GSTR-1 vs Books", s: "title" }]);
  push([{ v: `${ctx.firmName}  ·  working paper for review`, s: "subtitle" }]);
  section("About this report");
  info("GSTR-1 files", [...new Set(ctx.parts.map((p) => p.fileName))].join(", "));
  info("Return months", months.join(", "));
  info("Sales register", `${ctx.books.name}  (sheet ${ctx.books.sheetName})`);
  info("State of the business", stateName(ctx.ownState));
  info("Prepared by", ctx.preparedBy);
  info("Prepared on", ctx.generatedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }));
  info("Tolerance", `${tol} on taxable value and on tax. Differences up to this are treated as rounding.`);
  info("Review status", final.pending.length === 0 ? "Review finished: every proposed pair has been decided." : `NOT FINISHED: ${final.pending.length} proposed pair(s) are still pending. Totals count them as pairs.`);

  section("Sales at a glance");
  push([header("Head"), header("GSTR-1 (₹)"), header("Books (₹)"), header("Difference (₹)"), header("")]);
  const glanceRow: Partial<Record<keyof Amounts, number>> = {};
  for (const [k, label] of HEADS) {
    const r = rows.length + 1;
    glanceRow[k] = r;
    const style = k === "tax" || k === "taxable" ? "totalMoney" : "money";
    const diff = totals.ret[k] - totals.books[k];
    push([
      { v: label, s: k === "tax" || k === "taxable" ? "totalLabel" : "label" },
      { v: rupees(totals.ret[k]), s: style },
      { v: rupees(totals.books[k]), s: style },
      { v: rupees(diff), f: `B${r}-C${r}`, s: style },
      blank,
    ]);
  }

  section("Why the two differ (GSTR-1 minus books)");
  push([header("Cause"), header("Taxable value (₹)"), header("Tax (₹)"), header("Entries"), header("Where to look")]);
  const causeStart = rows.length + 1;
  for (const c of result.causes) {
    push([{ v: c.label, s: "label" }, money(c.taxable), money(c.tax), { v: c.count, s: "int" }, { v: c.sheet, s: "text" }]);
  }
  const causeEnd = rows.length;
  const un = result.unexplained;
  const clean = un.taxable === 0 && un.tax === 0;
  push([
    { v: "Unexplained", s: "totalLabel" },
    { v: rupees(un.taxable), f: `ROUND(D${glanceRow.taxable}-SUM(B${causeStart}:B${causeEnd}),2)`, s: un.taxable === 0 ? "good" : "bad" },
    { v: rupees(un.tax), f: `ROUND(D${glanceRow.tax}-SUM(C${causeStart}:C${causeEnd}),2)`, s: un.tax === 0 ? "good" : "bad" },
    blank,
    { v: clean ? "Nothing is left unexplained." : "DOES NOT TIE. Do not use this report.", s: "text" },
  ]);

  section("What needs attention");
  push([header("Item"), header("Count"), header("What it means"), header(""), header("")], "CE");
  const item = (label: string, n: number, meaning: string, bad: "warn" | "bad" = "warn") =>
    push([{ v: label, s: "label" }, { v: n, s: n > 0 ? bad : "good" }, { v: meaning, s: "textWrap" }, blank, blank], "CE");
  item("Matched with differences", final.differences.length, "Same invoice, amounts differ beyond the tolerance.");
  item("Only in GSTR-1", final.only2b.length, "Filed, but no matching entry in the books.");
  item("Only in books", final.onlyBooks.length, "Registered-customer entries with no match in GSTR-1.");
  item("Tax head differs", result.headMismatch.length, "IGST on one side and CGST/SGST on the other.", "bad");
  item("Booked in another month", result.timing, "Matched invoices whose return month is not the invoice month in the books.");
  item("Pending review", final.pending.length, "Proposed pairs not decided yet.", "bad");

  section("Checks");
  push([header("Check"), header("Result"), header("What it means"), header(""), header("")], "CE");
  const chk = (label: string, ok: boolean, meaning: string, f?: string) =>
    push([{ v: label, s: "label" }, { v: ok ? "OK" : "DIFFERENCE", f, s: ok ? "good" : "bad" }, { v: meaning, s: "textWrap" }, blank, blank], "CE");
  chk("Every row of both files is counted once", result.tieOut.ok, "Invoice groups plus sales without GSTIN add up to the rows used.");
  chk("Months add up to the totals", result.tieOut.ok, "Month-wise taxable value and tax equal the overall figures.");
  const glanceTax = glanceRow.tax!;
  const monthTaxCol = colName(3 + (HEADS.length - 1) * 3);
  chk("Month-wise sheet equals this sheet", result.tieOut.ok, "The tax difference on the Month-wise sheet equals the difference above.", `IF(ROUND('Month-wise'!${monthTaxCol}${totalRow}-D${glanceTax},2)=0,"OK","DIFFERENCE")`);

  section("Sheets in this report");
  const guide: [string, string][] = [
    ["Month-wise", "GSTR-1 and books for each month, head by head."],
    ["Sales without GSTIN", "Unregistered and export sales compared by month and by rate."],
    ["Matched", "Invoices that agree."],
    ["Matched with differences", "Same invoice, amounts differ."],
    ["Tax head differs", "IGST against CGST/SGST."],
    ["Manually confirmed", "Near-matches a person confirmed, with name, date and remark."],
    ["Only in GSTR-1", "Filed, not in the books."],
    ["Only in books", "Booked with a GSTIN, not in GSTR-1."],
    ["Pending review", "Proposed pairs nobody has decided."],
    ["Data checks", "Problems found in each file and the settings used."],
  ];
  for (const [n, d] of guide) push([{ v: n, s: "label" }, { v: d, s: "textWrap" }, blank, blank, blank], "BE");
  push([]);
  push([{ v: "Prepared from the files named above. The tool matches exact invoices and proposes near-matches; a person decides the near-matches. GSTR-1 tax amounts are worked out from the rate and place of supply where the file has no tax columns. Amendment tables, advances and the exempt-supplies table are not included. This is a working paper for review, not a return.", s: "note" }], "AE");

  // ---- data checks ----
  const checks: CellInput[][] = [
    [{ v: "Data checks and settings", s: "title" }],
    [{ v: "What was found in each file and the settings behind the figures.", s: "subtitle" }],
    [],
    [{ v: "Settings used", s: "section" }],
    [{ v: "Tolerance", s: "label" }, { v: `${tol} on taxable value and on tax`, s: "text" }],
    [{ v: "State of the business", s: "label" }, { v: stateName(ctx.ownState), s: "text" }],
    [{ v: "Invoice numbers", s: "label" }, { v: "Compared after removing spaces, punctuation and leading zeros.", s: "text" }],
    [{ v: "GSTR-1 rows with tax worked out from the rate", s: "label" }, { v: returnInfo.derived, s: "int" }],
    [{ v: "Reverse charge rows (no tax counted for the seller)", s: "label" }, { v: returnInfo.reverseCharge, s: "int" }],
    [{ v: "Rows without payment of tax (SEZ or export)", s: "label" }, { v: returnInfo.withoutPayment, s: "int" }],
    [{ v: "Rows with no place of supply (shown as IGST)", s: "label" }, { v: returnInfo.headUnknown.length, s: "int" }],
    [{ v: "Books credit notes entered as positive figures, turned negative", s: "label" }, { v: ctx.bookRows.filter((r, i) => r.taxable !== ctx.books.prepared.rows[i]?.taxable).length, s: "int" }],
  ];
  for (const p of ctx.parts) {
    checks.push([], [{ v: `GSTR-1: ${p.fileName} · ${p.sheetName}`, s: "section" }]);
    checks.push([{ v: "Used as", s: "label" }, { v: SECTION_LABELS[p.section], s: "text" }]);
    checks.push([{ v: "Return month", s: "label" }, { v: p.month === "by-date" ? "Each invoice's date" : monthLabel(p.month), s: "text" }]);
    checks.push(...fileSettingsRows(p.prepared, p.sheetName, p.fileName, p.columnsUsed), [], ...fileCheckRows(p.prepared));
  }
  checks.push([], [{ v: "Sales register", s: "section" }]);
  checks.push(...fileSettingsRows(ctx.books.prepared, ctx.books.sheetName, ctx.books.name, ctx.books.columnsUsed), [], ...fileCheckRows(ctx.books.prepared));

  const freeze = { rows: 4, cols: 3 };
  sheets.push({ name: "Summary", rows, colWidths: [46, 20, 20, 20, 28], merges, hideGrid: true, tabColor: "F58220", landscape: false });
  sheets.push({ name: "Month-wise", rows: monthRows, colWidths: [14, ...Array(HEADS.length * 3).fill(15), 16], merges: monthMerges, freeze: { rows: 5, cols: 1 }, tabColor: "1F2A44" });
  sheets.push({ name: "Sales without GSTIN", rows: unreg, colWidths: [20, 34, 18, 16, 24, 18, 14, 16, 14, 14, 16, 12], merges: unregMerges, tabColor: "1F2A44" });
  sheets.push({ name: "Matched", rows: matched.rows, colWidths: matched.widths, freeze, tabColor: "2E8B57" });
  sheets.push({ name: "Matched with differences", rows: differences.rows, colWidths: differences.widths, freeze, tabColor: "D9A400" });
  sheets.push({ name: "Tax head differs", rows: headSheet, colWidths: [18, 26, 18, 12, 14, 14, 14, 14, 14, 14, 60], freeze, tabColor: "C0392B" });
  sheets.push({ name: "Manually confirmed", rows: manual.rows, colWidths: manual.widths, freeze, tabColor: "2E8B57" });
  sheets.push({ name: "Only in GSTR-1", rows: only1.rows, colWidths: only1.widths, freeze, tabColor: "C0392B" });
  sheets.push({ name: "Only in books", rows: onlyBooks.rows, colWidths: onlyBooks.widths, freeze, tabColor: "C0392B" });
  sheets.push({ name: "Pending review", rows: pending.rows, colWidths: pending.widths, freeze, tabColor: "D9A400" });
  sheets.push({ name: "Data checks", rows: checks, colWidths: [46, 50, 12, 60], tabColor: "8E98AB", landscape: false });

  return writeXlsx(sheets, { title: "Output Reconciliation", creator: ctx.preparedBy });
}

export type { ReturnRow };
