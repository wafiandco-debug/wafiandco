"use client";

// Turning this browser's notifications on and off.
import { call } from "@/components/staff/tasks/api";

export type PushState = "unsupported" | "needs-install" | "not-ready" | "blocked" | "off" | "on";

/** Lets every part of the screen update after a change. */
export const PUSH_CHANGED = "staff-push-changed";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// iPhones only allow notifications from a site added to the Home Screen.
const onIphone = () => /iPad|iPhone|iPod/.test(navigator.userAgent);
const installed = () => window.matchMedia("(display-mode: standalone)").matches;

async function registration() {
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/staff" });
  if (reg.active) return reg;
  const worker = reg.installing ?? reg.waiting;
  await new Promise<void>((resolve) => {
    if (!worker) return resolve();
    worker.addEventListener("statechange", () => worker.state === "activated" && resolve());
  });
  return reg;
}

async function existing() {
  const reg = await navigator.serviceWorker.getRegistration("/staff");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const send = (subscription: PushSubscription) =>
  call("/api/staff/push", "POST", { action: "subscribe", subscription: subscription.toJSON() });

async function server() {
  return call<{ publicKey: string | null; ready: boolean }>("/api/staff/push");
}

const usesKey = (sub: PushSubscription, publicKey: string) => {
  const current = sub.options.applicationServerKey;
  return !current || String(new Uint8Array(current)) === String(bytes(publicKey));
};

export async function pushState(): Promise<PushState> {
  if (!supported()) return onIphone() && !installed() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const { ready, publicKey } = await server();
  if (!ready || !publicKey) return "not-ready";
  return Notification.permission === "granted" && (await existing()) ? "on" : "off";
}

/** Must be called from a click, so the browser is willing to ask permission. */
export async function turnOn() {
  if ((await Notification.requestPermission()) !== "granted") {
    window.dispatchEvent(new Event(PUSH_CHANGED));
    return;
  }
  const { publicKey } = await server();
  if (!publicKey) throw new Error("Notifications aren't available right now.");
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (sub && !usesKey(sub, publicKey)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
  await send(sub);
  window.dispatchEvent(new Event(PUSH_CHANGED));
}

export async function turnOff() {
  if (!supported()) return;
  const sub = await existing();
  if (!sub) return;
  await call("/api/staff/push", "POST", { action: "unsubscribe", endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
  window.dispatchEvent(new Event(PUSH_CHANGED));
}

/** On each visit, puts an existing registration under whoever is signed in now. */
export async function refresh() {
  if (!supported() || Notification.permission !== "granted" || !(await existing())) return;
  await turnOn();
}

/** Says what actually happened to the test, not just that it was asked for. */
export async function sendTest() {
  const r = await call<{ sent: number; devices: number; problem: string }>("/api/staff/push", "POST", { action: "test" });
  if (r.sent) return `Sent to ${r.sent} device${r.sent === 1 ? "" : "s"}. It should appear within a few seconds.`;
  if (!r.devices) return "No device is registered for your account. Turn notifications off, then on again.";
  throw new Error(`It couldn't be sent (${r.problem || "unknown reason"}). Turn notifications off, then on again.`);
}
