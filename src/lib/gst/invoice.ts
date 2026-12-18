/** Tidy version of an invoice number for display: trimmed, single spaces, no ".0" from Excel numbers. */
export function cleanInvoiceNo(raw: string | number): string {
  if (typeof raw === "number") {
    return Number.isInteger(raw) ? String(raw) : String(raw);
  }
  return raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Key used to compare invoice numbers between files. It removes everything that
 * is only punctuation or padding, so "INV-0045", "INV/45" and "inv 45" all give
 * "INV45". It does not decide that two different numbers are the same invoice;
 * the matching step does that, and asks a person when unsure.
 */
export function invoiceKey(invoiceNo: string): string {
  return invoiceNo
    .toUpperCase()
    .replace(/\d+/g, (digits) => digits.replace(/^0+(?=\d)/, ""))
    .replace(/[^0-9A-Z]/g, "");
}
