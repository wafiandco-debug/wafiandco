import type { CellValue } from "./types";

export interface DateResult {
  /** ISO date YYYY-MM-DD, or null. */
  iso: string | null;
  status: "ok" | "blank" | "bad";
  /** True when the cell was a number or text that had to be converted. */
  converted: boolean;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function pad(n: number): string {
  return n < 10 ? "0" + n : String(n);
}

function build(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > daysInMonth) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

function fromUtc(dt: Date): string | null {
  if (Number.isNaN(dt.getTime())) return null;
  return build(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Reads a date from a real date cell, an Excel serial number, or text. Day comes before month. */
export function parseDate(v: CellValue, date1904 = false): DateResult {
  if (v === null || v === undefined) return { iso: null, status: "blank", converted: false };
  if (v instanceof Date) {
    const iso = fromUtc(v);
    return iso ? { iso, status: "ok", converted: false } : { iso: null, status: "bad", converted: false };
  }
  if (typeof v === "number") {
    if (v < 20000 || v > 80000) return { iso: null, status: "bad", converted: false };
    const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    const iso = fromUtc(new Date(epoch + Math.floor(v) * 86400000));
    return iso ? { iso, status: "ok", converted: true } : { iso: null, status: "bad", converted: false };
  }
  if (typeof v !== "string") return { iso: null, status: "bad", converted: false };

  let s = v.replace(/\u00a0/g, " ").trim();
  if (s === "") return { iso: null, status: "blank", converted: false };
  s = s.replace(/[ T]\d{1,2}:\d{2}(:\d{2})?(\s*[AaPp][Mm])?.*$/, "").trim(); // drop a time of day

  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    const iso = build(Number(m[1]), Number(m[2]), Number(m[3]));
    return iso ? { iso, status: "ok", converted: true } : { iso: null, status: "bad", converted: false };
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const iso = build(y, Number(m[2]), Number(m[1]));
    return iso ? { iso, status: "ok", converted: true } : { iso: null, status: "bad", converted: false };
  }
  m = s.match(/^(\d{1,2})[-/. ]+([A-Za-z]{3,9})[-/.,\s]+(\d{2}|\d{4})$/);
  if (m) {
    const month = MONTHS[m[2].toLowerCase()];
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const iso = month ? build(y, month, Number(m[1])) : null;
    return iso ? { iso, status: "ok", converted: true } : { iso: null, status: "bad", converted: false };
  }
  return { iso: null, status: "bad", converted: false };
}

/** GST month label such as "Apr 2025" for an ISO date. */
export function monthLabel(iso: string): string {
  const [y, mo] = iso.split("-").map(Number);
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[mo - 1]} ${y}`;
}

export function formatIsoDate(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}
