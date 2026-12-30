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

  async function run(work: () => Promise<unknown>, done = "") {
    setBusy(true);
    setMessage("");
    try {
      await work();
      setMessage(done);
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
            <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => run(sendTest, "Test sent. It should appear in a few seconds.")}>
              Send a test
            </button>
            <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => run(turnOff)}>
              Turn off
            </button>
          </>
        )}
      </div>
      {message && <p className="mt-2 text-sm text-navy/70">{message}</p>}
    </section>
  );
}
