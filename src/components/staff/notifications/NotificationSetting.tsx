"use client";

import { useEffect, useState } from "react";
import { BTN, BTN_QUIET, CARD } from "@/components/staff/ui";
import { PUSH_CHANGED, pushState, sendTest, turnOff, turnOn, type PushState } from "./push";

const EXPLAIN: Record<PushState, string> = {
  on: "Notifications are on for this device.",
  off: "Turn on to be told on this device when a task is assigned to you, even when this page is closed.",
  blocked: "Notifications are blocked for this site. Allow them in your browser or phone settings, then reload.",
  "needs-install": "On iPhone or iPad: tap Share, then Add to Home Screen. Open the site from that icon, sign in and turn notifications on.",
  "not-ready": "Notifications for this site aren't set up yet.",
  unsupported: "This browser can't show notifications. Use Chrome, Edge or Firefox.",
};

export default function NotificationSetting({ className = "" }: { className?: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = () => pushState().then(setState).catch(() => setState(null));
    load();
    window.addEventListener(PUSH_CHANGED, load);
    return () => window.removeEventListener(PUSH_CHANGED, load);
  }, []);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const result = await work();
      setMessage(typeof result === "string" ? result : "");
    } catch (e) {
      setMessage((e as Error).message);
    }
    setBusy(false);
  }

  if (!state) return null;
  return (
    <section className={`${CARD} ${className}`}>
      <h2 className="font-serif text-lg text-navy">Task notifications</h2>
      <p className="mt-1 text-sm text-navy/70">{EXPLAIN[state]}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {state === "off" && (
          <button type="button" disabled={busy} className={BTN} onClick={() => run(turnOn)}>
            Turn on
          </button>
        )}
        {state === "on" && (
          <>
            <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => run(sendTest)}>
              Send a test
            </button>
            <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => run(turnOff)}>
              Turn off
            </button>
          </>
        )}
      </div>
      {message && <p className="mt-2 text-sm text-navy/70">{message}</p>}
      {state === "on" && (
        <details className="mt-3 text-sm text-navy/70">
          <summary className="cursor-pointer font-medium text-navy">Nothing appears?</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Windows: Settings → System → Notifications. Turn on notifications and your browser, and turn off Do not disturb.</li>
            <li>Android: Settings → Apps → Chrome → Notifications, and turn off Do not disturb.</li>
            <li>Mac: System Settings → Notifications → your browser, and turn off Focus.</li>
            <li>On a computer, the browser must be running.</li>
          </ul>
        </details>
      )}
    </section>
  );
}
