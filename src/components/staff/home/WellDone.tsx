"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BTN_QUIET, INPUT } from "@/components/staff/ui";
import { call } from "@/components/staff/tasks/api";

interface State {
  toName: string | null;
  sent: boolean;
}

/** On a finished task, lets a manager thank the person who did it. */
export default function WellDone({ taskId }: { taskId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    // Stays hidden if it cannot be read, for instance before the database script is run.
    call<State>(`/api/staff/appreciations?taskId=${taskId}`)
      .then((s) => live && setState(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [taskId]);

  if (!state?.toName) return null;

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      setState(await call<State>("/api/staff/appreciations", "POST", { taskId, message }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="staff-appear mt-4 rounded-xl border border-saffron/40 bg-saffron/10 px-4 py-3 text-sm text-navy">
      {state.sent ? (
        <p role="status">
          <span aria-hidden="true">👏 </span>You said well done to {state.toName}.
        </p>
      ) : (
        <form onSubmit={send} className="flex flex-wrap items-end gap-3">
          <label className="min-w-[12rem] flex-1 font-medium">
            Say well done to {state.toName}
            <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} placeholder="Add a few words (optional)" className={INPUT} />
          </label>
          <button type="submit" disabled={busy} className={BTN_QUIET}>
            <span aria-hidden="true">👏 </span>
            {busy ? "Sending…" : "Well done"}
          </button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 font-medium text-red-600">{error}</p>}
    </div>
  );
}
