import { strToU8, zipSync } from "fflate";

// A small .xlsx writer for the GST reports: styled cells, real formulas (with
// their values stored too, so every viewer shows numbers), merged cells,
// frozen headers, column widths and print setup. Runs in the browser.

const NAVY = "1F2A44";

type Align = "left" | "center" | "right";
interface StyleSpec {
  bold?: boolean;
  italic?: boolean;
  size?: number;
  color?: string;
  fill?: string;
  border?: boolean;
  fmt?: "money" | "int" | "date";
  align?: Align;
  wrap?: boolean;
  valign?: "top" | "center";
}

export const STYLES = {
  default: {},
  title: { bold: true, size: 16, color: NAVY },
  subtitle: { italic: true, color: "5B6577" },
  section: { bold: true, size: 12, color: NAVY },
  header: { bold: true, color: "FFFFFF", fill: NAVY, border: true, align: "center", wrap: true, valign: "center" },
  label: { bold: true, border: true, fill: "F3F4F7" },
  text: { border: true },
  textWrap: { border: true, wrap: true, valign: "top" },
  textCenter: { border: true, align: "center" },
  money: { border: true, fmt: "money" },
  int: { border: true, fmt: "int" },
  date: { border: true, fmt: "date", align: "center" },
  totalLabel: { bold: true, border: true, fill: "E4E7EE" },
  totalMoney: { bold: true, border: true, fill: "E4E7EE", fmt: "money" },
  totalInt: { bold: true, border: true, fill: "E4E7EE", fmt: "int" },
  good: { bold: true, border: true, fill: "E3F4E7", color: "1E7B34", align: "center" },
  warn: { bold: true, border: true, fill: "FFF3D6", color: "8A5A00", align: "center" },
  bad: { bold: true, border: true, fill: "FDE4E4", color: "B42318", align: "center" },
  must: { border: true, fill: "FDE4E4", color: "B42318" },
  review: { border: true, fill: "FFF3D6", color: "8A5A00" },
  info: { border: true, fill: "E5F1FB", color: "1B5E96" },
  note: { italic: true, color: "5B6577", wrap: true, valign: "top" },
} satisfies Record<string, StyleSpec>;

export type StyleName = keyof typeof STYLES;

export interface WCell {
  /** The value to show. For a formula this is the stored result. */
  v?: string | number | null;
  /** A formula without the leading "=". */
  f?: string;
  s?: StyleName;
}
export type CellInput = WCell | string | number | null | undefined;

export interface WSheet {
  name: string;
  rows: CellInput[][];
  colWidths?: number[];
  /** Rows and columns to keep in view while scrolling. */
  freeze?: { rows?: number; cols?: number };
  merges?: string[];
  rowHeights?: Record<number, number>;
  landscape?: boolean;
  tabColor?: string;
  /** Filter buttons over this range, e.g. "A5:L400". */
  autoFilter?: string;
  hideGrid?: boolean;
}

const MONEY_FMT = "[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00";
const DATE_FMT = "dd\\-mm\\-yyyy";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Characters XML cannot hold are dropped rather than writing a file Excel refuses.
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");

export function colName(index: number): string {
  let s = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export function isoToSerial(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
}

function safeSheetName(name: string, used: Set<string>): string {
  let n = name.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Sheet";
  let i = 2;
  while (used.has(n.toLowerCase())) n = `${n.slice(0, 28)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
}

export function writeXlsx(sheets: WSheet[], meta: { title?: string; creator?: string } = {}): Uint8Array {
  // ---- style tables ----
  const fonts: string[] = [`<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>`];
  const fills: string[] = [`<fill><patternFill patternType="none"/></fill>`, `<fill><patternFill patternType="gray125"/></fill>`];
  const borders: string[] = [
    `<border><left/><right/><top/><bottom/><diagonal/></border>`,
    `<border><left style="thin"><color rgb="FFC9CED8"/></left><right style="thin"><color rgb="FFC9CED8"/></right><top style="thin"><color rgb="FFC9CED8"/></top><bottom style="thin"><color rgb="FFC9CED8"/></bottom><diagonal/></border>`,
  ];
  const fontIdx = new Map<string, number>();
  const fillIdx = new Map<string, number>();
  const xfs: string[] = [`<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`];
  const styleIndex = new Map<StyleName, number>([["default", 0]]);

  const fmtId = { money: 164, date: 165, int: 3 } as const;

  function styleId(name: StyleName): number {
    const hit = styleIndex.get(name);
    if (hit !== undefined) return hit;
    const spec = STYLES[name] as StyleSpec;
    const fontXml = `<font>${spec.bold ? "<b/>" : ""}${spec.italic ? "<i/>" : ""}<sz val="${spec.size ?? 11}"/>${
      spec.color ? `<color rgb="FF${spec.color}"/>` : ""
    }<name val="Calibri"/><family val="2"/></font>`;
    let fontId = fontIdx.get(fontXml);
    if (fontId === undefined) {
      fontId = fonts.push(fontXml) - 1;
      fontIdx.set(fontXml, fontId);
    }
    let fillId = 0;
    if (spec.fill) {
      const fillXml = `<fill><patternFill patternType="solid"><fgColor rgb="FF${spec.fill}"/><bgColor indexed="64"/></patternFill></fill>`;
      const f = fillIdx.get(fillXml);
      fillId = f ?? fills.push(fillXml) - 1;
      fillIdx.set(fillXml, fillId);
    }
    const numFmtId = spec.fmt ? fmtId[spec.fmt] : 0;
    const align =
      spec.align || spec.wrap || spec.valign
        ? `<alignment${spec.align ? ` horizontal="${spec.align}"` : ""} vertical="${spec.valign ?? "center"}"${spec.wrap ? ' wrapText="1"' : ""}/>`
        : "";
    const xf = `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${spec.border ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${align ? ' applyAlignment="1">' + align + "</xf>" : "/>"}`;
    const id = xfs.push(xf) - 1;
    styleIndex.set(name, id);
    return id;
  }

  // ---- shared strings ----
  const sst: string[] = [];
  const sstIdx = new Map<string, number>();
  const sstId = (s: string) => {
    const t = clean(s);
    let i = sstIdx.get(t);
    if (i === undefined) {
      i = sst.push(t) - 1;
      sstIdx.set(t, i);
    }
    return i;
  };

  // ---- sheets ----
  const usedNames = new Set<string>();
  const sheetNames: string[] = [];
  const sheetXml = sheets.map((sh) => {
    sheetNames.push(safeSheetName(sh.name, usedNames));
    let maxCol = 0;
    let rowsXml = "";
    sh.rows.forEach((row, r) => {
      let cells = "";
      row.forEach((input, c) => {
        if (input === null || input === undefined) return;
        const cell: WCell = typeof input === "object" ? input : { v: input };
        const style = cell.s ? styleId(cell.s) : 0;
        const ref = colName(c) + (r + 1);
        maxCol = Math.max(maxCol, c + 1);
        const sAttr = style ? ` s="${style}"` : "";
        if (cell.f !== undefined) {
          if (typeof cell.v === "string") cells += `<c r="${ref}"${sAttr} t="str"><f>${esc(cell.f)}</f><v>${esc(clean(cell.v))}</v></c>`;
          else cells += `<c r="${ref}"${sAttr}><f>${esc(cell.f)}</f>${typeof cell.v === "number" ? `<v>${cell.v}</v>` : ""}</c>`;
        } else if (typeof cell.v === "number") {
          cells += Number.isFinite(cell.v) ? `<c r="${ref}"${sAttr}><v>${cell.v}</v></c>` : `<c r="${ref}"${sAttr}/>`;
        } else if (typeof cell.v === "string" && cell.v !== "") {
          cells += `<c r="${ref}"${sAttr} t="s"><v>${sstId(cell.v)}</v></c>`;
        } else if (style) {
          cells += `<c r="${ref}"${sAttr}/>`;
        }
      });
      const ht = sh.rowHeights?.[r + 1];
      if (cells || ht) rowsXml += `<row r="${r + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ""}>${cells}</row>`;
    });

    const freeze = sh.freeze;
    let pane = "";
    if (freeze && (freeze.rows || freeze.cols)) {
      const x = freeze.cols ?? 0;
      const y = freeze.rows ?? 0;
      const active = x && y ? "bottomRight" : y ? "bottomLeft" : "topRight";
      pane = `<pane${x ? ` xSplit="${x}"` : ""}${y ? ` ySplit="${y}"` : ""} topLeftCell="${colName(x)}${y + 1}" activePane="${active}" state="frozen"/><selection pane="${active}"/>`;
    }
    const cols = sh.colWidths?.length
      ? `<cols>${sh.colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
      : "";
    const merges = sh.merges?.length
      ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      : "";
    const lastRow = Math.max(1, sh.rows.length);
    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheetPr>${sh.tabColor ? `<tabColor rgb="FF${sh.tabColor}"/>` : ""}<pageSetUpPr fitToPage="1"/></sheetPr>` +
      `<dimension ref="A1:${colName(Math.max(0, maxCol - 1))}${lastRow}"/>` +
      `<sheetViews><sheetView workbookViewId="0"${sh.hideGrid ? ' showGridLines="0"' : ""}>${pane}</sheetView></sheetViews>` +
      `<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rowsXml}</sheetData>` +
      (sh.autoFilter ? `<autoFilter ref="${sh.autoFilter}"/>` : "") +
      `${merges}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>` +
      `<pageSetup paperSize="9" orientation="${sh.landscape === false ? "portrait" : "landscape"}" fitToWidth="1" fitToHeight="0"/>` +
      `<headerFooter><oddFooter>&amp;L&amp;A&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter></worksheet>`
    );
  });

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="2"><numFmt numFmtId="164" formatCode="${esc(MONEY_FMT)}"/><numFmt numFmtId="165" formatCode="${esc(DATE_FMT)}"/></numFmts>` +
    `<fonts count="${fonts.length}">${fonts.join("")}</fonts><fills count="${fills.length}">${fills.join("")}</fills>` +
    `<borders count="${borders.length}">${borders.join("")}</borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/></styleSheet>`;

  const sstXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sst.length}" uniqueCount="${sst.length}">` +
    sst.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join("") +
    `</sst>`;

  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const n = sheets.length;
  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}">` +
    `<workbookPr/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews><sheets>` +
    sheetNames.map((nm, i) => `<sheet name="${esc(nm)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
    `</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
  const workbookRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
    `<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId${n + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const rootRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  const core =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${esc(clean(meta.title ?? "Report"))}</dc:title><dc:creator>${esc(clean(meta.creator ?? ""))}</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</dcterms:created></cp:coreProperties>`;

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(contentTypes),
    "_rels/.rels": strToU8(rootRels),
    "docProps/core.xml": strToU8(core),
    "xl/workbook.xml": strToU8(workbookXml),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRels),
    "xl/styles.xml": strToU8(stylesXml),
    "xl/sharedStrings.xml": strToU8(sstXml),
  };
  sheetXml.forEach((x, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(x)));
  return zipSync(files, { level: 6 });
}
