import type { CleanRow } from "./types";

// Input reconciliation: GSTR-2B against the purchase register.
// All amounts are whole paise. Matching never guesses silently: exact matches are
// made by the tool, near-matches are only proposed, and a person decides them.

export type DocKind = "invoice" | "credit";

/** One invoice (or credit note) on one side, with its rows added together. */
export interface Doc {
  id: string;
  side: "gstr2b" | "gstr1" | "books";
  gstin: string;
  partyName: string;
  invoiceNo: string;
  invoiceKey: string;
  kind: DocKind;
  date: string | null;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  /** IGST + CGST + SGST + cess. */
  tax: number;
  /** "ITC available" status as shown in GSTR-2B. */
  itc: string;
  period: string;
  /** Row numbers in the source file. More than one means rows were added together. */
  srcRows: number[];
  /** "file · sheet row n" for each row, when rows come from several sheets. */
  srcRefs?: string[];
}

export type PairReason =
  | "number-similar-amount-agrees"
  | "number-similar-amount-differs"
  | "amount-agrees-number-differs"
  | "gstin-differs";

export const REASON_TEXT: Record<PairReason, string> = {
  "number-similar-amount-agrees": "Invoice number is similar and the amounts agree",
  "number-similar-amount-differs": "Invoice number is similar but the amounts differ",
  "amount-agrees-number-differs": "Same supplier and amounts, but a different invoice number",
  "gstin-differs": "Same invoice number and amounts, but a different supplier GSTIN",
};

/** A GSTR-2B document paired with a books document. */
export interface Pair {
  /** Stable key for saving decisions. */
  id: string;
  a: Doc;
  b: Doc;
  /** 2B minus books. */
  taxableDiff: number;
  taxDiff: number;
}

export interface Proposal extends Pair {
  reason: PairReason;
  /** How many other books documents could also have matched. */
  otherCandidates: number;
}

export interface Decision {
  choice: "same" | "different" | "skip";
  remark: string;
}

export interface Reviewed extends Pair {
  reason: PairReason;
  remark: string;
  by: string;
  on: string;
}

export interface ReconResult {
  tolerance: number;
  docs2b: Doc[];
  docsBooks: Doc[];
  matched: Pair[];
  differences: Pair[];
  proposals: Proposal[];
  only2b: Doc[];
  onlyBooks: Doc[];
}

// ---------------------------------------------------------------- building docs

function isCredit(row: CleanRow): boolean {
  return /credit|\bcdn|\bcn\b/i.test(row.docType) || row.taxable < 0;
}

/** A credit note entered with positive figures is turned negative, so that it reduces the totals. */
export function signCreditNotes<T extends CleanRow>(rows: T[]): T[] {
  return rows.map((r) =>
    isCredit(r) && r.taxable > 0 ? { ...r, taxable: -r.taxable, igst: -r.igst, cgst: -r.cgst, sgst: -r.sgst, cess: -r.cess } : r,
  );
}

/** Adds the rows of one side into documents, with credit notes negative on both sides. */
export function buildDocs(rows: CleanRow[], side: Doc["side"]): Doc[] {
  const map = new Map<string, Doc>();
  for (const r of signCreditNotes(rows)) {
    const credit = isCredit(r);
    const key = `${r.gstin}|${r.invoiceKey}|${credit ? "c" : "i"}`;
    let d = map.get(key);
    if (!d) {
      d = {
        id: `${side}:${r.source ?? ""}:${r.srcRow}`,
        side,
        gstin: r.gstin,
        partyName: r.partyName,
        invoiceNo: r.invoiceNo,
        invoiceKey: r.invoiceKey,
        kind: credit ? "credit" : "invoice",
        date: r.date,
        taxable: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
        cess: 0,
        tax: 0,
        itc: r.itc,
        period: r.period,
        srcRows: [],
      };
      map.set(key, d);
    }
    d.taxable += r.taxable;
    d.igst += r.igst;
    d.cgst += r.cgst;
    d.sgst += r.sgst;
    d.cess += r.cess;
    d.tax += r.igst + r.cgst + r.sgst + r.cess;
    d.srcRows.push(r.srcRow);
    if (r.source) (d.srcRefs ??= []).push(`${r.source} row ${r.srcRow}`);
    if (!d.date && r.date) d.date = r.date;
    if (!d.partyName && r.partyName) d.partyName = r.partyName;
  }
  return [...map.values()];
}

// ---------------------------------------------------------------- similarity

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** The last run of digits in an invoice number, without leading zeros: "S-0007" and "2025/26/7" both give "7". */
export function numberCore(invoiceNo: string): string {
  const runs = invoiceNo.match(/\d+/g);
  return runs ? runs[runs.length - 1].replace(/^0+(?=\d)/, "") : "";
}

export function similarNumber(a: Doc, b: Doc): { similar: boolean; close: boolean } {
  const ka = a.invoiceKey;
  const kb = b.invoiceKey;
  if (!ka || !kb) return { similar: false, close: false };
  const limit = Math.min(ka.length, kb.length) >= 8 ? 2 : 1;
  const close = levenshtein(ka.slice(0, 40), kb.slice(0, 40)) <= limit;
  const ca = numberCore(a.invoiceNo);
  const cb = numberCore(b.invoiceNo);
  return { similar: close || (ca !== "" && ca === cb), close };
}

export interface DiffPart {
  text: string;
  changed: boolean;
}

/** Marks the characters of a that are not in b, and the other way round, so a person can see the difference. */
export function diffChars(a: string, b: string): { a: DiffPart[]; b: DiffPart[] } {
  const A = [...a.slice(0, 60)];
  const B = [...b.slice(0, 60)];
  const dp: number[][] = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const inA = new Array(A.length).fill(false);
  const inB = new Array(B.length).fill(false);
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) {
      inA[i] = inB[j] = true;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const group = (chars: string[], kept: boolean[]): DiffPart[] => {
    const out: DiffPart[] = [];
    chars.forEach((ch, k) => {
      const changed = !kept[k];
      const last = out[out.length - 1];
      if (last && last.changed === changed) last.text += ch;
      else out.push({ text: ch, changed });
    });
    return out;
  };
  return { a: group(A, inA), b: group(B, inB) };
}

// ---------------------------------------------------------------- matching

const monthsApart = (a: string | null, b: string | null): number | null => {
  if (!a || !b) return null;
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
};

function mkPair(a: Doc, b: Doc): Pair {
  return {
    id: `${a.gstin}|${a.invoiceNo}|${a.tax}|${a.srcRows[0]}~${b.gstin}|${b.invoiceNo}|${b.tax}|${b.srcRows[0]}`,
    a,
    b,
    taxableDiff: a.taxable - b.taxable,
    taxDiff: a.tax - b.tax,
  };
}

export function reconcile(docs2b: Doc[], docsBooks: Doc[], tolerance = 100): ReconResult {
  const within = (p: Pair) => Math.abs(p.taxableDiff) <= tolerance && Math.abs(p.taxDiff) <= tolerance;

  // ---- Pass 1: same supplier and same invoice number ----
  const booksByKey = new Map<string, Doc>();
  for (const d of docsBooks) booksByKey.set(`${d.gstin}|${d.invoiceKey}|${d.kind}`, d);
  const usedBooks = new Set<Doc>();
  const matched: Pair[] = [];
  const differences: Pair[] = [];
  const left2b: Doc[] = [];
  for (const a of docs2b) {
    const b = booksByKey.get(`${a.gstin}|${a.invoiceKey}|${a.kind}`);
    if (b && !usedBooks.has(b)) {
      usedBooks.add(b);
      const p = mkPair(a, b);
      (within(p) ? matched : differences).push(p);
    } else left2b.push(a);
  }
  const leftBooks = docsBooks.filter((d) => !usedBooks.has(d));

  // ---- Pass 2: propose near-matches for a person to confirm ----
  const byGstin = new Map<string, Doc[]>();
  const byKey = new Map<string, Doc[]>();
  for (const b of leftBooks) {
    (byGstin.get(b.gstin) ?? byGstin.set(b.gstin, []).get(b.gstin)!).push(b);
    if (b.invoiceKey.length >= 3) (byKey.get(`${b.invoiceKey}|${b.kind}`) ?? byKey.set(`${b.invoiceKey}|${b.kind}`, []).get(`${b.invoiceKey}|${b.kind}`)!).push(b);
  }
  interface Cand {
    p: Pair;
    reason: PairReason;
    score: number;
    gap: number;
  }
  const cands: Cand[] = [];
  const candCount = new Map<Doc, number>();
  const consider = (a: Doc, b: Doc, reason: PairReason, score: number) => {
    const p = mkPair(a, b);
    cands.push({ p, reason, score, gap: monthsApart(a.date, b.date) ?? 999 });
    candCount.set(a, (candCount.get(a) ?? 0) + 1);
  };
  for (const a of left2b) {
    const seen = new Set<Doc>();
    for (const b of byGstin.get(a.gstin) ?? []) {
      if (b.kind !== a.kind) continue;
      seen.add(b);
      const p = mkPair(a, b);
      const amountsAgree = within(p) && a.taxable !== 0;
      const { similar, close } = similarNumber(a, b);
      if (similar && amountsAgree) consider(a, b, "number-similar-amount-agrees", 90);
      else if (close) consider(a, b, "number-similar-amount-differs", 60);
      else if (!similar && amountsAgree) {
        const gap = monthsApart(a.date, b.date);
        if (gap !== null && gap <= 31) consider(a, b, "amount-agrees-number-differs", 50);
      }
    }
    if (a.invoiceKey.length >= 3) {
      for (const b of byKey.get(`${a.invoiceKey}|${a.kind}`) ?? []) {
        if (seen.has(b) || b.gstin === a.gstin) continue;
        if (within(mkPair(a, b)) && a.taxable !== 0) consider(a, b, "gstin-differs", 70);
      }
    }
  }
  cands.sort((x, y) => y.score - x.score || Math.abs(x.p.taxDiff) - Math.abs(y.p.taxDiff) || x.gap - y.gap);
  const used2b = new Set<Doc>();
  const usedBooks2 = new Set<Doc>();
  const proposals: Proposal[] = [];
  for (const c of cands) {
    if (used2b.has(c.p.a) || usedBooks2.has(c.p.b)) continue;
    used2b.add(c.p.a);
    usedBooks2.add(c.p.b);
    proposals.push({ ...c.p, reason: c.reason, otherCandidates: (candCount.get(c.p.a) ?? 1) - 1 });
  }
  proposals.sort((x, y) => (x.a.date ?? "").localeCompare(y.a.date ?? "") || x.a.invoiceKey.localeCompare(y.a.invoiceKey));

  return {
    tolerance,
    docs2b,
    docsBooks,
    matched,
    differences,
    proposals,
    only2b: left2b.filter((d) => !used2b.has(d)),
    onlyBooks: leftBooks.filter((d) => !usedBooks2.has(d)),
  };
}

// ---------------------------------------------------------------- applying decisions

export interface FinalResult {
  tolerance: number;
  matched: Pair[];
  differences: Pair[];
  manual: Reviewed[];
  pending: Proposal[];
  rejected: Proposal[];
  only2b: Doc[];
  onlyBooks: Doc[];
  /** Documents found more than once on one side (rows were added together). */
  multiRow: Doc[];
  totals: {
    docs2b: number;
    docsBooks: number;
    taxable2b: number;
    taxableBooks: number;
    tax2b: number;
    taxBooks: number;
    itcNotAvailable: { docs: number; tax: number };
  };
  /** Why the ITC per 2B and per books differ. Each line is 2B minus books. */
  explanation: {
    only2b: number;
    onlyBooks: number;
    differences: number;
    pending: number;
    manual: number;
    withinTolerance: number;
    unexplained: number;
  };
  months: MonthLine[];
  counts: { auto: number; manual: number; differences: number; pending: number; only2b: number; onlyBooks: number };
  tieOut: { ok: boolean; differences: string[] };
}

export interface MonthLine {
  key: string;
  label: string;
  docs2b: number;
  tax2b: number;
  docsBooks: number;
  taxBooks: number;
  diff: number;
  only2b: number;
  onlyBooks: number;
  pairDiff: number;
  pending: number;
  /** Matched invoices whose books date falls in a different month from the GSTR-2B date. */
  timing: number;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthKey = (iso: string | null) => (iso ? iso.slice(0, 7) : "undated");
function monthLabel(key: string): string {
  if (key === "undated") return "No date";
  const [y, m] = key.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function finalize(
  recon: ReconResult,
  decisions: Record<string, Decision | undefined>,
  reviewer: { name: string; on: string },
): FinalResult {
  const manual: Reviewed[] = [];
  const pending: Proposal[] = [];
  const rejected: Proposal[] = [];
  const only2b = [...recon.only2b];
  const onlyBooks = [...recon.onlyBooks];
  for (const p of recon.proposals) {
    const d = decisions[p.id];
    if (d?.choice === "same") manual.push({ ...p, remark: d.remark, by: reviewer.name, on: reviewer.on });
    else if (d?.choice === "different") {
      rejected.push(p);
      only2b.push(p.a);
      onlyBooks.push(p.b);
    } else pending.push(p);
  }

  const sum = (docs: Doc[], f: (d: Doc) => number) => docs.reduce((s, d) => s + f(d), 0);
  const tax2b = sum(recon.docs2b, (d) => d.tax);
  const taxBooks = sum(recon.docsBooks, (d) => d.tax);
  const notAvail = recon.docs2b.filter((d) => /^\s*(n|no|not)\b/i.test(d.itc));

  const within = recon.matched.reduce((s, p) => s + p.taxDiff, 0);
  const explanation = {
    only2b: sum(only2b, (d) => d.tax),
    onlyBooks: -sum(onlyBooks, (d) => d.tax),
    differences: recon.differences.reduce((s, p) => s + p.taxDiff, 0),
    pending: pending.reduce((s, p) => s + p.taxDiff, 0),
    manual: manual.reduce((s, p) => s + p.taxDiff, 0),
    withinTolerance: within,
    unexplained: 0,
  };
  const explained =
    explanation.only2b + explanation.onlyBooks + explanation.differences + explanation.pending + explanation.manual + explanation.withinTolerance;
  explanation.unexplained = tax2b - taxBooks - explained;

  // ---- month by month ----
  const lines = new Map<string, MonthLine>();
  const line = (iso: string | null): MonthLine => {
    const k = monthKey(iso);
    let l = lines.get(k);
    if (!l) {
      l = { key: k, label: monthLabel(k), docs2b: 0, tax2b: 0, docsBooks: 0, taxBooks: 0, diff: 0, only2b: 0, onlyBooks: 0, pairDiff: 0, pending: 0, timing: 0 };
      lines.set(k, l);
    }
    return l;
  };
  const addPair = (p: Pair, isPending: boolean) => {
    const l = line(p.a.date ?? p.b.date);
    l.docs2b++;
    l.docsBooks++;
    l.tax2b += p.a.tax;
    l.taxBooks += p.b.tax;
    l.pairDiff += p.taxDiff;
    if (isPending) l.pending++;
    if (p.a.date && p.b.date && monthKey(p.a.date) !== monthKey(p.b.date)) l.timing++;
  };
  recon.matched.forEach((p) => addPair(p, false));
  recon.differences.forEach((p) => addPair(p, false));
  manual.forEach((p) => addPair(p, false));
  pending.forEach((p) => addPair(p, true));
  for (const d of only2b) {
    const l = line(d.date);
    l.docs2b++;
    l.tax2b += d.tax;
    l.only2b += d.tax;
  }
  for (const d of onlyBooks) {
    const l = line(d.date);
    l.docsBooks++;
    l.taxBooks += d.tax;
    l.onlyBooks -= d.tax;
  }
  const months = [...lines.values()].sort((a, b) => (a.key === "undated" ? 1 : b.key === "undated" ? -1 : a.key.localeCompare(b.key)));
  for (const m of months) m.diff = m.tax2b - m.taxBooks;

  const result: FinalResult = {
    tolerance: recon.tolerance,
    matched: recon.matched,
    differences: recon.differences,
    manual,
    pending,
    rejected,
    only2b,
    onlyBooks,
    multiRow: [...recon.docs2b, ...recon.docsBooks].filter((d) => d.srcRows.length > 1),
    totals: {
      docs2b: recon.docs2b.length,
      docsBooks: recon.docsBooks.length,
      taxable2b: sum(recon.docs2b, (d) => d.taxable),
      taxableBooks: sum(recon.docsBooks, (d) => d.taxable),
      tax2b,
      taxBooks,
      itcNotAvailable: { docs: notAvail.length, tax: sum(notAvail, (d) => d.tax) },
    },
    explanation,
    months,
    counts: {
      auto: recon.matched.length,
      manual: manual.length,
      differences: recon.differences.length,
      pending: pending.length,
      only2b: only2b.length,
      onlyBooks: onlyBooks.length,
    },
    tieOut: { ok: true, differences: [] },
  };

  // ---- tie-out: independent additions must agree ----
  const bad: string[] = [];
  const check = (name: string, got: number, want: number) => {
    if (got !== want) bad.push(`${name}: ${got} against ${want}`);
  };
  const c = result.counts;
  check("Documents in GSTR-2B", c.auto + c.differences + c.manual + c.pending + c.only2b, recon.docs2b.length);
  check("Documents in the books", c.auto + c.differences + c.manual + c.pending + c.onlyBooks, recon.docsBooks.length);
  check("Unexplained ITC difference", explanation.unexplained, 0);
  check("Month-wise ITC per GSTR-2B", months.reduce((s, m) => s + m.tax2b, 0), tax2b);
  check("Month-wise ITC per books", months.reduce((s, m) => s + m.taxBooks, 0), taxBooks);
  check("Month-wise difference", months.reduce((s, m) => s + m.only2b + m.onlyBooks + m.pairDiff, 0), tax2b - taxBooks);
  result.tieOut = { ok: bad.length === 0, differences: bad };
  return result;
}
