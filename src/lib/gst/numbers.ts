import type { CellValue } from "./types";

export interface AmountResult {
  /** Whole paise, or null when the cell is empty or not a number. */
  paise: number | null;
  status: "ok" | "blank" | "text";
  /** True when the cell was text that had to be converted (commas, brackets, Dr/Cr...). */
  converted: boolean;
  /** Dr/Cr marker that was removed, if any. The sign is NOT changed by it. */
  drCr?: "Dr" | "Cr";
}

/** Rounds a decimal string such as "1234.567" to whole paise without floating point. */
function decimalStringToPaise(s: string): number {
  const negative = s.startsWith("-");
  const body = negative ? s.slice(1) : s;
  const [intPart, fracPart = ""] = body.split(".");
  const frac = (fracPart + "000").slice(0, 3);
  let paise = Number(intPart) * 100 + Number(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) paise += 1;
  return negative ? -paise : paise;
}

/** Reads an amount from a cell, whatever shape the accounts software exported it in. */
export function parseAmount(v: CellValue): AmountResult {
  if (v === null || v === undefined) return { paise: null, status: "blank", converted: false };
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return { paise: null, status: "text", converted: false };
    return { paise: decimalStringToPaise(v.toFixed(8)), status: "ok", converted: false };
  }
  if (typeof v !== "string") return { paise: null, status: "text", converted: false };

  let s = v.replace(/\u00a0/g, " ").trim();
  if (s === "") return { paise: null, status: "blank", converted: false };
  // A dash or "nil" is how accounting software writes zero.
  if (/^[-–—]+$/.test(s) || /^(nil|n\.?a\.?)$/i.test(s)) return { paise: 0, status: "ok", converted: true };

  let drCr: "Dr" | "Cr" | undefined;
  const dc = s.match(/\s*(dr|cr)\.?$/i);
  if (dc) {
    drCr = dc[1].toLowerCase() === "dr" ? "Dr" : "Cr";
    s = s.slice(0, dc.index).trim();
  }
  s = s.replace(/^(₹|rs\.?|inr)\s*/i, "").replace(/\s/g, "");

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith("-")) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  s = s.replace(/,/g, ""); // Indian grouping 1,23,456.78 and western 123,456.78

  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return { paise: null, status: "text", converted: false };
  if (s.startsWith(".")) s = "0" + s;
  const paise = decimalStringToPaise(s);
  return {
    paise: negative ? -paise : paise,
    status: "ok",
    converted: true,
    ...(drCr ? { drCr } : {}),
  };
}

/** A tax rate in percent. Accepts 18, "18", "18%", "18.00 %", 0.18 is NOT guessed. */
export function parseRate(v: CellValue): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/%/g, "").trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

export function formatRupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
