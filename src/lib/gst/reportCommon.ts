import { KIND_LABELS } from "./fields";
import type { PreparedTable } from "./types";
import type { CellInput } from "./writeXlsx";

const LABEL = { must: "Must fix", review: "Review", info: "Information" } as const;
const CHANGES: Record<string, string> = {
  "gstin-cleaned": "GSTINs tidied",
  "invoice-no-cleaned": "Invoice numbers tidied",
  "date-converted": "Dates converted",
  "amount-converted": "Amounts converted from text",
  "text-cleaned": "Names tidied",
};
const REASONS: Record<string, string> = {
  total: "Total row",
  "repeated-header": "Repeated heading",
  note: "Heading or note",
  "no-data": "No invoice number and no amounts",
};

/** Settings lines for one loaded file: type, sheet and which column was used for what. */
export function fileSettingsRows(prepared: PreparedTable, sheetName: string, fileName: string, columnsUsed: string[]): CellInput[][] {
  return [
    [{ v: "File", s: "label" }, { v: fileName, s: "text" }],
    [{ v: "File type", s: "label" }, { v: KIND_LABELS[prepared.kind], s: "text" }],
    [{ v: "Source sheet", s: "label" }, { v: sheetName, s: "text" }],
    ...columnsUsed.map((line): CellInput[] => [{ v: "Column", s: "label" }, { v: line, s: "text" }]),
  ];
}

/** Control totals, issues, tidy-up counts and rows set aside for one loaded file. */
export function fileCheckRows(prepared: PreparedTable): CellInput[][] {
  const c = prepared.controls;
  const rows: CellInput[][] = [];
  rows.push([{ v: "Control totals", s: "section" }]);
  rows.push([{ v: "Rows read below the headings", s: "label" }, { v: c.rowsRead, s: "int" }]);
  rows.push([{ v: "Rows used", s: "label" }, { v: c.rowsUsed, s: "int" }]);
  rows.push([{ v: "Set aside: total or sub-total rows", s: "label" }, { v: c.excluded.total, s: "int" }]);
  rows.push([{ v: "Set aside: repeated headings", s: "label" }, { v: c.excluded["repeated-header"], s: "int" }]);
  rows.push([{ v: "Set aside: headings or notes", s: "label" }, { v: c.excluded.note, s: "int" }]);
  rows.push([{ v: "Set aside: no invoice number and no amounts", s: "label" }, { v: c.excluded["no-data"], s: "int" }]);
  rows.push([{ v: "Blank rows skipped", s: "label" }, { v: c.blankRows, s: "int" }]);
  rows.push([
    { v: "File's own total row", s: "label" },
    {
      v: c.totalsAgree === null ? "The file has no total row" : c.totalsAgree ? "Agrees with the rows used" : "DIFFERS from the rows used",
      s: c.totalsAgree === false ? "bad" : "text",
    },
  ]);
  rows.push([]);
  rows.push([{ v: "Issues found", s: "section" }]);
  rows.push(["Level", "Issue", "Source row", "Detail"].map((h) => ({ v: h, s: "header" as const })));
  let listed = 0;
  for (const g of prepared.issues) {
    for (const r of g.rows) {
      if (listed++ >= 5000) break;
      rows.push([{ v: LABEL[g.severity], s: g.severity }, { v: g.title, s: "text" }, { v: r.row, s: "int" }, { v: r.detail ?? "", s: "text" }]);
    }
  }
  if (listed === 0) rows.push([{ v: "No issues found", s: "good" }]);
  rows.push([]);
  rows.push([{ v: "Changes made while tidying (counts)", s: "section" }]);
  for (const [k, n] of Object.entries(prepared.changeCounts)) rows.push([{ v: CHANGES[k] ?? k, s: "label" }, { v: n, s: "int" }]);
  if (prepared.excluded.length) {
    rows.push([]);
    rows.push([{ v: "Rows set aside", s: "section" }]);
    rows.push(["Source row", "Reason", "What the row held"].map((h) => ({ v: h, s: "header" as const })));
    for (const e of prepared.excluded.slice(0, 2000)) rows.push([{ v: e.row, s: "int" }, { v: REASONS[e.reason], s: "text" }, { v: e.preview, s: "text" }]);
  }
  return rows;
}
