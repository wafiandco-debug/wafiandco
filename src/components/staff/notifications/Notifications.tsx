"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BTN, BTN_QUIET } from "@/components/staff/ui";
import { formatDate } from "@/lib/tasks/rules";
import { pushState, refresh, turnOn } from "./push";
import { readSeen, writeSeen } from "./seen";

type Assignment = { id: string; title: string; clientName: string; dueDate: string | null };

const EVERY = 60_000;
const DISMISSED = "staff.push.prompt.dismissed";

// Pop-ups in the bottom-right corner while the staff area is open: one for each
// task newly assigned to you, and an offer to turn notifications on.
export default function Notifications({ userId }: { userId: string }) {
  const [alerts, setAlerts] = useState<Assignment[]>([]);
  const [offer, setOffer] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stopped = false;
    async function check() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/staff/notifications");
        if (!res.ok || stopped) return;
        const { tasks } = (await res.json()) as { tasks: Assignment[] };
        const seen = readSeen(userId);
        writeSeen(userId, tasks.map((t) => t.id));
        // The first visit on a device only takes note, so old work doesn't pop up.
        if (!seen) return;
        const fresh = tasks.filter((t) => !seen.has(t.id));
        setAlerts((list) => [...fresh, ...list.filter((a) => tasks.some((t) => t.id === a.id) && !fresh.some((f) => f.id === a.id))]);
      } catch {
        // Offline: try again on the next round.
      }
    }
    check();
    const timer = setInterval(check, EVERY);
    const onVisible = () => check();
    document.addEventListener("visibilitychange", onVisible);
    const worker = navigator.serviceWorker;
    const onMessage = () => check();
    worker?.addEventListener("message", onMessage);
    worker?.startMessages();
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      worker?.removeEventListener("message", onMessage);
    };
  }, [userId]);

  useEffect(() => {
    refresh().catch(() => {});
    pushState()
      .then((state) => setOffer(state === "off" && !localStorage.getItem(DISMISSED)))
      .catch(() => {});
  }, []);

  const close = (id: string) => setAlerts((list) => list.filter((a) => a.id !== id));
  const dismissOffer = () => {
    setOffer(false);
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {}
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col gap-2 sm:left-auto sm:w-80"
    >
      {offer && (
        <div className="staff-appear pointer-events-auto rounded-xl border border-navy/15 bg-white p-4 shadow-xl">
          <p className="text-sm font-medium text-navy">Get a notification when a task is assigned to you?</p>
          {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className={BTN}
              onClick={() =>
                turnOn()
                  .then(() => setOffer(false))
                  .catch((e: Error) => setError(e.message))
              }
            >
              Turn on
            </button>
            <button type="button" className={BTN_QUIET} onClick={dismissOffer}>
              Not now
            </button>
          </div>
        </div>
      )}
      {alerts.length > 3 && (
        <Link href="/staff/tasks" onClick={() => setAlerts([])} className="pointer-events-auto rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white shadow-xl">
          {alerts.length - 3} more new tasks →
        </Link>
      )}
      {alerts.slice(0, 3).map((a) => (
        <div key={a.id} className="staff-appear pointer-events-auto flex items-start gap-2 rounded-xl border border-navy/15 border-l-4 border-l-saffron bg-white p-4 shadow-xl">
          <Link href={`/staff/tasks/${a.id}`} onClick={() => close(a.id)} className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-wider text-navy/50">New task assigned</span>
            <span className="mt-1 block break-words text-sm font-medium text-navy">{a.title}</span>
            <span className="block break-words text-xs text-navy/60">
              {[a.clientName, a.dueDate ? `Due ${formatDate(a.dueDate)}` : ""].filter(Boolean).join(" · ")}
            </span>
          </Link>
          <button type="button" aria-label="Close" onClick={() => close(a.id)} className="shrink-0 px-1 text-lg leading-none text-navy/40 hover:text-navy">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
