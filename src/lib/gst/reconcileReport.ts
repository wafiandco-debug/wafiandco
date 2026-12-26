import { formatIsoDate } from "./dates";
import { REASON_TEXT, type Doc, type FinalResult, type Pair, type Proposal, type Reviewed } from "./reconcile";
import { fileCheckRows, fileSettingsRows } from "./reportCommon";
import type { PreparedTable } from "./types";
import type { CellInput, WSheet } from "./writeXlsx";
import { isoToSerial, writeXlsx } from "./writeXlsx";

export interface ReportFile {
  name: string;
  sheetName: string;
  prepared: PreparedTable;
  columnsUsed: string[];
}

export interface ReconReportContext {
  firmName: string;
  preparedBy: string;
  generatedAt: Date;
  final: FinalResult;
  file2b: ReportFile;
  fileBooks: ReportFile;
  /** Whether the staff member has finished the review window (no pending pairs). */
  reviewFinished: boolean;
}

const rupees = (paise: number) => paise / 100;
const inr = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const blank: CellInput = { s: "text" };
const rowsText = (rows: number[]) => (rows.length > 6 ? rows.slice(0, 6).join(", ") + ` … (${rows.length} rows)` : rows.join(", "));
const dateCell = (iso: string | null): CellInput => (iso ? { v: isoToSerial(iso), s: "date" } : { v: "", s: "textCenter" });

export function reconReportFileName(final: FinalResult): string {
  const keys = final.months.map((m) => m.key).filter((k) => k !== "undated");
  const fmt = (k: string) => {
    const [y, m] = k.split("-");
    return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1] + y;
  };
  if (keys.length === 0) return "Input_Reconciliation.xlsx";
  return keys.length === 1 ? `Input_Reconciliation_${fmt(keys[0])}.xlsx` : `Input_Reconciliation_${fmt(keys[0])}-${fmt(keys[keys.length - 1])}.xlsx`;
}

// ------------------------------------------------------------------ sheets

interface PairNote {
  (p: Pair): string;
}

/** How the return side is named, and what its extra column shows. */
export interface ReturnSide {
  name: string;
  columnHead: string;
  columnValue: (d: Doc) => string;
}

const GSTR2B_SIDE: ReturnSide = { name: "GSTR-2B", columnHead: "ITC status in GSTR-2B", columnValue: (d) => d.itc };
const refsText = (d: Doc) => (d.srcRefs ? (d.srcRefs.length > 4 ? d.srcRefs.slice(0, 4).join("; ") + ` … (${d.srcRefs.length} rows)` : d.srcRefs.join("; ")) : rowsText(d.srcRows));

export function pairSheet(
  title: string,
  subtitle: string,
  pairs: Pair[],
  note: PairNote,
  extra?: { heads: string[]; cells: (p: Pair) => CellInput[] },
  side: ReturnSide = GSTR2B_SIDE,
): { rows: CellInput[][]; widths: number[] } {
  const heads = [
    "GSTIN", "Party", `Invoice no. (${side.name})`, "Invoice no. (books)", `Date (${side.name})`, "Date (books)",
    `Taxable ${side.name} (₹)`, "Taxable books (₹)", "Taxable difference (₹)", `Tax ${side.name} (₹)`, "Tax books (₹)", "Tax difference (₹)",
    side.columnHead, `Rows in ${side.name} file`, "Rows in books file", "What to check",
    ...(extra?.heads ?? []),
  ];
  const rows: CellInput[][] = [[{ v: title, s: "title" }], [{ v: subtitle, s: "subtitle" }], [], heads.map((h) => ({ v: h, s: "header" as const }))];
  const first = rows.length + 1;
  for (const p of pairs) {
    const r = rows.length + 1;
    rows.push([
      { v: p.a.gstin, s: "text" },
      { v: p.a.partyName || p.b.partyName, s: "text" },
      { v: p.a.invoiceNo, s: "text" },
      { v: p.b.invoiceNo, s: "text" },
      dateCell(p.a.date),
      dateCell(p.b.date),
      { v: rupees(p.a.taxable), s: "money" },
      { v: rupees(p.b.taxable), s: "money" },
      { v: rupees(p.taxableDiff), f: `G${r}-H${r}`, s: "money" },
      { v: rupees(p.a.tax), s: "money" },
      { v: rupees(p.b.tax), s: "money" },
      { v: rupees(p.taxDiff), f: `J${r}-K${r}`, s: "money" },
      { v: side.columnValue(p.a), s: "textCenter" },
      { v: refsText(p.a), s: "text" },
      { v: refsText(p.b), s: "text" },
      { v: note(p), s: "textWrap" },
      ...(extra?.cells(p) ?? []),
    ]);
  }
  if (pairs.length === 0) rows.push([{ v: "Nothing here.", s: "note" }]);
  else {
    const last = rows.length;
    const t = rows.length + 1;
    const sum = (c: string) => `SUM(${c}${first}:${c}${last})`;
    const S = (p: (x: Pair) => number) => pairs.reduce((n, x) => n + p(x), 0);
    rows.push([
      { v: `Total (${pairs.length})`, s: "totalLabel" }, blank, blank, blank, blank, blank,
      { v: rupees(S((p) => p.a.taxable)), f: sum("G"), s: "totalMoney" },
      { v: rupees(S((p) => p.b.taxable)), f: sum("H"), s: "totalMoney" },
      { v: rupees(S((p) => p.taxableDiff)), f: sum("I"), s: "totalMoney" },
      { v: rupees(S((p) => p.a.tax)), f: sum("J"), s: "totalMoney" },
      { v: rupees(S((p) => p.b.tax)), f: sum("K"), s: "totalMoney" },
      { v: rupees(S((p) => p.taxDiff)), f: sum("L"), s: "totalMoney" },
    ]);
    void t;
  }
  return { rows, widths: [18, 26, 18, 18, 12, 12, 16, 16, 16, 14, 14, 14, 12, 16, 16, 52, 40, 36, 18, 14] };
}

export function docSheet(
  title: string,
  subtitle: string,
  docs: Doc[],
  showItc: boolean,
  note: (d: Doc) => string,
  side: ReturnSide = GSTR2B_SIDE,
): { rows: CellInput[][]; widths: number[] } {
  const heads = ["GSTIN", "Party", "Invoice no.", "Date", "Taxable value (₹)", "IGST (₹)", "CGST (₹)", "SGST / UTGST (₹)", "Cess (₹)", "Total tax (₹)", showItc ? side.columnHead : "", "Rows in file", "What to check"];
  const rows: CellInput[][] = [[{ v: title, s: "title" }], [{ v: subtitle, s: "subtitle" }], [], heads.map((h) => ({ v: h, s: "header" as const }))];
  const first = rows.length + 1;
  const sorted = [...docs].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.gstin.localeCompare(b.gstin) || a.invoiceKey.localeCompare(b.invoiceKey));
  for (const d of sorted) {
    const r = rows.length + 1;
    rows.push([
      { v: d.gstin, s: "text" }, { v: d.partyName, s: "text" }, { v: d.invoiceNo, s: "text" }, dateCell(d.date),
      { v: rupees(d.taxable), s: "money" }, { v: rupees(d.igst), s: "money" }, { v: rupees(d.cgst), s: "money" },
      { v: rupees(d.sgst), s: "money" }, { v: rupees(d.cess), s: "money" },
      { v: rupees(d.tax), f: `SUM(F${r}:I${r})`, s: "money" },
      { v: showItc ? side.columnValue(d) : "", s: "textCenter" }, { v: refsText(d), s: "text" }, { v: note(d), s: "textWrap" },
    ]);
  }
  if (docs.length === 0) rows.push([{ v: "Nothing here.", s: "note" }]);
  else {
    const last = rows.length;
    const sum = (c: string) => `SUM(${c}${first}:${c}${last})`;
    const S = (f: (d: Doc) => number) => docs.reduce((n, d) => n + f(d), 0);
    rows.push([
      { v: `Total (${docs.length})`, s: "totalLabel" }, blank, blank, blank,
      { v: rupees(S((d) => d.taxable)), f: sum("E"), s: "totalMoney" },
      { v: rupees(S((d) => d.igst)), f: sum("F"), s: "totalMoney" },
      { v: rupees(S((d) => d.cgst)), f: sum("G"), s: "totalMoney" },
      { v: rupees(S((d) => d.sgst)), f: sum("H"), s: "totalMoney" },
      { v: rupees(S((d) => d.cess)), f: sum("I"), s: "totalMoney" },
      { v: rupees(S((d) => d.tax)), f: sum("J"), s: "totalMoney" },
    ]);
  }
  return { rows, widths: [18, 26, 18, 12, 16, 14, 14, 16, 12, 16, 14, 16, 60] };
}

// ------------------------------------------------------------------ the report

export function buildReconReport(ctx: ReconReportContext): Uint8Array {
  const { final } = ctx;
  const sheets: WSheet[] = [];
  const tol = `₹${inr(final.tolerance)}`;
  const rejectedNote = new Map<Doc, string>();
  for (const p of final.rejected) {
    rejectedNote.set(p.a, `Checked against books invoice ${p.b.invoiceNo} and marked as a different invoice.`);
    rejectedNote.set(p.b, `Checked against GSTR-2B invoice ${p.a.invoiceNo} and marked as a different invoice.`);
  }
  const multi = (d: Doc) => (d.srcRows.length > 1 ? ` Appears on ${d.srcRows.length} rows in the file; the rows were added together.` : "");

  // ---- detail sheets ----
  const matched = pairSheet(
    "Matched",
    `Same supplier and invoice number, amounts within ${tol}. Small differences are kept visible in the difference columns.`,
    final.matched,
    (p) => (p.taxableDiff === 0 && p.taxDiff === 0 ? "" : "Small difference within the tolerance." ) + multi(p.a) + multi(p.b),
  );
  const differences = pairSheet(
    "Matched with differences",
    `Same supplier and invoice number, but taxable value or tax differs by more than ${tol}.`,
    final.differences,
    (p) => `Taxable value differs by ₹${inr(p.taxableDiff)} and tax by ₹${inr(p.taxDiff)}. Check the invoice against the books entry.` + multi(p.a) + multi(p.b),
  );
  const manual = pairSheet(
    "Manually confirmed",
    "Pairs the tool proposed and a person confirmed as the same invoice. The reason the tool proposed each pair is shown at the end.",
    final.manual,
    (p) => (Math.abs(p.taxDiff) > final.tolerance ? `Amounts differ by ₹${inr(p.taxDiff)} tax. Check.` : ""),
    {
      heads: ["Why the tool proposed it", "Staff remark", "Confirmed by", "Confirmed on"],
      cells: (p) => {
        const m = p as Reviewed;
        return [{ v: REASON_TEXT[m.reason], s: "textWrap" }, { v: m.remark, s: "textWrap" }, { v: m.by, s: "text" }, { v: m.on, s: "text" }];
      },
    },
  );
  const pending = pairSheet(
    "Pending review",
    "Pairs the tool proposed that nobody has decided yet. They are counted as pairs in the totals. Decide each one: same invoice or different.",
    final.pending,
    (p) => `${REASON_TEXT[(p as Proposal).reason]}.${(p as Proposal).otherCandidates > 0 ? ` ${(p as Proposal).otherCandidates} other possible match(es).` : ""} Decide whether these are the same invoice.`,
  );
  const only2b = docSheet(
    "Only in GSTR-2B",
    "In GSTR-2B but not found in the books.",
    final.only2b,
    true,
    (d) =>
      (/^\s*(n|no|not)\b/i.test(d.itc) ? "GSTR-2B shows ITC as not available. Check eligibility before booking. " : "Not in the books. Check whether it is booked under another name, in another period, or not yet booked. ") +
      (rejectedNote.get(d) ?? "") + multi(d),
  );
  const onlyBooks = docSheet(
    "Only in books",
    "In the books but not found in GSTR-2B.",
    final.onlyBooks,
    false,
    (d) => "Not in GSTR-2B. Check with the supplier whether it was filed, or which period it will appear in. " + (rejectedNote.get(d) ?? "") + multi(d),
  );

  // ---- month-wise ----
  const mHeads = ["Month", "Invoices in GSTR-2B", "ITC per GSTR-2B (₹)", "Invoices in books", "ITC per books (₹)", "Difference (₹)", "Only in GSTR-2B (₹)", "Only in books (₹)", "Differences on matched or pending invoices (₹)", "Pairs pending review", "Books dated in a different month"];
  const monthRows: CellInput[][] = [
    [{ v: "Month-wise reconciliation", s: "title" }],
    [{ v: "Each invoice is placed in the month of its GSTR-2B date. Invoices only in the books go in the month of the books date.", s: "subtitle" }],
    [],
    mHeads.map((h) => ({ v: h, s: "header" as const })),
  ];
  const mFirst = monthRows.length + 1;
  final.months.forEach((m) => {
    const r = monthRows.length + 1;
    monthRows.push([
      { v: m.label, s: "text" }, { v: m.docs2b, s: "int" }, { v: rupees(m.tax2b), s: "money" }, { v: m.docsBooks, s: "int" },
      { v: rupees(m.taxBooks), s: "money" }, { v: rupees(m.diff), f: `C${r}-E${r}`, s: m.diff === 0 ? "good" : "warn" },
      { v: rupees(m.only2b), s: "money" }, { v: rupees(m.onlyBooks), s: "money" }, { v: rupees(m.pairDiff), s: "money" },
      { v: m.pending, s: "int" }, { v: m.timing, s: "int" },
    ]);
  });
  const mLast = monthRows.length;
  const mt = monthRows.length + 1;
  const msum = (c: string) => `SUM(${c}${mFirst}:${c}${mLast})`;
  const MS = (f: (m: (typeof final.months)[number]) => number) => final.months.reduce((n, m) => n + f(m), 0);
  monthRows.push([
    { v: "Total", s: "totalLabel" }, { v: MS((m) => m.docs2b), f: msum("B"), s: "totalInt" }, { v: rupees(MS((m) => m.tax2b)), f: msum("C"), s: "totalMoney" },
    { v: MS((m) => m.docsBooks), f: msum("D"), s: "totalInt" }, { v: rupees(MS((m) => m.taxBooks)), f: msum("E"), s: "totalMoney" },
    { v: rupees(MS((m) => m.diff)), f: `C${mt}-E${mt}`, s: "totalMoney" }, { v: rupees(MS((m) => m.only2b)), f: msum("G"), s: "totalMoney" },
    { v: rupees(MS((m) => m.onlyBooks)), f: msum("H"), s: "totalMoney" }, { v: rupees(MS((m) => m.pairDiff)), f: msum("I"), s: "totalMoney" },
    { v: MS((m) => m.pending), f: msum("J"), s: "totalInt" }, { v: MS((m) => m.timing), f: msum("K"), s: "totalInt" },
  ]);
  monthRows.push([]);
  monthRows.push([{ v: "Difference = Only in GSTR-2B + Only in books (negative) + Differences on matched or pending invoices. The check on the Summary sheet confirms this adds up.", s: "note" }]);

  // ---- summary ----
  const t = final.totals;
  const e = final.explanation;
  const rows: CellInput[][] = [];
  const merges: string[] = [];
  const push = (cells: CellInput[], merge?: "BD" | "CD" | "AD") => {
    rows.push(cells);
    const n = rows.length;
    if (merge === "BD") merges.push(`B${n}:D${n}`);
    if (merge === "CD") merges.push(`C${n}:D${n}`);
    if (merge === "AD") merges.push(`A${n}:D${n}`);
  };
  const info = (label: string, value: string) => push([{ v: label, s: "label" }, { v: value, s: "text" }, blank, blank], "BD");
  const head = (a: string, b: string, c: string) => push([{ v: a, s: "header" }, { v: b, s: "header" }, { v: c, s: "header" }, { s: "header" }], "CD");

  push([{ v: "Input Reconciliation: GSTR-2B vs Books", s: "title" }]);
  push([{ v: `${ctx.firmName}  ·  working paper for review`, s: "subtitle" }]);
  push([]);
  push([{ v: "About this report", s: "section" }]);
  info("GSTR-2B file", `${ctx.file2b.name}  (sheet ${ctx.file2b.sheetName})`);
  info("Purchase register", `${ctx.fileBooks.name}  (sheet ${ctx.fileBooks.sheetName})`);
  info("Prepared by", ctx.preparedBy);
  info("Prepared on", ctx.generatedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }));
  info("Tolerance", `${tol} on taxable value and on tax. Differences up to this are treated as rounding.`);
  info("Review status", ctx.reviewFinished ? "Review finished: every proposed pair has been decided." : `NOT FINISHED: ${final.counts.pending} proposed pair(s) are still pending. Totals count them as pairs.`);
  push([]);
  push([{ v: "ITC at a glance", s: "section" }]);
  head("", "Amount (₹)", "Invoices");
  const glance = (label: string, paise: number, docs: number, total = false) =>
    push([{ v: label, s: total ? "totalLabel" : "label" }, { v: rupees(paise), s: total ? "totalMoney" : "money" }, { v: docs, s: total ? "totalInt" : "int" }, blank], undefined);
  glance("ITC per GSTR-2B", t.tax2b, t.docs2b);
  glance("ITC per books", t.taxBooks, t.docsBooks);
  const diffRow = rows.length + 1;
  push([{ v: "Difference (GSTR-2B minus books)", s: "totalLabel" }, { v: rupees(t.tax2b - t.taxBooks), f: `B${diffRow - 2}-B${diffRow - 1}`, s: "totalMoney" }, blank, blank]);
  if (t.itcNotAvailable.docs > 0) {
    push([{ v: "Of GSTR-2B: marked ITC not available", s: "label" }, { v: rupees(t.itcNotAvailable.tax), s: "money" }, { v: t.itcNotAvailable.docs, s: "int" }, blank]);
  }
  push([]);
  push([{ v: "Why the two differ", s: "section" }]);
  head("Cause", "Effect on the difference (₹)", "Where to look");
  const causeStart = rows.length + 1;
  const cause = (label: string, paise: number, where: string) =>
    push([{ v: label, s: "label" }, { v: rupees(paise), s: "money" }, { v: where, s: "text" }, blank], "CD");
  cause(`In GSTR-2B, not in books (${final.counts.only2b})`, e.only2b, "Sheet: Only in GSTR-2B");
  cause(`In books, not in GSTR-2B (${final.counts.onlyBooks})`, e.onlyBooks, "Sheet: Only in books");
  cause(`Same invoice, amounts differ (${final.counts.differences})`, e.differences, "Sheet: Matched with differences");
  cause(`Proposed pairs not yet decided (${final.counts.pending})`, e.pending, "Sheet: Pending review");
  cause(`Pairs confirmed by a person (${final.counts.manual})`, e.manual, "Sheet: Manually confirmed");
  cause(`Small differences within the tolerance (${final.counts.auto})`, e.withinTolerance, "Sheet: Matched");
  const causeEnd = rows.length;
  const unRow = rows.length + 1;
  push([
    { v: "Unexplained", s: "totalLabel" },
    { v: rupees(e.unexplained), f: `ROUND(B${diffRow}-SUM(B${causeStart}:B${causeEnd}),2)`, s: e.unexplained === 0 ? "good" : "bad" },
    { v: e.unexplained === 0 ? "Nothing is left unexplained." : "DOES NOT TIE. Do not use this report.", s: "text" },
    blank,
  ], "CD");
  void unRow;
  push([]);
  push([{ v: "How the invoices were matched", s: "section" }]);
  head("Result", "Invoices", "What it means");
  const res = (label: string, n: number, meaning: string, style: "good" | "warn" | "bad" | "text" = "text") =>
    push([{ v: label, s: "label" }, { v: n, s: style === "text" ? "int" : style }, { v: meaning, s: "textWrap" }, blank], "CD");
  res("Matched by the tool", final.counts.auto, "Same supplier and invoice number, amounts within the tolerance.", "good");
  res("Matched with differences", final.counts.differences, "Same invoice, amounts differ beyond the tolerance.", final.counts.differences > 0 ? "warn" : "good");
  res("Confirmed by a person", final.counts.manual, "Proposed by the tool and confirmed in the review window. Name and date are on the Manually confirmed sheet.", "text");
  res("Pending review", final.counts.pending, "Proposed but not decided yet.", final.counts.pending > 0 ? "bad" : "good");
  res("Only in GSTR-2B", final.counts.only2b, "No matching entry in the books.", final.counts.only2b > 0 ? "warn" : "good");
  res("Only in books", final.counts.onlyBooks, "No matching entry in GSTR-2B.", final.counts.onlyBooks > 0 ? "warn" : "good");
  if (final.multiRow.length > 0) res("Invoices on more than one row", final.multiRow.length, "Rows of the same invoice were added together. The affected rows are marked on the detail sheets.", "warn");
  push([]);
  push([{ v: "Checks", s: "section" }]);
  head("Check", "Result", "What it means");
  const chk = (label: string, ok: boolean, meaning: string) =>
    push([{ v: label, s: "label" }, { v: ok ? "OK" : "DIFFERENCE", s: ok ? "good" : "bad" }, { v: meaning, s: "textWrap" }, blank], "CD");
  chk("Every invoice is in exactly one group", final.tieOut.ok, "GSTR-2B and books documents each add up to the groups above.");
  chk("Month-wise totals equal the overall totals", final.tieOut.ok, "Months add up to the same ITC and the same difference.");
  push([
    { v: "Month-wise sheet equals this sheet", s: "label" },
    { v: "OK", f: `IF(ROUND('Month-wise'!F${mt}-B${diffRow},2)=0,"OK","DIFFERENCE")`, s: final.tieOut.ok ? "good" : "bad" },
    { v: "The difference on the Month-wise sheet must equal the difference above.", s: "textWrap" },
    blank,
  ], "CD");
  const dc = (f: ReportFile) => f.prepared.counts.must + f.prepared.counts.review;
  push([
    { v: "Data check of both files", s: "label" },
    { v: dc(ctx.file2b) + dc(ctx.fileBooks) > 0 ? `${dc(ctx.file2b) + dc(ctx.fileBooks)} to review` : "Clean", s: dc(ctx.file2b) + dc(ctx.fileBooks) > 0 ? "warn" : "good" },
    { v: "Problems found in the files before matching are listed on the Data checks sheet.", s: "textWrap" },
    blank,
  ], "CD");
  push([]);
  push([{ v: "Sheets in this report", s: "section" }]);
  const guide: [string, string][] = [
    ["Month-wise", "ITC per GSTR-2B and per books for each month, with the difference and its causes."],
    ["Matched", "Invoices that agree."],
    ["Matched with differences", "Same invoice, amounts differ."],
    ["Manually confirmed", "Near-matches a person confirmed, with name, date and remark."],
    ["Only in GSTR-2B", "In GSTR-2B, not in the books."],
    ["Only in books", "In the books, not in GSTR-2B."],
    ["Pending review", "Proposed pairs nobody has decided."],
    ["Data checks", "Problems found in each file, changes made, and the settings used."],
  ];
  for (const [n, d] of guide) push([{ v: n, s: "label" }, { v: d, s: "textWrap" }, blank, blank], "BD");
  push([]);
  push([{ v: "Prepared from the files named above. The totals are formulas: click a figure to see how it is built. The tool matches exact invoices and proposes near-matches; a person decides the near-matches. ITC availability is shown as reported in GSTR-2B and is not decided by this tool. This is a working paper for review, not a return.", s: "note" }], "AD");

  sheets.push({ name: "Summary", rows, colWidths: [42, 26, 34, 30], merges, hideGrid: true, tabColor: "F58220", landscape: false });
  sheets.push({ name: "Month-wise", rows: monthRows, colWidths: [14, 12, 18, 12, 18, 16, 18, 16, 22, 14, 16], freeze: { rows: 4 }, tabColor: "1F2A44" });
  sheets.push({ name: "Matched", rows: matched.rows, colWidths: matched.widths, freeze: { rows: 4, cols: 3 }, tabColor: "2E8B57" });
  sheets.push({ name: "Matched with differences", rows: differences.rows, colWidths: differences.widths, freeze: { rows: 4, cols: 3 }, tabColor: "D9A400" });
  sheets.push({ name: "Manually confirmed", rows: manual.rows, colWidths: manual.widths, freeze: { rows: 4, cols: 3 }, tabColor: "2E8B57" });
  sheets.push({ name: "Only in GSTR-2B", rows: only2b.rows, colWidths: only2b.widths, freeze: { rows: 4, cols: 3 }, tabColor: "C0392B" });
  sheets.push({ name: "Only in books", rows: onlyBooks.rows, colWidths: onlyBooks.widths, freeze: { rows: 4, cols: 3 }, tabColor: "C0392B" });
  sheets.push({ name: "Pending review", rows: pending.rows, colWidths: pending.widths, freeze: { rows: 4, cols: 3 }, tabColor: "D9A400" });

  // ---- data checks: settings, then each file ----
  const checks: CellInput[][] = [
    [{ v: "Data checks and settings", s: "title" }],
    [{ v: "What was found in each file, what was changed, and the settings behind the figures.", s: "subtitle" }],
    [],
    [{ v: "Settings used", s: "section" }],
    [{ v: "Tolerance", s: "label" }, { v: `${tol} on taxable value and on tax`, s: "text" }],
    [{ v: "Month is taken from", s: "label" }, { v: "Invoice date (GSTR-2B date for matched invoices)", s: "text" }],
    [{ v: "Invoice numbers", s: "label" }, { v: "Compared after removing spaces, punctuation and leading zeros, so INV-0045 and INV/45 are the same.", s: "text" }],
    [{ v: "GSTR-2B credit notes", s: "label" }, { v: "Shown as negative so they compare with credit notes in the books.", s: "text" }],
    [],
    [{ v: "GSTR-2B file", s: "section" }],
    ...fileSettingsRows(ctx.file2b.prepared, ctx.file2b.sheetName, ctx.file2b.name, ctx.file2b.columnsUsed),
    [],
    ...fileCheckRows(ctx.file2b.prepared),
    [],
    [],
    [{ v: "Purchase register", s: "section" }],
    ...fileSettingsRows(ctx.fileBooks.prepared, ctx.fileBooks.sheetName, ctx.fileBooks.name, ctx.fileBooks.columnsUsed),
    [],
    ...fileCheckRows(ctx.fileBooks.prepared),
  ];
  sheets.push({ name: "Data checks", rows: checks, colWidths: [40, 50, 12, 60], tabColor: "8E98AB", landscape: false });

  void formatIsoDate;
  return writeXlsx(sheets, { title: "Input Reconciliation", creator: ctx.preparedBy });
}
