const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const FORMAT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const UNREGISTERED = /^(URP|UNREGISTERED|UNREG|NA|N\/A|NIL|NONE|-+)$/i;

/** Upper-cases and strips spaces and punctuation that creep into pasted or exported GSTINs. */
export function cleanGstin(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
}

export function isUnregisteredMarker(raw: string): boolean {
  return UNREGISTERED.test(raw.trim());
}

export function checksumChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = CHARS.indexOf(first14[i]);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export type GstinStatus = "valid" | "bad-format" | "bad-checksum" | "bad-state";

export function checkGstin(gstin: string): GstinStatus {
  if (!FORMAT.test(gstin)) return "bad-format";
  const state = Number(gstin.slice(0, 2));
  if (!((state >= 1 && state <= 38) || state === 97 || state === 99)) return "bad-state";
  return checksumChar(gstin.slice(0, 14)) === gstin[14] ? "valid" : "bad-checksum";
}
