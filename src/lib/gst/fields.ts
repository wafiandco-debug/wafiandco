import type { FieldDef, FieldKey, FileKind } from "./types";

// Header wording is matched after tidying the text: lower case, punctuation and
// brackets turned into spaces, "%" written as "pct". So "Invoice Value(₹)" is
// compared as "invoice value" and "State/UT Tax(₹)" as "state ut tax".

export const FIELDS: FieldDef[] = [
  {
    key: "gstin",
    label: "Party GSTIN",
    type: "text",
    multi: false,
    phrases: [
      "gstin of supplier", "gstin uin of recipient", "gstin of recipient", "gstin of customer",
      "supplier gstin", "customer gstin", "party gstin", "gstin uin", "gstin", "gstn",
      "gst registration no", "gst number", "gst no",
    ],
    exclude: ["e commerce", "ecommerce"],
    help: "The supplier's GSTIN in purchase files, the customer's GSTIN in sales files.",
  },
  {
    key: "partyName",
    label: "Party name",
    type: "text",
    multi: false,
    phrases: [
      "trade legal name", "trade name", "legal name", "receiver name", "supplier name",
      "customer name", "party name", "name of party", "name of the party", "name of recipient",
      "buyer name", "name of supplier", "name of customer", "particulars", "party", "supplier", "customer", "name",
    ],
    help: "Supplier or customer name.",
  },
  {
    key: "invoiceNo",
    label: "Invoice number",
    type: "text",
    multi: false,
    phrases: [
      "supplier invoice no", "invoice number", "invoice no", "invoice num", "inv number", "inv no",
      "bill number", "bill no", "voucher number", "voucher no", "vch no", "document number",
      "document no", "doc no", "ref no", "note refund voucher number", "note number", "note no", "invoice",
    ],
    exclude: ["date", "value", "type", "amount"],
    help: "The invoice, bill or voucher number.",
  },
  {
    key: "invoiceDate",
    label: "Invoice date",
    type: "date",
    multi: false,
    phrases: [
      "invoice date", "inv date", "bill date", "voucher date", "document date", "doc date",
      "date of invoice", "note refund voucher date", "note date", "date",
    ],
    exclude: ["filing", "irn", "due", "period", "e way", "ewb", "update"],
    help: "The date on the invoice.",
  },
  {
    key: "invoiceValue",
    label: "Invoice value",
    type: "amount",
    multi: false,
    phrases: [
      "total invoice value", "invoice value", "gross total", "invoice amount", "bill amount",
      "document value", "bill value", "total value", "gross amount", "note refund voucher value", "note value",
    ],
    help: "Total of the invoice including tax. Optional, but it lets the tool check the arithmetic.",
  },
  {
    key: "taxable",
    label: "Taxable value",
    type: "amount",
    multi: true,
    phrases: [
      "taxable value", "taxable amount", "taxable", "assessable value", "basic value",
      "basic amount", "base amount", "net amount",
    ],
    weakPhrases: ["sales", "purchase", "purchases"],
    exact: ["value"],
    exclude: [
      "cgst", "sgst", "igst", "utgst", "cess", "tax amount", "duty", "tcs", "tds", "return",
      "register", "particulars", "voucher", "type", "ref", "gstin", "total tax",
    ],
    help: "Value before tax. In accounts exports with one column per sales or purchase ledger, add them all.",
  },
  {
    key: "igst",
    label: "IGST",
    type: "amount",
    multi: true,
    phrases: ["integrated tax", "integrated gst", "igst amount", "output igst", "input igst", "igst"],
    exclude: ["rate", "applicable", "reason"],
    help: "Integrated tax amount.",
  },
  {
    key: "cgst",
    label: "CGST",
    type: "amount",
    multi: true,
    phrases: ["central tax", "central gst", "cgst amount", "output cgst", "input cgst", "cgst"],
    exclude: ["rate", "applicable", "reason"],
    help: "Central tax amount.",
  },
  {
    key: "sgst",
    label: "SGST / UTGST",
    type: "amount",
    multi: true,
    phrases: [
      "state ut tax", "state tax", "state gst", "sgst utgst", "sgst amount", "output sgst",
      "input sgst", "sgst", "utgst",
    ],
    exclude: ["rate", "applicable", "reason"],
    help: "State or Union Territory tax amount.",
  },
  {
    key: "cess",
    label: "Cess",
    type: "amount",
    multi: true,
    phrases: ["cess amount", "cess"],
    exclude: ["rate", "applicable", "reason"],
    help: "Compensation cess amount, if any.",
  },
  {
    key: "rate",
    label: "Tax rate %",
    type: "rate",
    multi: false,
    phrases: ["goods and services tax rate", "gst rate", "tax rate", "rate of tax", "gst pct", "tax pct", "rate"],
    exact: ["rate pct"],
    exclude: ["applicable", "cess"],
    help: "GST rate in percent. If the file has no rate, it is worked out from the tax.",
  },
  {
    key: "pos",
    label: "Place of supply",
    type: "text",
    multi: false,
    phrases: ["place of supply", "state of supply", "place of sup", "pos"],
    help: "State where the supply is made.",
  },
  {
    key: "reverseCharge",
    label: "Reverse charge",
    type: "text",
    multi: false,
    phrases: ["supply attract reverse charge", "reverse charge", "rev charge", "rcm"],
    help: "Whether reverse charge applies (Y/N).",
  },
  {
    key: "docType",
    label: "Document type",
    type: "text",
    multi: false,
    phrases: ["invoice type", "document type", "note type", "export type", "voucher type", "vch type", "doc type", "type of document"],
    help: "Invoice, credit note or debit note.",
  },
  {
    key: "itc",
    label: "ITC availability",
    type: "text",
    multi: false,
    phrases: ["itc availability", "itc available", "eligible itc", "itc"],
    help: "Whether input tax credit is shown as available in GSTR-2B.",
  },
  {
    key: "period",
    label: "Return period",
    type: "text",
    multi: false,
    phrases: ["gstr 1 1a iff gstr 5 period", "gstr 1 period", "filing period", "return period", "tax period", "period"],
    help: "The return period the supplier reported the invoice in.",
  },
];

export const FIELD_BY_KEY: Record<FieldKey, FieldDef> = Object.fromEntries(
  FIELDS.map((f) => [f.key, f]),
) as Record<FieldKey, FieldDef>;

export const KIND_LABELS: Record<FileKind, string> = {
  gstr1: "GSTR-1 (sales as filed)",
  gstr2b: "GSTR-2B (purchases as reported by suppliers)",
  sales: "Sales register from the accounts",
  purchase: "Purchase register from the accounts",
};

/** Tidies header text so wording can be compared whatever the punctuation. */
export function normHeader(text: string): string {
  const t = text
    .toLowerCase()
    .replace(/%/g, " pct ")
    .replace(/[₹()[\]{}/\\\-–—_.,:;*#@&|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return ` ${t} `;
}

/** 0 when the header does not belong to the field; otherwise a score (longer wording scores higher). */
export function scoreHeader(field: FieldDef, headerNorm: string, weak = false): number {
  if (field.exclude?.some((w) => headerNorm.includes(` ${w} `))) return 0;
  if (!weak) {
    if (field.exact?.some((w) => headerNorm.trim() === w)) return 15;
    let best = 0;
    for (const p of field.phrases) {
      if (headerNorm.includes(` ${p} `) && p.length > best) best = p.length;
    }
    return best;
  }
  let best = 0;
  for (const p of field.weakPhrases ?? []) {
    if (headerNorm.includes(` ${p} `) && p.length > best) best = p.length;
  }
  // Weak matches stay below any real header wording.
  return best ? Math.min(best, 5) : 0;
}

/** Columns every file of this kind needs before it can be checked. */
export function requiredFields(kind: FileKind): FieldKey[] {
  const base: FieldKey[] = ["invoiceNo", "invoiceDate", "taxable"];
  return kind === "gstr2b" || kind === "purchase" ? ["gstin", ...base] : base;
}
