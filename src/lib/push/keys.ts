import { createECDH, createHmac } from "node:crypto";

// The key pair that identifies this site to the browsers' push services. It is
// derived from a secret the server already has, so there is nothing extra to
// set up or store. If that secret is ever changed, devices re-register by
// themselves the next time the staff area is opened.
export function vapidKeys(secret = process.env.SUPABASE_SERVICE_ROLE_KEY) {
  if (!secret) return null;
  const privateKey = createHmac("sha256", secret).update("staff-web-push-v1").digest();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(privateKey);
  return {
    publicKey: ecdh.getPublicKey().toString("base64url"),
    privateKey: privateKey.toString("base64url"),
  };
}

// The server posts to whatever address a browser registers, so only the real
// push services are accepted.
export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1000) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/.test(
        url.hostname
      )
    );
  } catch {
    return false;
  }
}
