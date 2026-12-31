// DSC PINs are kept encrypted, so that looking at the database table doesn't
// show them. Server only. The key is derived from the server's database key: if
// that key is ever replaced, the PINs have to be uploaded again.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

function key(): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return Buffer.from(hkdfSync("sha256", secret, "wafi-dsc-register", "pin-v1", 32));
}

export function sealPin(pin: string): string {
  if (!pin) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(pin, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64"))).join(":");
}

/** The PIN, or null if it can't be read with the current key. */
export function openPin(sealed: string): string | null {
  const [version, iv, tag, data] = sealed.split(":");
  if (version !== "v1" || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
