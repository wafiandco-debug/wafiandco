// Tests for the GST tool engine (src/lib/gst). Builds dummy Excel files with
// the problems real exports have, then checks the engine copes.
// Run:  npm run test:gst
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { parseDate } from "../src/lib/gst/dates";
import { checkGstin, checksumChar, cleanGstin } from "../src/lib/gst/gstin";
import { invoiceKey } from "../src/lib/gst/invoice";
import { guessMapping, missingColumns } from "../src/lib/gst/mapping";
import { parseAmount } from "../src/lib/gst/numbers";
import { prepareTable } from "../src/lib/gst/prepare";
import { readWorkbookBytes, readXlsx, UnsupportedFileError } from "../src/lib/gst/readWorkbook";
import { rankSheets } from "../src/lib/gst/table";
import { buildRateSummary, snapRate } from "../src/lib/gst/rateSummary";
import { buildRateSummaryReport } from "../src/lib/gst/rateSummaryReport";
import { stateCodeFromText } from "../src/lib/gst/states";
import { buildReconReport, reconReportFileName } from "../src/lib/gst/reconcileReport";
import { buildDocs, diffChars, finalize, levenshtein, numberCore, reconcile, type Decision } from "../src/lib/gst/reconcile";
import { isoToSerial, writeXlsx } from "../src/lib/gst/writeXlsx";
import { buildBookRows, buildReturnRows, finalizeOutput, guessReturnMonth, prepareGstr1Sheet, readGstr1Sheets, reconcileOutput, type Gstr1Part, type ReturnRow } from "../src/lib/gst/outputRecon";
import { buildOutputReport, outputReportFileName } from "../src/lib/gst/outputReconReport";
import type { CleanRow, FileKind, PreparedTable, RawWorkbook } from "../src/lib/gst/types";

let failures = 0;
let passes = 0;
function ok(cond: boolean, msg: string) {
  if (cond) passes++;
  else {
    failures++;
    console.log("FAIL  " + msg);
  }
}
function eq<T>(actual: T, expected: T, msg: string) {
  ok(JSON.stringify(actual) === JSON.stringify(expected), `${msg}  (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
}

// ---------- a tiny .xlsx writer, only for these tests ----------
type Cell = string | number | Date | null | { rich: string } | { inline: string };
interface SheetSpec {
  name: string;
  rows: Cell[][];
  merges?: string[];
  hidden?: boolean;
}
const colName = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const serial = (d: Date) => (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(1899, 11, 30)) / 86400000;

function buildXlsx(sheets: SheetSpec[]): Uint8Array {
  const shared: string[] = [];
  const sstIndex = (s: string) => {
    const i = shared.indexOf(s);
    if (i >= 0) return i;
    shared.push(s);
    return shared.length - 1;
  };
  const sheetXml = sheets.map((sh) => {
    let rowsXml = "";
    sh.rows.forEach((row, r) => {
      let cells = "";
      row.forEach((v, c) => {
        if (v === null) return;
        const ref = colName(c) + (r + 1);
        if (v instanceof Date) cells += `<c r="${ref}" s="1"><v>${serial(v)}</v></c>`;
        else if (typeof v === "number") cells += `<c r="${ref}"><v>${v}</v></c>`;
        else if (typeof v === "string") cells += `<c r="${ref}" t="s"><v>${sstIndex(v)}</v></c>`;
        else if ("inline" in v) cells += `<c r="${ref}" t="inlineStr"><is><t>${esc(v.inline)}</t></is></c>`;
        else cells += `<c r="${ref}" t="s"><v>${sstIndex(v.rich)}</v></c>`;
      });
      rowsXml += `<row r="${r + 1}">${cells}</row>`;
    });
    const merges = sh.merges?.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "";
    return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData>${merges}</worksheet>`;
  });
  const sst = `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${shared
    .map((s) => (s.startsWith("\u0001") ? `<si><r><t>${esc(s.slice(1, 4))}</t></r><r><t>${esc(s.slice(4))}</t></r></si>` : `<si><t xml:space="preserve">${esc(s)}</t></si>`))
    .join("")}</sst>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mmm\\-yyyy"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>`;
  const wb = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
    .map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ""} r:id="rId${i + 1}"/>`)
    .join("")}</sheets></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
    .map((_, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join("")}</Relationships>`;
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`),
    "xl/workbook.xml": strToU8(wb),
    "xl/_rels/workbook.xml.rels": strToU8(rels),
    "xl/styles.xml": strToU8(styles),
    "xl/sharedStrings.xml": strToU8(sst),
  };
  sheetXml.forEach((x, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(x)));
  return zipSync(files);
}

function gstin(base14: string): string {
  return base14 + checksumChar(base14);
}
const D = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const A = gstin("32AABCT1234F1Z"); // Kerala supplier
const B = gstin("29AAACB5678K1Z"); // Karnataka supplier
const C = gstin("33AAAFC9999P1Z");

function prep(wb: RawWorkbook, kind: FileKind, fy?: number): { prepared: PreparedTable; mapping: ReturnType<typeof guessMapping>; table: NonNullable<ReturnType<typeof rankSheets>[number]["table"]> } {
  const ranked = rankSheets(wb, kind);
  const best = ranked[0];
  const mapping = guessMapping(best.table.headers);
  return { prepared: prepareTable(best.sheet, best.table, mapping, { kind, financialYear: fy }), mapping, table: best.table };
}
const codes = (p: PreparedTable) => p.issues.map((g) => g.code);
const rowsOf = (p: PreparedTable, code: string) => p.issues.find((g) => g.code === code)?.rows.map((r) => r.row) ?? [];

// ======================= unit tests =======================
console.log("== amounts ==");
eq(parseAmount(1234.5).paise, 123450, "plain number");
eq(parseAmount("1,23,456.50").paise, 12345650, "Indian grouping text");
eq(parseAmount("(2,500.00)").paise, -250000, "brackets mean negative");
eq(parseAmount("₹ 1,000").paise, 100000, "rupee sign");
eq(parseAmount("1,000.00 Dr").drCr, "Dr", "Dr marker noticed");
eq(parseAmount("-").paise, 0, "dash is zero");
eq(parseAmount("").status, "blank", "empty is blank");
eq(parseAmount("abc").status, "text", "words are not numbers");
eq(parseAmount("0.005").paise, 1, "rounds half up without float error");
eq(parseAmount(1.005).paise, 101, "1.005 rounds to 1.01");
eq(parseAmount("12.345").paise, 1235, "three decimals round up");

console.log("== dates ==");
eq(parseDate("15-04-2025").iso, "2025-04-15", "dd-mm-yyyy");
eq(parseDate("5/4/25").iso, "2025-04-05", "d/m/yy read as day first");
eq(parseDate("1-Apr-2025").iso, "2025-04-01", "d-Mon-yyyy");
eq(parseDate("2025-04-15").iso, "2025-04-15", "ISO");
eq(parseDate("15-04-2025 10:30").iso, "2025-04-15", "time of day dropped");
eq(parseDate("31-04-2025").status, "bad", "31 April is not a date");
eq(parseDate("30-02-2025").status, "bad", "30 February is not a date");
eq(parseDate(45758).iso, "2025-04-11", "Excel serial");
eq(parseDate("hello").status, "bad", "text is not a date");
eq(parseDate(D(2025, 4, 15)).iso, "2025-04-15", "date object");

console.log("== GSTIN and invoice numbers ==");
eq(checkGstin("27AAPFU0939F1ZV"), "valid", "published sample GSTIN passes the checksum");
eq(checkGstin("27AAPFU0939F1ZX"), "bad-checksum", "one wrong character fails");
eq(checkGstin(A), "valid", "generated test GSTIN valid");
eq(checkGstin("27AAPFU0939F1Z"), "bad-format", "14 characters is wrong");
eq(checkGstin(gstin("50AAPFU0939F1Z")), "bad-state", "state code 50 is not valid");
eq(cleanGstin(" 32aabct 1234-f1zx "), "32AABCT1234F1ZX", "case, spaces and dashes removed");
eq(invoiceKey("INV-0045"), "INV45", "dash and leading zero");
eq(invoiceKey("inv/45"), "INV45", "slash and case");
eq(invoiceKey("2025/26/0007"), "2025267", "each number part loses its padding");
eq(invoiceKey("A001"), "A1", "padding inside the number");
eq(invoiceKey("100"), "100", "trailing zeros kept");

// ======================= GSTR-2B shaped file =======================
console.log("== GSTR-2B shaped file (two-level merged header, text amounts, mixed dates) ==");
const hdr1: Cell[] = ["GSTIN of supplier", "Trade/Legal name", "Invoice details", null, null, null, "Place of supply", "Supply Attract Reverse Charge", "Goods and Services Tax Rate(%)", "Taxable Value (₹)", "Tax Amount", null, null, null, "GSTR-1/1A/IFF/GSTR-5 Period", "GSTR-1/1A/IFF/GSTR-5 Filing Date", "ITC Availability", "Reason", "Applicable % of Tax Rate", "Source", "IRN", "IRN Date"];
const hdr2: Cell[] = [null, null, "Invoice number", "Invoice type", "Invoice Date", "Invoice Value(₹)", null, null, null, null, "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)"];
const inv = (g: string, name: string, no: Cell, date: Cell, val: Cell, rate: Cell, tx: Cell, igst: Cell, cg: Cell, sg: Cell): Cell[] =>
  [g, name, no, "Regular", date, val, "32-Kerala", "No", rate, tx, igst, cg, sg, 0, "042025", D(2025, 5, 11), "Yes"];
const b2b: Cell[][] = [
  ["Goods and Services Tax - GSTR-2B"],
  ["Financial Year", "2025-26"],
  [],
  [],
  hdr1,
  hdr2,
  inv(A, "Alpha Traders", "INV-001", D(2025, 4, 5), 11800, 18, 10000, 0, 900, 900), //  7
  inv(A, "Alpha Traders", "INV-002", "15-04-2025", 118000, 18, "1,00,000.00", 18000, 0, 0), //  8
  inv(B.toLowerCase().replace(/(.{4})/, "$1 "), "Beta Supplies", " 5588 ", serial(D(2025, 4, 10)), 1180, 18, 1000, 180, 0, 0), //  9  (spaced/lower-case GSTIN, serial date)
  inv(B.slice(0, 14) + "X", "Beta Supplies", "B-77", D(2025, 4, 12), 590, 18, 500, 0, 45, 45), // 10 bad checksum
  inv(A, "Alpha Traders", "INV-001", D(2025, 4, 5), 11800, 18, 10000, 0, 900, 900), // 11 duplicate of 7
  inv(C, "Gamma Co", "G-1", D(2025, 4, 20), 1150, 15, 1000, 150, 0, 0), // 12 odd rate
  inv(C, "Gamma Co", "G-2", D(2025, 4, 21), 12000, 18, 10000, 0, 900, 900), // 13 invoice value off
  inv(C, "Gamma Co", "G-3", D(2024, 12, 1), 1180, 18, 1000, 0, 90, 90), // 14 outside FY
  inv(C, "Gamma Co", "G-4", D(2025, 4, 22), "n/a?", 18, "abc", 0, 90, 90), // 15 text in amount
  inv(C, "Gamma Co", null, D(2025, 4, 23), 1180, 18, 1000, 0, 90, 90), // 16 no invoice number
  inv(C, "Gamma Co", "G-6", "31-04-2025", 1180, 18, 1000, 0, 90, 90), // 17 impossible date
  inv(C, "Gamma Co", "G-7", D(2025, 4, 24), 1090, 18, 1000, 0, 90, 0), // 18 cgst != sgst
];
const wb2b = readXlsx(buildXlsx([
  { name: "Read me", rows: [["Instructions"], ["This sheet explains the file"]] },
  { name: "B2B", rows: b2b, merges: ["C5:F5", "K5:N5", "A5:A6", "B5:B6", "G5:G6", "H5:H6", "I5:I6", "J5:J6", "O5:O6", "P5:P6", "Q5:Q6"] },
]), "GSTR2B_042025.xlsx");
{
  const ranked = rankSheets(wb2b, "gstr2b");
  eq(ranked[0]?.sheet.name, "B2B", "picks the B2B sheet, not the instructions sheet");
  const { prepared, mapping, table } = prep(wb2b, "gstr2b", 2025);
  eq(table.headerRows, [5, 6], "two header rows found below the title block");
  eq(table.firstDataRow, 7, "data starts after the header");
  eq(mapping.gstin, [0], "GSTIN column");
  eq(mapping.invoiceNo, [2], "invoice number column (under the 'Invoice details' group)");
  eq(mapping.invoiceDate, [4], "invoice date column");
  eq(mapping.invoiceValue, [5], "invoice value column");
  eq(mapping.taxable, [9], "taxable value column");
  eq(mapping.igst, [10], "IGST under 'Tax Amount'");
  eq(mapping.cgst, [11], "CGST (Central Tax)");
  eq(mapping.sgst, [12], "SGST (State/UT Tax)");
  eq(mapping.rate, [8], "rate column, not the 'Applicable % of Tax Rate' one");
  eq(mapping.docType, [3], "invoice type");
  eq(mapping.itc, [16], "ITC availability");
  eq(mapping.period, [14], "return period, not the filing date");
  ok(!(mapping.invoiceDate ?? []).includes(15) && !(mapping.invoiceDate ?? []).includes(21), "filing date and IRN date are not the invoice date");
  eq(missingColumns(mapping, "gstr2b"), [], "nothing required is missing");
  eq(prepared.rows.length, 12, "all 12 invoice rows are read");
  eq(prepared.controls.rowsRead, 12, "rows read");
  ok(!prepared.ready, "file with blocking problems is not ready");
  eq(rowsOf(prepared, "INVOICE_NO_MISSING"), [16], "missing invoice number found");
  eq(rowsOf(prepared, "DATE_UNREADABLE"), [17], "impossible date found");
  eq(rowsOf(prepared, "AMOUNT_NOT_NUMBER").sort(), [15, 15].sort(), "text in an amount column found (invoice value and taxable)");
  eq(rowsOf(prepared, "GSTIN_INVALID"), [10], "bad GSTIN checksum found");
  eq(rowsOf(prepared, "DUPLICATE_INVOICE"), [11], "duplicate invoice found");
  eq(rowsOf(prepared, "ODD_TAX_RATE"), [12], "non-standard rate found");
  eq(rowsOf(prepared, "TOTAL_MISMATCH"), [13], "invoice value off by more than a rupee found");
  eq(rowsOf(prepared, "DATE_OUTSIDE_FY"), [14], "date outside FY 2025-26 found");
  eq(rowsOf(prepared, "TAX_SPLIT"), [18], "CGST not equal to SGST found");
  ok(!codes(prepared).includes("GSTIN_MISSING"), "spaced lower-case GSTIN was repaired, not reported missing");
  const r9 = prepared.rows.find((r) => r.srcRow === 9)!;
  eq(r9.gstin, B, "GSTIN upper-cased and spaces removed");
  eq(r9.invoiceNo, "5588", "invoice number trimmed");
  eq(r9.date, "2025-04-10", "Excel serial date converted");
  const r8 = prepared.rows.find((r) => r.srcRow === 8)!;
  eq(r8.taxable, 10000000, "text amount 1,00,000.00 became 1,00,000 rupees in paise");
  eq(r8.date, "2025-04-15", "text date converted");
  ok(prepared.changeCounts["gstin-cleaned"] >= 1 && prepared.changeCounts["amount-converted"] >= 1 && prepared.changeCounts["date-converted"] >= 2, "changes are counted and logged");
  ok(prepared.rows.every((r, i, a) => i === 0 || (a[i - 1].date ?? "9") <= (r.date ?? "9")), "rows are sorted by date");
  const sum = prepared.rows.reduce((s, r) => s + r.taxable, 0);
  eq(prepared.controls.used.taxable, sum, "control total equals the sum of the rows used");
}

// ======================= Tally purchase register (messy) =======================
console.log("== Tally purchase register shaped file (title block, month rows, repeated header, grand total) ==");
const tHeader: Cell[] = ["Date", "Particulars", "Voucher Type", "Voucher No.", "GSTIN/UIN", "Gross Total", "Purchase @18%", "Input CGST @9%", "Input SGST @9%"];
const tally: Cell[][] = [
  ["WAFI Test Client Pvt Ltd"],
  ["Purchase Register"],
  ["1-Apr-2025 to 30-Apr-2025"],
  [],
  tHeader,
  ["April 2025"],
  ["1-Apr-2025", "Alpha Traders", "Purchase", "A/0001", A, 11800, 10000, 900, 900],
  ["3-Apr-2025", "Total Solutions Pvt Ltd", "Purchase", "TS-9", B, "5,900.00", "5,000.00", "450.00", "450.00"],
  ["7-Apr-2025", "Gamma Co", "Purchase", "G/10", C, "(2,360.00)", "(2,000.00)", "(180.00)", "(180.00)"],
  [],
  tHeader,
  ["9-Apr-2025", "Alpha Traders", "Purchase", "A/0002", A, "1,180.00 Dr", 1000, 90, 90],
  ["Grand Total", null, null, null, null, 11800 + 5900 - 2360 + 1180, 10000 + 5000 - 2000 + 1000, 900 + 450 - 180 + 90, 900 + 450 - 180 + 90],
];
const wbTally = readXlsx(buildXlsx([{ name: "Purchase Register", rows: tally }]), "Purchase_Register.xlsx");
{
  const { prepared, mapping, table } = prep(wbTally, "purchase", 2025);
  eq(table.headerRows, [5], "header found under the company/title rows");
  eq(mapping.taxable, [6], "Tally ledger column 'Purchase @18%' is read as the taxable value");
  eq(mapping.invoiceNo, [3], "Voucher No. is the invoice number");
  eq(mapping.partyName, [1], "Particulars is the party name");
  eq(mapping.docType, [2], "Voucher Type is the document type");
  eq(mapping.invoiceValue, [5], "Gross Total is the invoice value");
  eq(prepared.rows.length, 4, "four vouchers kept");
  eq(prepared.controls.excluded.total, 1, "Grand Total row set aside");
  eq(prepared.controls.excluded["repeated-header"], 1, "repeated header set aside");
  eq(prepared.controls.excluded.note, 1, "month heading set aside");
  eq(prepared.controls.totalsAgree, true, "file's own grand total agrees with the rows");
  ok(prepared.rows.some((r) => r.partyName === "Total Solutions Pvt Ltd"), "a party named 'Total ...' is not mistaken for a total row");
  eq(prepared.rows.find((r) => r.invoiceNo === "G/10")?.taxable, -200000, "bracketed amount is negative");
  ok(codes(prepared).includes("NEGATIVE_AMOUNT"), "negative row noticed");
  ok(codes(prepared).includes("DR_CR_SUFFIX"), "Dr marker noticed, sign untouched");
  eq(prepared.counts.must, 0, "no blocking problems");
  ok(prepared.ready, "register is ready");
  eq(prepared.rows.find((r) => r.invoiceNo === "A/0001")?.invoiceKey, "A1", "invoice key strips padding");
}
{
  // The same file, but the grand total is wrong by ₹500.
  const bad = tally.map((r) => r.slice());
  bad[12][6] = 13500;
  const { prepared } = prep(readXlsx(buildXlsx([{ name: "PR", rows: bad }]), "x.xlsx"), "purchase");
  eq(prepared.controls.totalsAgree, false, "a wrong grand total in the file is caught");
  ok(codes(prepared).includes("SOURCE_TOTAL_MISMATCH"), "and reported");
}

// ======================= sales register with unregistered customers =======================
console.log("== Sales register with unregistered customers ==");
const sales: Cell[][] = [
  ["Date", "Particulars", "Voucher No.", "GSTIN/UIN", "Value", "Output CGST", "Output SGST", "Output IGST"],
  [D(2025, 4, 2), "Retail customer", "S-1", null, 1000, 90, 90, 0],
  [D(2025, 4, 3), "Walk-in", "S-2", "URP", 2000, 180, 180, 0],
  [D(2025, 4, 4), "Delta Ltd", "S-3", A, 5000, 0, 0, 900],
];
{
  const { prepared, mapping } = prep(readXlsx(buildXlsx([{ name: "Sales", rows: sales }]), "s.xlsx"), "sales");
  eq(mapping.taxable, [4], "'Value' column alone is the taxable value");
  eq(rowsOf(prepared, "GSTIN_MISSING_OK"), [2, 3], "unregistered customers are information, not a problem");
  ok(!codes(prepared).includes("GSTIN_MISSING"), "not reported as a missing-GSTIN problem for sales");
  ok(prepared.ready, "sales register is ready");
  eq(prepared.rows.length, 3, "three sales kept");
}

// ======================= GSTR-1 rate-wise rows =======================
console.log("== GSTR-1 b2b sheet (one row per rate) ==");
const g1: Cell[][] = [
  ["GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Reverse Charge", "Applicable % of Tax Rate", "Invoice Type", "E-Commerce GSTIN", "Rate", "Taxable Value", "Cess Amount"],
  [A, "Alpha", "S-1", D(2025, 4, 2), 1180 + 560, "32-Kerala", "N", null, "Regular B2B", null, 18, 1000, 0],
  [A, "Alpha", "S-1", D(2025, 4, 2), 1180 + 560, "32-Kerala", "N", null, "Regular B2B", null, 12, 500, 0],
];
{
  const { prepared, mapping } = prep(readXlsx(buildXlsx([{ name: "b2b", rows: g1 }]), "g.xlsx"), "gstr1");
  eq(mapping.gstin, [0], "recipient GSTIN, not the e-commerce GSTIN");
  eq(mapping.rate, [10], "rate column, not 'Applicable % of Tax Rate'");
  eq(missingColumns(mapping, "gstr1"), [], "GSTR-1 needs no tax amount columns when a rate is present");
  ok(!codes(prepared).includes("DUPLICATE_INVOICE"), "same invoice on two rates is not a duplicate");
  ok(!codes(prepared).includes("TOTAL_MISMATCH"), "invoice value is not compared with a single rate row");
  eq(prepared.rows.length, 2, "both rate rows kept");
}

// ======================= other shapes and edge cases =======================
console.log("== Edge cases ==");
{
  // inline strings, rich text, XML entities, hidden sheets
  const wb = readXlsx(buildXlsx([
    { name: "Hidden", hidden: true, rows: [["x"]] },
    { name: "Sheet & <1>", rows: [[{ inline: "Smith & Sons <Pvt>" }, "\u0001ABCdef"]] },
  ]), "e.xlsx");
  eq(wb.sheets[0].hidden, true, "hidden sheet flagged");
  eq(wb.sheets[1].name, "Sheet & <1>", "sheet name entities decoded");
  eq(wb.sheets[1].rows[0][0], "Smith & Sons <Pvt>", "inline string with entities");
  eq(wb.sheets[1].rows[0][1], "ABCdef", "rich-text runs joined");
}
{
  // CSV, with quotes and a comma inside a name
  const csv = 'Date,Party,Invoice No,GSTIN,Taxable Value,CGST,SGST\r\n05-04-2025,"Smith, Jones & Co",INV-9,' + A + ",1000,90,90\r\n";
  const wb = readWorkbookBytes(strToU8(csv), "p.csv");
  const { prepared } = prep(wb, "purchase");
  eq(prepared.rows.length, 1, "CSV row read");
  eq(prepared.rows[0]?.partyName, "Smith, Jones & Co", "quoted comma kept in the name");
  eq(prepared.rows[0]?.taxable, 100000, "CSV amount");
}
{
  const err = (bytes: Uint8Array, name: string) => {
    try {
      readWorkbookBytes(bytes, name);
      return "no error";
    } catch (e) {
      return e instanceof UnsupportedFileError ? "friendly" : "other";
    }
  };
  eq(err(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), "old.xls"), "friendly", "old .xls explained");
  eq(err(strToU8("<html><table><tr><td>1</td></tr></table></html>"), "tally.xls"), "friendly", "web-page style .xls explained");
  eq(err(strToU8("just some words"), "note.xlsx"), "friendly", "non-Excel file explained");
  eq(err(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), "broken.xlsx"), "friendly", "damaged .xlsx explained");
}
{
  const noHeader = readXlsx(buildXlsx([{ name: "Notes", rows: [["some"], ["notes"]] }]), "n.xlsx");
  eq(rankSheets(noHeader, "purchase").length, 0, "a sheet with no table is not offered");
  const wb = readXlsx(buildXlsx([{ name: "T", rows: [["Date", "Invoice No", "Taxable Value"], [D(2025, 4, 1), "1", 100]] }]), "m.xlsx");
  const best = rankSheets(wb, "purchase")[0];
  const m = guessMapping(best.table.headers);
  const p = prepareTable(best.sheet, best.table, m, { kind: "purchase" });
  ok(p.missingColumns.length > 0 && !p.ready && p.rows.length === 0, "missing columns stop the check and are named: " + p.missingColumns.join(", "));
}

// ======================= Tool 3: rate-wise summary =======================
console.log("== Rate-wise and month-wise summary ==");
const salesRows: Cell[][] = [
  ["Date", "Particulars", "Voucher No.", "GSTIN/UIN", "Value", "Output CGST", "Output SGST", "Output IGST"],
  [D(2025, 4, 5), "Customer A", "S-1", A, 10000, 900, 900, 0],
  [D(2025, 4, 20), "Customer B", "S-2", B, 5000, 125, 125, 0],
  [D(2025, 5, 2), "Customer C", "S-3", C, 20000, 0, 0, 3600],
  [D(2025, 5, 15), "Customer A", "S-4", A, 1000, 60, 60, 0],
  [D(2025, 6, 1), "Customer B", "S-5", B, 8000, 720, 720, 0],
  [D(2025, 6, 10), "Customer B", "CN-1", B, -2000, -180, -180, 0],
  [D(2026, 3, 31), "Customer D", "S-6", null, 4000, 0, 0, 0],
  [D(2024, 12, 1), "Customer E", "S-0", A, 1000, 90, 90, 0],
];
{
  const { prepared } = prep(readXlsx(buildXlsx([{ name: "Sales", rows: salesRows }]), "sales.xlsx"), "sales", 2025);
  const s = buildRateSummary(prepared.rows, { financialYear: 2025 });
  eq(s.rates.map((r) => r.label), ["0%", "5%", "12%", "18%"], "rate slabs found, lowest first");
  eq(s.total.taxable, 4700000, "total taxable value is ₹47,000");
  eq(s.total.tax, 703000, "total tax is ₹7,030");
  eq(s.rates.find((r) => r.rate === 18)?.taxable, 3700000, "18% taxable (10,000 + 20,000 + 8,000 - 2,000 + 1,000)");
  eq(s.rates.find((r) => r.rate === 18)?.igst, 360000, "18% IGST");
  eq(s.months.length, 13, "12 months plus 'outside the year'");
  eq(s.months[0].label, "Apr 2025", "year starts in April");
  eq(s.months[11].label, "Mar 2026", "year ends in March");
  eq(s.months[0].taxable, 1500000, "April taxable value");
  eq(s.months[2].taxable, 600000, "June taxable value is net of the credit note");
  eq(s.months[11].taxable, 400000, "March taxable value");
  eq(s.months[12].taxable, 100000, "December 2024 sits in 'outside the year'");
  eq(s.negative, { rows: 1, taxable: -200000 }, "credit note counted");
  eq(s.matrix["18"]["2025-06"].taxable, 600000, "rate-by-month cell");
  ok(s.tieOut.ok, "rate-wise, month-wise and rate-by-month all add to the same total");
  eq(s.rates.find((r) => r.rate === 18)?.invoices, 5, "invoices counted once each (credit note is its own document)");
  eq(s.lines.length, prepared.rows.length, "every cleaned row is in the summary");
  const auto = buildRateSummary(prepared.rows);
  eq(auto.financialYear, 2025, "year worked out from the dates");
  ok(auto.yearFromData, "and marked as worked out");
}
eq(snapRate(17.99), 18, "17.99% snaps to 18%");
eq(snapRate(18), 18, "18% stays");
eq(snapRate(15.2), 15.2, "a non-standard rate is kept");
eq(snapRate(4.9), 5, "4.9% snaps to 5%");

console.log("== GSTR-1 tax worked out from rate ==");
{
  const mk = (pos: string, taxable: number, rate: number, gst: string | null) => ({
    srcRow: 0, gstin: gst ?? "", partyName: "", invoiceNo: "X", invoiceKey: "X" + Math.random(), date: "2025-07-01",
    taxable, igst: 0, cgst: 0, sgst: 0, cess: 0, invoiceValue: null, rate, pos, reverseCharge: null, docType: "", itc: "", period: "",
  });
  const rows = [mk("32-Kerala", 100000, 18, A), mk("29-Karnataka", 100000, 18, B), mk("", 100000, 18, null), mk("32", 100100, 5, A)];
  rows.forEach((r, i) => (r.srcRow = i + 1));
  const s = buildRateSummary(rows, { financialYear: 2025, deriveTax: { ownStateCode: "32" } });
  const a = s.lines[0], b = s.lines[1], odd = s.lines[3];
  eq([a.cgst, a.sgst, a.igst], [9000, 9000, 0], "same state: half CGST, half SGST");
  eq([b.cgst, b.sgst, b.igst], [0, 0, 18000], "other state: IGST");
  eq(s.unsplitRows, [3], "no place of supply and no GSTIN: tax left out and reported");
  eq(odd.cgst + odd.sgst, 5005, "odd paise: CGST and SGST add up to the tax exactly");
  eq(s.derivedTaxRows, 3, "three rows had tax worked out");
  ok(s.tieOut.ok, "still ties out");
  eq(stateCodeFromText("32-Kerala"), "32", "state code from '32-Kerala'");
  eq(stateCodeFromText("Tamil Nadu"), "33", "state code from a name");
  eq(stateCodeFromText("99"), "99", "centre jurisdiction code");
  eq(stateCodeFromText("nonsense"), null, "unknown text gives no state");
}

console.log("== Excel report file ==");
function assertWellFormed(xml: string, name: string) {
  const stack: string[] = [];
  const body = xml.replace(/<\?[\s\S]*?\?>/g, "");
  let last = 0;
  const bad = (m: string) => ok(false, `${name}: ${m}`);
  for (const m of body.matchAll(/<[^>]*>/g)) {
    const text = body.slice(last, m.index);
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(text) || text.includes("<")) bad("bad text between tags: " + text.slice(0, 40));
    last = m.index! + m[0].length;
    const tag = m[0];
    const mm = tag.match(/^<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>$/);
    if (!mm) { bad("malformed tag " + tag.slice(0, 60)); continue; }
    const attrs = mm[3];
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(attrs)) bad("bad entity in attribute " + attrs.slice(0, 50));
    if (mm[1]) {
      if (stack.pop() !== mm[2]) bad("unbalanced </" + mm[2] + ">");
    } else if (!mm[4]) stack.push(mm[2]);
  }
  if (stack.length) bad("unclosed " + stack.join(","));
  passes++;
}
{
  const { prepared, table } = prep(readXlsx(buildXlsx([{ name: "Sales", rows: salesRows }]), "sales.xlsx"), "sales", 2025);
  const summary = buildRateSummary(prepared.rows, { financialYear: 2025 });
  const bytes = buildRateSummaryReport({
    firmName: "WAFI & CO.", preparedBy: "Test <Staff> & Co", generatedAt: new Date("2026-01-05T10:00:00Z"),
    sourceFileName: "Sales & Returns <Apr>.xlsx", sheetName: "Sales", summary, prepared,
    columnsUsed: ["Taxable value  ←  E: Value"],
  });
  const parts = unzipSync(bytes);
  for (const [path, data] of Object.entries(parts)) if (path.endsWith(".xml") || path.endsWith(".rels")) assertWellFormed(strFromU8(data), path);
  ok(!!parts["[Content_Types].xml"] && !!parts["xl/styles.xml"] && !!parts["xl/sharedStrings.xml"], "all required package parts are present");
  const styles = strFromU8(parts["xl/styles.xml"]);
  const xfCount = Number(styles.match(/<cellXfs count="(\d+)"/)![1]);
  eq((styles.match(/<xf /g) ?? []).length - 1, xfCount + 0 - 0 === xfCount ? xfCount : -1, "cellXfs count matches (plus the one cellStyleXfs entry)");
  const sstCount = Number(strFromU8(parts["xl/sharedStrings.xml"]).match(/uniqueCount="(\d+)"/)![1]);
  for (let i = 1; i <= 6; i++) {
    const x = strFromU8(parts[`xl/worksheets/sheet${i}.xml`]);
    let prevRow = 0;
    for (const rm of x.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      const rn = Number(rm[1]);
      if (rn <= prevRow) ok(false, `sheet${i}: rows not ascending at ${rn}`);
      prevRow = rn;
      let prevCol = -1;
      for (const cm of rm[2].matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(\/?)>/g)) {
        const col = cm[1].split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        if (col <= prevCol) ok(false, `sheet${i}: cells out of order in row ${rn}`);
        if (Number(cm[2]) !== rn) ok(false, `sheet${i}: cell ${cm[1]}${cm[2]} sits in row ${rn}`);
        prevCol = col;
        const s = cm[3].match(/ s="(\d+)"/);
        if (s && Number(s[1]) >= xfCount) ok(false, `sheet${i}: style ${s[1]} does not exist`);
      }
      for (const sm of rm[2].matchAll(/t="s"><v>(\d+)<\/v>/g)) if (Number(sm[1]) >= sstCount) ok(false, `sheet${i}: string ${sm[1]} does not exist`);
    }
    const merges = [...x.matchAll(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"/g)].map((m) => m[0]);
    eq(new Set(merges).size, merges.length, `sheet${i}: no merge listed twice`);
  }
  // Read it back with our own reader and check the figures.
  const back = readXlsx(bytes, "report.xlsx");
  eq(back.sheets.map((s) => s.name), ["Summary", "Rate-wise", "Month-wise", "Rate by month", "Cleaned data", "Data checks"], "sheet names and order");
  const flat = (n: string) => back.sheets.find((s) => s.name === n)!.rows;
  const rateTotal = flat("Rate-wise").find((r) => r[0] === "Total")!;
  eq(rateTotal[3], 47000, "Rate-wise total taxable value");
  eq(rateTotal[8], 7030, "Rate-wise total tax");
  const monthTotal = flat("Month-wise").find((r) => r[0] === "Total")!;
  eq(monthTotal[3], 47000, "Month-wise total taxable value");
  const sumRow = flat("Summary").find((r) => r[0] === "Taxable value")!;
  eq(sumRow[1], 47000, "Summary key figure");
  ok(flat("Summary").some((r) => r[1] === "OK"), "Summary shows the tie-out checks");
  ok(flat("Summary").some((r) => r[1] === "Test <Staff> & Co"), "special characters survive in text");
  const cleaned = flat("Cleaned data");
  eq(cleaned.filter((r) => typeof r[0] === "number").length, prepared.rows.length, "every row is in Cleaned data");
  ok(cleaned.some((r) => r[1] instanceof Date), "dates are real dates, so they can be filtered and sorted");
  const formulas = [1, 2, 3, 4, 5, 6].reduce((n, i) => n + (strFromU8(parts[`xl/worksheets/sheet${i}.xml`]).match(/<f>/g) ?? []).length, 0);
  ok(formulas > 40, `totals are live formulas (${formulas} found)`);
  void table;
}
{
  // Writer edge cases
  const bytes = writeXlsx([{ name: "A/B:C*?[x]", rows: [[{ v: "bad\u0001char & <tag>", s: "text" }, { v: NaN }, { v: 1.5, f: "A1+1" }]] }, { name: "A/B:C*?[x]", rows: [[1]] }]);
  const wb = readXlsx(bytes, "w.xlsx");
  ok(wb.sheets[0].name.length > 0 && !/[/:*?[\]]/.test(wb.sheets[0].name), "illegal characters removed from sheet names");
  ok(wb.sheets[0].name !== wb.sheets[1].name, "duplicate sheet names made unique");
  eq(wb.sheets[0].rows[0][0], "badchar & <tag>", "control characters dropped, symbols kept");
  eq(isoToSerial("2025-04-15"), 45762, "date to Excel serial");
}

// ======================= Tool 2: input reconciliation =======================
console.log("== Input reconciliation: matching ==");
const GS1 = "32AABCU9603R1ZM", GS2 = "29AAACR5055K1ZK", GS3 = "33AAACR5055K1Z5";
let rowNo = 0;
const R = (o: Partial<CleanRow> & { gstin: string; invoiceNo: string; taxable: number; tax?: number; date?: string }): CleanRow => {
  const tax = o.tax ?? Math.round(o.taxable * 0.18);
  const half = Math.round(tax / 2);
  return {
    srcRow: ++rowNo, gstin: o.gstin, partyName: o.partyName ?? "", invoiceNo: o.invoiceNo,
    invoiceKey: invoiceKey(o.invoiceNo), date: o.date ?? "2025-04-10", taxable: o.taxable,
    igst: o.igst ?? 0, cgst: o.igst ? 0 : half, sgst: o.igst ? 0 : tax - half, cess: 0, invoiceValue: null,
    rate: 18, pos: "", reverseCharge: null, docType: o.docType ?? "", itc: o.itc ?? "", period: "",
  };
};
{
  rowNo = 0;
  const b2b: CleanRow[] = [
    R({ gstin: GS1, invoiceNo: "A-1", taxable: 100000 }),                         // exact
    R({ gstin: GS1, invoiceNo: "A-2", taxable: 200000 }),                         // within tolerance
    R({ gstin: GS1, invoiceNo: "A-3", taxable: 300000 }),                         // differs
    R({ gstin: GS1, invoiceNo: "45", taxable: 400000 }),                          // similar number (core)
    R({ gstin: GS1, invoiceNo: "INV451", taxable: 500000 }),                      // similar number (one character)
    R({ gstin: GS2, invoiceNo: "Q-100", taxable: 600000, date: "2025-05-02" }),   // number differs, amount agrees
    R({ gstin: GS2, invoiceNo: "ZZ-9", taxable: 700000 }),                        // gstin differs in books
    R({ gstin: GS3, invoiceNo: "ONLY2B", taxable: 800000, itc: "No" }),           // only in 2B, ITC not available
    R({ gstin: GS1, invoiceNo: "CN-1", taxable: 50000, docType: "Credit Note" }), // credit note, positive in 2B
    R({ gstin: GS1, invoiceNo: "M-1", taxable: 100000 }), R({ gstin: GS1, invoiceNo: "M-1", taxable: 100000 }), // two rate lines
  ];
  b2b[1].igst = 0;
  const books: CleanRow[] = [
    R({ gstin: GS1, invoiceNo: "A-1", taxable: 100000 }),
    R({ gstin: GS1, invoiceNo: "A/2", taxable: 200000, tax: Math.round(200000 * 0.18) + 50 }),  // 50 paise out
    R({ gstin: GS1, invoiceNo: "A-3", taxable: 290000 }),
    R({ gstin: GS1, invoiceNo: "INV-45", taxable: 400000 }),
    R({ gstin: GS1, invoiceNo: "INV4515", taxable: 500000 }),
    R({ gstin: GS2, invoiceNo: "Q-101", taxable: 600000, date: "2025-05-20" }),
    R({ gstin: GS3, invoiceNo: "ZZ-9", taxable: 700000 }),
    R({ gstin: GS1, invoiceNo: "ONLYBOOKS", taxable: 900000 }),
    R({ gstin: GS1, invoiceNo: "CN-1", taxable: -50000 }),
    R({ gstin: GS1, invoiceNo: "M-1", taxable: 200000 }),
  ];
  const d2 = buildDocs(b2b, "gstr2b"), db = buildDocs(books, "books");
  eq(d2.length, 10, "2B: two rate lines of one invoice become one document");
  eq(d2.find((d) => d.invoiceNo === "M-1")!.taxable, 200000, "2B: the two lines are added together");
  eq(d2.find((d) => d.invoiceNo === "M-1")!.srcRows.length, 2, "2B: both source rows are kept");
  eq(d2.find((d) => d.invoiceNo === "CN-1")!.taxable, -50000, "2B credit note is flipped to negative to compare with the books");
  const rec = reconcile(d2, db, 100);
  const names = (ps: { a: { invoiceNo: string } }[]) => ps.map((p) => p.a.invoiceNo).sort();
  eq(names(rec.matched), ["A-1", "A-2", "CN-1", "M-1"], "matched: exact, within tolerance, credit note, summed lines");
  eq(names(rec.differences), ["A-3"], "same invoice, amount differs beyond tolerance");
  eq(rec.proposals.map((p) => [p.a.invoiceNo, p.b.invoiceNo, p.reason]).sort(), [
    ["45", "INV-45", "number-similar-amount-agrees"],
    ["INV451", "INV4515", "number-similar-amount-agrees"],
    ["Q-100", "Q-101", "number-similar-amount-agrees"],
    ["ZZ-9", "ZZ-9", "gstin-differs"],
  ].sort(), "near-matches proposed with the right reasons");
  eq(rec.only2b.map((d) => d.invoiceNo), ["ONLY2B"], "only in GSTR-2B");
  eq(rec.onlyBooks.map((d) => d.invoiceNo), ["ONLYBOOKS"], "only in books");
  eq(reconcile(d2, db, 0).matched.length, 3, "tolerance 0: the 50 paise difference becomes a difference, not a match");
  eq(rec.matched.find((p) => p.a.invoiceNo === "A-2")!.taxDiff, -50, "the small difference is kept, not hidden");

  console.log("== Input reconciliation: decisions and tie-out ==");
  const ids = Object.fromEntries(rec.proposals.map((p) => [p.a.invoiceNo, p.id]));
  const fin = finalize(rec, {
    [ids["45"]]: { choice: "same", remark: "supplier used the old series" },
    [ids["INV451"]]: { choice: "different", remark: "" },
    [ids["Q-100"]]: { choice: "skip", remark: "" },
  }, { name: "Test Staff", on: "2026-01-05" });
  eq(fin.manual.map((m) => [m.a.invoiceNo, m.by, m.remark]), [["45", "Test Staff", "supplier used the old series"]], "confirmed pair is recorded with the staff name and remark");
  eq(fin.rejected.map((p) => p.a.invoiceNo), ["INV451"], "rejected pair is listed");
  eq(fin.pending.map((p) => p.a.invoiceNo).sort(), ["Q-100", "ZZ-9"], "skipped and undecided pairs stay pending");
  eq(fin.only2b.map((d) => d.invoiceNo).sort(), ["INV451", "ONLY2B"], "rejected 2B side joins 'only in 2B'");
  eq(fin.onlyBooks.map((d) => d.invoiceNo).sort(), ["INV4515", "ONLYBOOKS"], "rejected books side joins 'only in books'");
  ok(fin.tieOut.ok, "tie-out passes: " + fin.tieOut.differences.join("; "));
  eq(fin.explanation.unexplained, 0, "no unexplained ITC difference");
  eq(fin.totals.tax2b - fin.totals.taxBooks,
    fin.explanation.only2b + fin.explanation.onlyBooks + fin.explanation.differences + fin.explanation.pending + fin.explanation.manual + fin.explanation.withinTolerance,
    "the ITC difference is the sum of its named causes");
  eq(fin.totals.itcNotAvailable.docs, 1, "2B entries marked ITC not available are counted");
  eq(fin.multiRow.length, 1, "the summed two-line invoice is listed for checking");
  eq([...b2b, ...books].length, 21, "test data sanity");
  const rowsInDocs = [...d2, ...db].reduce((n, d) => n + d.srcRows.length, 0);
  eq(rowsInDocs, 21, "every source row is in exactly one document");
}
{
  // Greedy: two 2B documents want the same books document; only one gets it.
  rowNo = 100;
  const d2 = buildDocs([R({ gstin: GS1, invoiceNo: "X-12", taxable: 100000 }), R({ gstin: GS1, invoiceNo: "X-13", taxable: 100000 })], "gstr2b");
  const db = buildDocs([R({ gstin: GS1, invoiceNo: "12", taxable: 100000 })], "books");
  const rec = reconcile(d2, db, 100);
  eq(rec.proposals.length, 1, "one books document is proposed to only one 2B document");
  eq(rec.only2b.length, 1, "the other stays unmatched");
  eq(rec.proposals[0].otherCandidates, 0, "no other candidates for the winner");
  // Different amounts with different numbers: not proposed.
  const rec2 = reconcile(buildDocs([R({ gstin: GS1, invoiceNo: "P-1", taxable: 100000 })], "gstr2b"), buildDocs([R({ gstin: GS1, invoiceNo: "Q-900", taxable: 555000 })], "books"), 100);
  eq([rec2.proposals.length, rec2.only2b.length, rec2.onlyBooks.length], [0, 1, 1], "unrelated invoices are not proposed");
  // Amount agrees, number differs, but dates far apart: not proposed.
  const rec3 = reconcile(buildDocs([R({ gstin: GS1, invoiceNo: "P-1", taxable: 100000, date: "2025-04-10" })], "gstr2b"), buildDocs([R({ gstin: GS1, invoiceNo: "Q-900", taxable: 100000, date: "2025-09-10" })], "books"), 100);
  eq(rec3.proposals.length, 0, "same amount months apart is not proposed");
  // A credit note is never matched with an invoice of the same number.
  const rec4 = reconcile(buildDocs([R({ gstin: GS1, invoiceNo: "7", taxable: 100000 })], "gstr2b"), buildDocs([R({ gstin: GS1, invoiceNo: "7", taxable: -100000 })], "books"), 100);
  eq([rec4.matched.length, rec4.only2b.length, rec4.onlyBooks.length], [0, 1, 1], "invoice and credit note with the same number stay apart");
}
console.log("== Input reconciliation: month-wise and random data ==");
{
  rowNo = 200;
  const d2 = buildDocs([R({ gstin: GS1, invoiceNo: "J-1", taxable: 100000, date: "2025-04-30" }), R({ gstin: GS1, invoiceNo: "J-2", taxable: 100000, date: "2025-05-03" })], "gstr2b");
  const db = buildDocs([R({ gstin: GS1, invoiceNo: "J-1", taxable: 100000, date: "2025-05-01" }), R({ gstin: GS1, invoiceNo: "J-2", taxable: 100000, date: "2025-05-03" }), R({ gstin: GS2, invoiceNo: "B-1", taxable: 50000, date: "2025-06-01" })], "books");
  const fin = finalize(reconcile(d2, db, 100), {}, { name: "T", on: "x" });
  eq(fin.months.map((m) => m.label), ["Apr 2025", "May 2025", "Jun 2025"], "months in date order");
  eq(fin.months[0].timing, 1, "an invoice dated in a different month in the books is counted as a timing difference");
  eq(fin.months.find((m) => m.key === "2025-06")!.onlyBooks, -9000, "only-in-books ITC is negative in its month");
  ok(fin.tieOut.ok, "month tie-out passes");
}
{
  // Random data: the tie-out must always hold, whatever the data.
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  rowNo = 1000;
  const sup = [GS1, GS2, GS3];
  const a: CleanRow[] = [], b: CleanRow[] = [];
  for (let i = 0; i < 400; i++) {
    const g = sup[Math.floor(rnd() * 3)];
    const no = `${["INV", "A-", "", "S/"][Math.floor(rnd() * 4)]}${Math.floor(rnd() * 120)}`;
    const taxable = Math.round(rnd() * 900000) + 100;
    const date = `2025-${String(4 + Math.floor(rnd() * 6)).padStart(2, "0")}-${String(1 + Math.floor(rnd() * 27)).padStart(2, "0")}`;
    const credit = rnd() < 0.1;
    if (rnd() < 0.8) a.push(R({ gstin: g, invoiceNo: no, taxable: credit ? Math.abs(taxable) : taxable, date, docType: credit ? "Credit Note" : "" }));
    if (rnd() < 0.8) b.push(R({ gstin: g, invoiceNo: rnd() < 0.2 ? no + "1" : no, taxable: (credit ? -1 : 1) * (taxable + (rnd() < 0.2 ? Math.floor(rnd() * 500) : 0)), date }));
  }
  const rec = reconcile(buildDocs(a, "gstr2b"), buildDocs(b, "books"), 100);
  const decisions: Record<string, Decision> = {};
  rec.proposals.forEach((p, i) => (decisions[p.id] = { choice: (["same", "different", "skip"] as const)[i % 3], remark: "" }));
  const fin = finalize(rec, decisions, { name: "T", on: "x" });
  ok(fin.tieOut.ok, "400 random rows each side: tie-out holds (" + fin.tieOut.differences.join("; ") + ")");
  eq(fin.explanation.unexplained, 0, "random data: nothing unexplained");
  ok(rec.proposals.length > 5 && rec.matched.length > 50, `random data exercised the matcher (${rec.matched.length} matched, ${rec.proposals.length} proposed)`);
  eq(new Set([...rec.proposals.map((p) => p.a.id), ...rec.matched.map((p) => p.a.id), ...rec.differences.map((p) => p.a.id), ...rec.only2b.map((d) => d.id)]).size, rec.docs2b.length, "every 2B document is in exactly one group");
  eq(new Set([...rec.proposals.map((p) => p.b.id), ...rec.matched.map((p) => p.b.id), ...rec.differences.map((p) => p.b.id), ...rec.onlyBooks.map((d) => d.id)]).size, rec.docsBooks.length, "every books document is in exactly one group");
}
console.log("== Input reconciliation: Excel report ==");
function validateXlsx(bytes: Uint8Array, label: string): Record<string, Uint8Array> {
  const parts = unzipSync(bytes);
  for (const [path, data] of Object.entries(parts)) if (path.endsWith(".xml") || path.endsWith(".rels")) assertWellFormed(strFromU8(data), `${label} ${path}`);
  const xfCount = Number(strFromU8(parts["xl/styles.xml"]).match(/<cellXfs count="(\d+)"/)![1]);
  const sstCount = Number(strFromU8(parts["xl/sharedStrings.xml"]).match(/uniqueCount="(\d+)"/)![1]);
  const sheetFiles = Object.keys(parts).filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p));
  for (const p of sheetFiles) {
    const x = strFromU8(parts[p]);
    let prevRow = 0;
    for (const rm of x.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      const rn = Number(rm[1]);
      if (rn <= prevRow) ok(false, `${label} ${p}: rows not ascending at ${rn}`);
      prevRow = rn;
      let prevCol = -1;
      for (const cm of rm[2].matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(\/?)>/g)) {
        const col = cm[1].split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        if (col <= prevCol) ok(false, `${label} ${p}: cells out of order in row ${rn}`);
        if (Number(cm[2]) !== rn) ok(false, `${label} ${p}: cell in the wrong row`);
        prevCol = col;
        const s = cm[3].match(/ s="(\d+)"/);
        if (s && Number(s[1]) >= xfCount) ok(false, `${label} ${p}: style ${s[1]} does not exist`);
      }
      for (const sm of rm[2].matchAll(/t="s"><v>(\d+)<\/v>/g)) if (Number(sm[1]) >= sstCount) ok(false, `${label} ${p}: string ${sm[1]} does not exist`);
    }
    const merges = [...x.matchAll(/<mergeCell ref="([A-Z]+\d+:[A-Z]+\d+)"/g)].map((m) => m[1]);
    eq(new Set(merges).size, merges.length, `${label} ${p}: no merge listed twice`);
    // No two merges may overlap.
    const cells = new Set<string>();
    let overlap = false;
    for (const m of merges) {
      const [s1, s2] = m.split(":");
      const c1 = s1.match(/([A-Z]+)(\d+)/)!, c2 = s2.match(/([A-Z]+)(\d+)/)!;
      const ci = (c: string) => c.split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
      for (let r = Number(c1[2]); r <= Number(c2[2]); r++) for (let c = ci(c1[1]); c <= ci(c2[1]); c++) { const k = `${c},${r}`; if (cells.has(k)) overlap = true; cells.add(k); }
    }
    ok(!overlap, `${label} ${p}: merged ranges do not overlap`);
  }
  return parts;
}
{
  rowNo = 300;
  const b2b = [
    R({ gstin: GS1, invoiceNo: "A-1", taxable: 100000, itc: "Yes" }),
    R({ gstin: GS1, invoiceNo: "A-3", taxable: 300000 }),
    R({ gstin: GS1, invoiceNo: "45", taxable: 400000, date: "2025-05-10" }),
    R({ gstin: GS3, invoiceNo: "ONLY2B & <Co>", taxable: 800000, itc: "No" }),
  ];
  const books = [
    R({ gstin: GS1, invoiceNo: "A-1", taxable: 100000 }),
    R({ gstin: GS1, invoiceNo: "A-3", taxable: 290000 }),
    R({ gstin: GS1, invoiceNo: "INV-45", taxable: 400000, date: "2025-06-02" }),
    R({ gstin: GS1, invoiceNo: "BOOKSONLY", taxable: 900000 }),
  ];
  const rec = reconcile(buildDocs(b2b, "gstr2b"), buildDocs(books, "books"), 100);
  const pairId = rec.proposals[0].id;
  const dummyPrep = (kind: "gstr2b" | "purchase", rows: CleanRow[]) => {
    const wb = readXlsx(buildXlsx([{ name: "S", rows: [["Date", "Invoice", "GSTIN", "Taxable", "IGST"], [D(2025, 4, 1), "X", GS1, 100, 18]] }]), "x.xlsx");
    return prep(wb, kind, 2025).prepared;
  };
  for (const [label, dec] of [["pending", {}], ["decided", { [pairId]: { choice: "same", remark: "old series & <new>" } }]] as const) {
    const fin = finalize(rec, dec as Record<string, Decision>, { name: "Test <Staff> & Co", on: "2026-01-05" });
    const bytes = buildReconReport({
      firmName: "WAFI & CO.", preparedBy: "Test <Staff> & Co", generatedAt: new Date("2026-01-05T10:00:00Z"), final: fin,
      file2b: { name: "GSTR2B & <x>.xlsx", sheetName: "B2B", prepared: dummyPrep("gstr2b", []), columnsUsed: ["Taxable ← D"] },
      fileBooks: { name: "Purchase.xlsx", sheetName: "Reg", prepared: dummyPrep("purchase", []), columnsUsed: ["Taxable ← D"] },
      reviewFinished: fin.pending.length === 0,
    });
    const parts = validateXlsx(bytes, `recon report (${label})`);
    const back = readXlsx(bytes, "r.xlsx");
    eq(back.sheets.map((s) => s.name), ["Summary", "Month-wise", "Matched", "Matched with differences", "Manually confirmed", "Only in GSTR-2B", "Only in books", "Pending review", "Data checks"], `${label}: sheet names and order`);
    const flat = (n: string) => back.sheets.find((s) => s.name === n)!.rows;
    const sum = flat("Summary");
    eq(sum.find((r) => r[0] === "ITC per GSTR-2B")![1], 16.2 * 100 * 0 + (fin.totals.tax2b / 100), `${label}: ITC per GSTR-2B figure`);
    eq(sum.find((r) => r[0] === "Unexplained")![1], 0, `${label}: unexplained is zero`);
    ok(sum.some((r) => typeof r[0] === "string" && r[0].startsWith("Review status")) && sum.some((r) => typeof r[1] === "string" && (r[1] as string).startsWith(label === "pending" ? "NOT FINISHED" : "Review finished")), `${label}: review status line`);
    eq(flat("Manually confirmed").filter((r) => r[0] === GS1).length, label === "decided" ? 1 : 0, `${label}: confirmed pair is on its sheet`);
    if (label === "decided") ok(flat("Manually confirmed").some((r) => r.includes("Test <Staff> & Co") && r.includes("old series & <new>")), "name, date and remark are in the confirmed row, special characters intact");
    eq(flat("Only in GSTR-2B").filter((r) => typeof r[2] === "string" && (r[2] as string).startsWith("ONLY2B")).length, 1, `${label}: only-in-2B row with special characters`);
    const mt = flat("Month-wise").find((r) => r[0] === "Total")!;
    eq(mt[2], fin.totals.tax2b / 100, `${label}: month-wise ITC per 2B total`);
    eq(mt[4], fin.totals.taxBooks / 100, `${label}: month-wise ITC per books total`);
    const formulas = Object.keys(parts).filter((p) => /worksheets\/sheet\d+\.xml/.test(p)).reduce((n, p) => n + (strFromU8(parts[p]).match(/<f>/g) ?? []).length, 0);
    ok(formulas > 30, `${label}: totals and checks are live formulas (${formulas})`);
  }
  eq(reconReportFileName(finalize(rec, {}, { name: "T", on: "x" })), "Input_Reconciliation_Apr2025-May2025.xlsx", "file name carries the months covered");
  // An empty result still produces a valid file.
  const empty = finalize(reconcile([], [], 100), {}, { name: "T", on: "x" });
  const eb = buildReconReport({ firmName: "F", preparedBy: "T", generatedAt: new Date(), final: empty,
    file2b: { name: "a.xlsx", sheetName: "S", prepared: dummyPrep("gstr2b", []), columnsUsed: [] }, fileBooks: { name: "b.xlsx", sheetName: "S", prepared: dummyPrep("purchase", []), columnsUsed: [] }, reviewFinished: true });
  validateXlsx(eb, "empty recon report");
  eq(reconReportFileName(empty), "Input_Reconciliation.xlsx", "file name with no dates");
}

console.log("== Difference highlighting and similarity helpers ==");
{
  const d = diffChars("INV-45", "INV/45");
  eq(d.a.map((x) => [x.text, x.changed]), [["INV", false], ["-", true], ["45", false]], "hyphen versus slash is highlighted");
  eq(d.b.map((x) => [x.text, x.changed]), [["INV", false], ["/", true], ["45", false]], "and on the other side");
  eq(diffChars("A1", "A1").a.every((x) => !x.changed), true, "identical text has no highlight");
  eq(levenshtein("kitten", "sitting"), 3, "edit distance");
  eq(numberCore("2025/26/0007"), "7", "number core strips zeros and series");
  eq(numberCore("ABC"), "", "no digits, no core");
}

// ======================= Tool 1: output reconciliation =======================
console.log("== Output reconciliation: GSTR-1 vs sales register ==");
{
  const head = (cols: string[]): Cell[][] => [
    ["Summary"],
    ["No. of Recipients", "No. of Invoices", "Total Invoice Value", "Total Taxable Value", "Total Cess"],
    [3, 9, 0, 0, 0],
    cols,
  ];
  const INV = ["GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Reverse Charge", "Applicable % of Tax Rate", "Invoice Type", "E-Commerce GSTIN", "Rate", "Taxable Value", "Cess Amount"];
  const inv = (g: string, no: string, day: number, pos: string, rate: number, taxable: number): Cell[] =>
    [g, "Party", no, D(2025, 4, day), Math.round(taxable * (1 + rate / 100)), pos, "N", null, "Regular B2B", null, rate, taxable, 0];
  const b2bRows = [
    ...head(INV),
    inv(A, "INV-001", 5, "32-Kerala", 18, 10000),
    inv(B, "INV-002", 8, "29-Karnataka", 18, 20000),
    inv(A, "INV-003", 10, "32-Kerala", 18, 5000),
    inv(C, "INV-004", 12, "33-Tamil Nadu", 12, 8000),
    inv(A, "INV-005", 15, "32-Kerala", 18, 7000),
    inv(B, "INV-006", 18, "29-Karnataka", 18, 6000),
    inv(A, "INV-007", 20, "32-Kerala", 18, 1000),
    inv(A, "INV-007", 20, "32-Kerala", 12, 500),
    inv(A, "INV-009", 21, "32-Kerala", 18, 3000),
  ];
  const cdnr: Cell[][] = [
    ...head(["GSTIN/UIN of Recipient", "Receiver Name", "Note Number", "Note Date", "Note Type", "Place Of Supply", "Reverse Charge", "Note Supply Type", "Note Value", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount"]),
    [A, "Party", "CN-1", D(2025, 4, 22), "C", "32-Kerala", "N", "Regular B2B", 1180, null, 18, 1000, 0],
  ];
  const b2cl: Cell[][] = [
    ...head(["Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN"]),
    ["BL-1", D(2025, 4, 25), 177000, "29-Karnataka", null, 18, 150000, 0, null],
  ];
  const b2cs: Cell[][] = [
    ...head(["Type", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN"]),
    ["OE", "32-Kerala", null, 18, 40000, 0, null],
    ["OE", "32-Kerala", null, 5, 10000, 0, null],
  ];
  const exp: Cell[][] = [
    ...head(["Export Type", "Invoice Number", "Invoice date", "Invoice Value", "Port Code", "Shipping Bill Number", "Shipping Bill Date", "Rate", "Taxable Value", "Cess Amount"]),
    ["WOPAY", "EXP-1", D(2025, 4, 27), 50000, "INCOK1", "123", D(2025, 4, 27), 0, 50000, 0],
  ];
  const hsn: Cell[][] = [["HSN", "Description", "UQC", "Total Quantity", "Total Value", "Rate", "Taxable Value", "Integrated Tax Amount"], ["9983", "Services", "NOS", 1, 100, 18, 100, 18]];
  const gstr1Bytes = buildXlsx([
    { name: "Help Instruction", rows: [["Read me"]] },
    { name: "b2b,sez,de", rows: b2bRows },
    { name: "b2ba", rows: head(INV) },
    { name: "b2cl", rows: b2cl },
    { name: "b2cs", rows: b2cs },
    { name: "cdnr", rows: cdnr },
    { name: "exp", rows: exp },
    { name: "hsn", rows: hsn },
  ]);

  const sale = (vtype: string, no: string | null, day: number, g: string, name: string, taxable: number, igst: number, cgst: number, sgst: number): Cell[] =>
    [D(2025, 4, day), name, vtype, no, g || null, taxable, igst || null, cgst || null, sgst || null, taxable + igst + cgst + sgst];
  const salesRows: Cell[][] = [
    ["Dummy Traders"],
    ["Sales Register  1-Apr-25 to 30-Apr-25"],
    ["Date", "Particulars", "Vch Type", "Vch No.", "GSTIN/UIN", "Taxable Value", "IGST", "CGST", "SGST", "Gross Total"],
    sale("Sales", "INV-001", 5, A, "Alpha", 10000, 0, 900, 900),
    sale("Sales", "INV-002", 8, B, "Beta", 20000, 3600, 0, 0),
    sale("Sales", "INV-003", 10, A, "Alpha", 5500, 0, 495, 495),
    sale("Sales", "S-004", 12, C, "Gamma", 8000, 960, 0, 0),
    sale("Sales", "INV-006", 18, B, "Beta", 6000, 0, 540, 540),
    sale("Sales", "INV-007", 20, A, "Alpha", 1500, 0, 120, 120),
    sale("Sales", "INV-009", 21, "", "Alpha", 3000, 0, 270, 270),
    sale("Credit Note", "CN-1", 22, A, "Alpha", 1000, 0, 90, 90),
    sale("Sales", "BL-1", 25, "", "Walk in", 150000, 27000, 0, 0),
    sale("Sales", "C-101", 26, "", "Cash", 25000, 0, 2250, 2250),
    sale("Sales", "C-102", 26, "", "Cash", 15000, 0, 1350, 1350),
    sale("Sales", null, 26, "", "Cash", 10000, 0, 250, 250),
    sale("Sales", "EXP-1", 27, "", "Overseas", 50000, 0, 0, 0),
    sale("Sales", "INV-008", 28, C, "Gamma", 2000, 360, 0, 0),
  ];
  const salesBytes = buildXlsx([{ name: "Sales Register", rows: salesRows }]);

  const g1 = readXlsx(gstr1Bytes, "GSTR1_April.xlsx");
  const found = readGstr1Sheets(g1);
  const sec = Object.fromEntries(found.map((f) => [f.sheet.name, f.section]));
  eq([sec["b2b,sez,de"], sec["b2ba"], sec["b2cl"], sec["b2cs"], sec["cdnr"], sec["exp"], sec["hsn"]], ["b2b", "skip", "b2cl", "b2cs", "notes", "exports", "skip"], "each sheet is recognised by its name");
  ok(found.find((f) => f.sheet.name === "b2ba")!.amendment, "amendment sheet is flagged");

  const parts: Gstr1Part[] = found
    .filter((f) => f.section !== "skip")
    .map((f) => {
      const p = prepareGstr1Sheet(f, f.section);
      eq(p.prepared.missingColumns, [], `${f.sheet.name}: needed columns are found`);
      eq(p.prepared.counts.must, 0, `${f.sheet.name}: nothing blocks (${p.prepared.issues.filter((i) => i.severity === "must").map((i) => i.title)})`);
      return { fileName: g1.fileName, sheetName: f.sheet.name, section: f.section as Gstr1Part["section"], month: "2025-04", hasTaxColumns: p.hasTaxColumns, prepared: p.prepared, columnsUsed: [] };
    });
  eq(parts.map((p) => p.prepared.rows.length), [9, 1, 2, 1, 1], "rows per sheet");
  eq(guessReturnMonth(parts.map((p) => p.prepared)), "2025-04", "return month guessed from the invoice dates");

  const info = buildReturnRows(parts, "32");
  eq(info.blockers, [], "no blockers");
  const sumR = (f: (r: CleanRow) => number) => info.rows.reduce((s, r) => s + f(r), 0);
  eq(sumR((r) => r.taxable), 30950000, "GSTR-1 taxable value");
  eq(sumR((r) => r.igst + r.cgst + r.sgst), 4490000, "GSTR-1 tax worked out from rates");
  const cn = info.rows.find((r) => r.invoiceNo === "CN-1")!;
  eq([cn.taxable, cn.cgst, cn.sgst, cn.docType], [-100000, -9000, -9000, "Credit Note"], "credit note is negative");
  eq(info.rows.find((r) => r.invoiceNo === "EXP-1")!.igst, 0, "export without payment has no tax");

  const sWb = readXlsx(salesBytes, "Sales_April.xlsx");
  const top = rankSheets(sWb, "sales")[0];
  const sMap = guessMapping(top.table.headers);
  const sPrep = prepareTable(top.sheet, top.table, sMap, { kind: "sales", numberOptionalWithoutGstin: true });
  eq(sPrep.counts.must, 0, "a cash sale without a voucher number does not block");
  eq(prepareTable(top.sheet, top.table, sMap, { kind: "sales" }).counts.must, 1, "without the option it still blocks, as before");
  const bookRows = buildBookRows(sPrep.rows);
  eq(bookRows.reduce((s, r) => s + r.taxable, 0), 30500000, "books taxable value, credit note reducing it");

  const base = reconcileOutput(info.rows, bookRows, 100);
  eq(base.recon.proposals.map((p) => [p.a.invoiceNo, p.b.invoiceNo, p.reason]).sort(), [["INV-004", "S-004", "number-similar-amount-agrees"], ["INV-009", "INV-009", "gstin-differs"]], "near-matches proposed, including the missing GSTIN");
  const who = { name: "Tester", on: "2026-01-01" };
  const pendingR = finalizeOutput(base, {}, who);
  eq(pendingR.tieOut, { ok: true, differences: [] }, "ties out before review");
  eq(pendingR.unexplained, { taxable: 0, tax: 0 }, "nothing unexplained before review");

  const same: Record<string, Decision> = Object.fromEntries(base.recon.proposals.map((p) => [p.id, { choice: "same" as const, remark: "" }]));
  const r = finalizeOutput(base, same, who);
  eq(r.tieOut, { ok: true, differences: [] }, "ties out after review");
  eq([r.final.matched.length, r.final.differences.length, r.final.manual.length, r.final.only2b.length, r.final.onlyBooks.length], [5, 1, 2, 1, 1], "groups: matched, differ, confirmed, only GSTR-1, only books");
  eq([r.totals.ret.taxable - r.totals.books.taxable, r.totals.ret.tax - r.totals.books.tax], [450000, 81000], "overall difference");
  eq(r.causes.map((c) => [c.key, c.taxable, c.tax]), [["onlyReturn", 700000, 126000], ["onlyBooks", -200000, -36000], ["differences", -50000, -9000], ["pending", 0, 0], ["manual", 0, 0], ["withinTolerance", 0, 0], ["unregistered", 0, 0]], "difference split into causes");
  eq([r.unregistered.ret.taxable, r.unregistered.books.taxable, r.unregistered.ret.tax, r.unregistered.books.tax], [25000000, 25000000, 3470000, 3470000], "sales without GSTIN agree in total");
  eq(r.headMismatch.length, 1, "IGST against CGST/SGST is flagged");
  eq(r.months.map((m) => [m.label, m.ret.tax, m.books.tax]), [["Apr 2025", 4490000, 4409000]], "month-wise");
  eq(r.unregistered.byRate.map((l) => [l.label, l.ret.taxable, l.books.taxable]), [["0%", 5000000, 5000000], ["5%", 1000000, 1000000], ["18%", 19000000, 19000000]], "sales without GSTIN by rate");

  // Rejecting the missing-GSTIN pair sends the books row back to the totals.
  const gp = base.recon.proposals.find((p) => p.reason === "gstin-differs")!;
  const rj = finalizeOutput(base, { ...same, [gp.id]: { choice: "different", remark: "cash sale" } }, who);
  eq(rj.tieOut, { ok: true, differences: [] }, "ties out after a rejection");
  eq([rj.final.only2b.length, rj.final.onlyBooks.length, rj.unregistered.books.taxable - r.unregistered.books.taxable], [2, 1, 300000], "rejected books row is compared with sales without GSTIN");

  // Month moved: the same GSTR-1 filed for May against April books.
  const may = finalizeOutput(reconcileOutput(buildReturnRows(parts.map((p) => ({ ...p, month: "2025-05" })), "32").rows, bookRows), same, who);
  eq(may.months.map((m) => [m.label, m.ret.tax !== 0, m.books.tax !== 0]), [["Apr 2025", false, true], ["May 2025", true, false]], "GSTR-1 in its return month, books in the invoice month");
  eq(may.timing, 8, "matched invoices reported in another month are counted");
  eq(may.tieOut.ok, true, "still ties out across months");

  // Blockers are reported, not guessed round.
  ok(buildReturnRows(parts.map((p) => ({ ...p, month: "" })), "32").blockers.some((b) => /return month/.test(b)), "a missing return month blocks");
  const other = buildReturnRows(parts, "29");
  eq(other.rows.find((x) => x.invoiceNo === "INV-001")!.igst, 180000, "for a Karnataka business the Kerala sale is inter-state");

  // ---- report ----
  const ctx = {
    firmName: "Test Firm", preparedBy: "Tester", generatedAt: new Date(), result: r, parts, returnInfo: info, bookRows,
    books: { name: "Sales_April.xlsx", sheetName: "Sales Register", prepared: sPrep, columnsUsed: ["Taxable ← F"] },
    ownState: "32", tolerance: 100,
  };
  const bytes = buildOutputReport(ctx);
  validateXlsx(bytes, "output report");
  const back = readXlsx(bytes, "r.xlsx");
  eq(back.sheets.map((s) => s.name), ["Summary", "Month-wise", "Sales without GSTIN", "Matched", "Matched with differences", "Tax head differs", "Manually confirmed", "Only in GSTR-1", "Only in books", "Pending review", "Data checks"], "report sheets");
  const flat = (n: string) => back.sheets.find((s) => s.name === n)!.rows;
  const summary = flat("Summary");
  eq(summary.find((x) => x[0] === "Unexplained")!.slice(1, 3), [0, 0], "report: nothing unexplained");
  eq(summary.find((x) => x[0] === "Total tax")!.slice(1, 4), [44900, 44090, 810], "report: tax at a glance");
  eq(flat("Matched").filter((x) => typeof x[0] === "string" && x[0].startsWith("Total")).length, 1, "report: matched sheet has its total");
  eq(flat("Only in GSTR-1").some((x) => x[2] === "INV-005"), true, "report: the unmatched invoice is listed");
  eq(outputReportFileName(r), "Output_Reconciliation_Apr2025.xlsx", "report file name");
  const none = finalizeOutput(reconcileOutput([], []), {}, who);
  validateXlsx(buildOutputReport({ ...ctx, result: none, parts: [], returnInfo: buildReturnRows([], "32"), bookRows: [] }), "empty output report");

  // ---- random data must always tie out ----
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  let failed = 0;
  for (let t = 0; t < 60; t++) {
    const mk = (i: number, side: "r" | "b"): CleanRow => {
      const g = [A, B, C, "", ""][rnd(5)];
      const row = R({ gstin: g, invoiceNo: (rnd(3) ? "INV-" : "S-") + rnd(40), taxable: (rnd(9) - 1) * 10000, date: `2025-0${4 + rnd(3)}-1${rnd(9)}` });
      return side === "r" ? ({ ...row, period: `2025-0${4 + rnd(3)}`, section: g ? "b2b" : "b2cs", headUnknown: false } as ReturnRow) : row;
    };
    const rr = Array.from({ length: 5 + rnd(60) }, (_, i) => mk(i, "r")) as ReturnRow[];
    const bb = Array.from({ length: 5 + rnd(60) }, (_, i) => mk(i, "b"));
    const bs = reconcileOutput(rr, bb, [0, 100, 1000][rnd(3)]);
    const dec: Record<string, Decision> = {};
    for (const p of bs.recon.proposals) if (rnd(4)) dec[p.id] = { choice: (["same", "different", "skip"] as const)[rnd(3)], remark: "" };
    const out = finalizeOutput(bs, dec, who);
    if (!out.tieOut.ok) {
      failed++;
      if (failed === 1) console.log(out.tieOut.differences);
    }
  }
  eq(failed, 0, "60 random data sets all tie out");

  if (process.env.GST_TEST_OUT) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fsw = require("node:fs") as typeof import("node:fs");
    fsw.writeFileSync(process.env.GST_TEST_OUT + "/GSTR1_output_dummy.xlsx", gstr1Bytes);
    fsw.writeFileSync(process.env.GST_TEST_OUT + "/Tally_sales_output_dummy.xlsx", salesBytes);
  }
}

// Optional: save the dummy workbooks so they can be opened by hand in the browser tool.
if (process.env.GST_TEST_OUT) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fsw = require("node:fs") as typeof import("node:fs");
  fsw.writeFileSync(process.env.GST_TEST_OUT + "/GSTR2B_dummy.xlsx", buildXlsx([{ name: "Read me", rows: [["Instructions"]] }, { name: "B2B", rows: b2b, merges: ["C5:F5", "K5:N5", "A5:A6", "B5:B6", "G5:G6", "H5:H6", "I5:I6", "J5:J6", "O5:O6", "P5:P6", "Q5:Q6"] }]));
  fsw.writeFileSync(process.env.GST_TEST_OUT + "/Tally_purchase_dummy.xlsx", buildXlsx([{ name: "Purchase Register", rows: tally }]));
}

console.log(`\n${passes} checks passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
