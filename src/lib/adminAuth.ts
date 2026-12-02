export const ADMIN_COOKIE = "admin_auth";

async function sha256(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Derives a stable, non-reversible token from the admin password so the
// plaintext password never has to be stored in a cookie. Uses Web Crypto
// (not Node's `crypto` module) so it also works in Edge Middleware.
export async function getExpectedAdminToken(): Promise<string | null> {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return null;
  return sha256(password);
}

export async function tokenFromPassword(password: string): Promise<string> {
  return sha256(password);
}

// Compares in constant time so a wrong token can't be narrowed down by how
// quickly the comparison fails.
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Second, independent admin check for route handlers. src/proxy.ts already
// guards every /api/admin path, but that is a single point of failure — a
// framework bug that lets a request skip the proxy would otherwise expose
// every admin route with no further check. Routes that read or change data
// call this too, so they stay locked even if the proxy is ever bypassed.
export async function isAdminRequest(req: Request): Promise<boolean> {
  const expected = await getExpectedAdminToken();
  if (!expected) return false;

  const cookieHeader = req.headers.get("cookie") ?? "";
  const entry = cookieHeader
    .split(/;\s*/)
    .find((c) => c.startsWith(`${ADMIN_COOKIE}=`));
  if (!entry) return false;

  let token: string;
  try {
    token = decodeURIComponent(entry.slice(ADMIN_COOKIE.length + 1));
  } catch {
    return false;
  }
  return safeEqual(token, expected);
}
