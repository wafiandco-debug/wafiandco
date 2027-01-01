"use client";

import { useState, type FormEvent } from "react";
import { BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { call } from "@/components/staff/tasks/api";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function BirthdayForm({ day, month }: { day: number | null; month: number | null }) {
  const [d, setD] = useState(day ? String(day) : "");
  const [m, setM] = useState(month ? String(month) : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await call("/api/staff/birthday", "POST", { day: d, month: m });
      setMessage({ ok: true, text: d && m ? "Saved." : "Removed." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${CARD} mt-4`}>
      <h2 className="font-serif text-lg text-navy">Your birthday</h2>
      <p className="mt-1 text-xs text-navy/60">
        Optional. Your colleagues see a birthday wish on the day. The year isn&apos;t asked. Choose the blank options to remove it.
      </p>
      <form onSubmit={save} className="mt-3 grid grid-cols-[5.5rem_minmax(0,1fr)] items-end gap-3 sm:flex">
        <label className="text-sm font-medium text-navy">
          Day
          <select value={d} onChange={(e) => setD(e.target.value)} className={`${INPUT} sm:min-w-[5rem]`}>
            <option value="">—</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={i + 1}>{i + 1}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-navy">
          Month
          <select value={m} onChange={(e) => setM(e.target.value)} className={`${INPUT} sm:min-w-[9rem]`}>
            <option value="">—</option>
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>{name}</option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={busy || Boolean(d) !== Boolean(m)} className={`${BTN_QUIET} col-span-2 justify-self-start`}>
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      {message && <p role="status" className={`mt-3 text-sm ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</p>}
    </section>
  );
}
