import { FIELDS, FIELD_BY_KEY, normHeader, requiredFields, scoreHeader } from "./fields";
import type { ColumnMapping, FieldKey, FileKind } from "./types";

/** Guesses which column holds which field from the header wording. The staff member confirms it. */
export function guessMapping(headers: string[]): ColumnMapping {
  const norms = headers.map((h) => normHeader(h));
  const candidates: { col: number; field: FieldKey; score: number; weak: boolean }[] = [];

  for (const field of FIELDS) {
    let strongFound = false;
    for (let c = 0; c < norms.length; c++) {
      const s = scoreHeader(field, norms[c]);
      if (s > 0) {
        candidates.push({ col: c, field: field.key, score: s, weak: false });
        strongFound = true;
      }
    }
    if (!strongFound && field.weakPhrases) {
      for (let c = 0; c < norms.length; c++) {
        const s = scoreHeader(field, norms[c], true);
        if (s > 0) candidates.push({ col: c, field: field.key, score: s, weak: true });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.col - b.col);

  const mapping: ColumnMapping = {};
  const claimed = new Set<number>();
  for (const cand of candidates) {
    if (claimed.has(cand.col)) continue;
    const def = FIELD_BY_KEY[cand.field];
    if (!def.multi && mapping[cand.field]?.length) continue;
    mapping[cand.field] = [...(mapping[cand.field] ?? []), cand.col];
    claimed.add(cand.col);
  }
  for (const key of Object.keys(mapping) as FieldKey[]) mapping[key]!.sort((a, b) => a - b);
  return mapping;
}

/** Required columns not mapped yet, as plain-language labels. */
export function missingColumns(mapping: ColumnMapping, kind: FileKind, summaryRows = false): string[] {
  const missing: string[] = [];
  // A summary sheet (GSTR-1 B2C small) has no invoice numbers or dates.
  for (const key of summaryRows ? (["taxable"] as FieldKey[]) : requiredFields(kind)) {
    if (!mapping[key]?.length) missing.push(FIELD_BY_KEY[key].label);
  }
  const hasTax = !!(mapping.igst?.length || mapping.cgst?.length || mapping.sgst?.length);
  const needsTax = kind === "gstr1" ? !hasTax && !mapping.rate?.length : !hasTax;
  if (needsTax) missing.push(kind === "gstr1" ? "Tax amounts or tax rate" : "Tax amounts (IGST, CGST or SGST)");
  return missing;
}
