"use client";

import { useState, type FormEvent } from "react";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { call } from "@/components/staff/tasks/api";
import { NOTICE_KINDS, type Notice, type NoticeKind } from "@/lib/home/rules";
import { formatDate } from "@/lib/tasks/rules";

const blank = { id: "", kind: "notice" as NoticeKind, title: "", body: "", startsOn: "", endsOn: "", yearly: false };

export default function NoticeManager({ initial, today }: { initial: Notice[]; today: string }) {
  const [notices, setNotices] = useState(initial);
  const [form, setForm] = useState({ ...blank, startsOn: today });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const set = (patch: Partial<typeof blank>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDone("");
  };

  async function send(body: object, message: string) {
    setBusy(true);
    setError("");
    setDone("");
    try {
      const { notices: next } = await call<{ notices: Notice[] }>("/api/staff/notices", "POST", body);
      setNotices(next);
      setDone(message);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const ok = await send({ ...form, id: form.id || null }, form.id ? "Changes saved." : "Added to the noticeboard.");
    if (ok) setForm({ ...blank, startsOn: today });
  }

  // Greetings and notices that are over are kept at the bottom.
  const past = (n: Notice) => !n.yearly && n.endsOn < today;
  const list = [...notices].sort((a, b) => Number(past(a)) - Number(past(b)) || a.startsOn.localeCompare(b.startsOn));

  return (
    <div className="mt-6 grid items-start gap-4 lg:grid-cols-5">
      <form onSubmit={save} className={`${CARD} min-w-0 space-y-3 lg:col-span-2`}>
        <h2 className="font-serif text-lg text-navy">{form.id ? "Edit notice" : "New notice"}</h2>
        <label className="block text-sm font-medium text-navy">
          Kind
          <select value={form.kind} onChange={(e) => set({ kind: e.target.value as NoticeKind })} className={INPUT}>
            {Object.entries(NOTICE_KINDS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-navy">
          Heading
          <input required maxLength={120} value={form.title} onChange={(e) => set({ title: e.target.value })} className={INPUT} />
        </label>
        <label className="block text-sm font-medium text-navy">
          Message (optional)
          <textarea rows={3} maxLength={600} value={form.body} onChange={(e) => set({ body: e.target.value })} className={INPUT} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block min-w-0 text-sm font-medium text-navy">
            From
            <input type="date" required value={form.startsOn} onChange={(e) => set({ startsOn: e.target.value })} className={INPUT} />
          </label>
          <label className="block min-w-0 text-sm font-medium text-navy">
            Until
            <input type="date" min={form.startsOn} value={form.endsOn} onChange={(e) => set({ endsOn: e.target.value })} className={INPUT} />
          </label>
        </div>
        <p className="text-xs text-navy/60">
          Left blank, an announcement stays for two weeks; a holiday or greeting lasts one day. Holidays show 14 days ahead.
        </p>
        <label className="flex items-center gap-2 text-sm text-navy">
          <input type="checkbox" checked={form.yearly} onChange={(e) => set({ yearly: e.target.checked })} className="h-4 w-4 accent-saffron" />
          Repeat every year
        </label>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="submit" disabled={busy} className={BTN}>
            {busy ? "Saving…" : form.id ? "Save changes" : "Add"}
          </button>
          {form.id && (
            <button type="button" onClick={() => setForm({ ...blank, startsOn: today })} className={BTN_QUIET}>
              Cancel
            </button>
          )}
        </div>
        {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
        {done && <p role="status" className="text-sm font-medium text-emerald-700">{done}</p>}
      </form>

      <ul className="min-w-0 space-y-3 lg:col-span-3">
        {list.length === 0 && <li className={`${CARD} text-sm text-navy/60`}>Nothing on the noticeboard yet.</li>}
        {list.map((n) => (
          <li key={n.id} className={`${CARD} flex flex-wrap items-start justify-between gap-3 !p-4 ${past(n) ? "opacity-60" : ""}`}>
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium text-navy">{n.title}</p>
              <p className="text-xs text-navy/60">
                {NOTICE_KINDS[n.kind]} · {formatDate(n.startsOn)}
                {n.endsOn !== n.startsOn && ` to ${formatDate(n.endsOn)}`}
                {n.yearly && " · every year"}
                {past(n) && " · over"}
              </p>
              {n.body && <p className="mt-1 break-words text-sm text-navy/70">{n.body}</p>}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className={BTN_QUIET}
                onClick={() => {
                  setForm({ ...n });
                  setError("");
                  setDone("");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Edit
              </button>
              <button
                type="button"
                disabled={busy}
                className={BTN_QUIET}
                onClick={() => confirm(`Delete "${n.title}"?`) && send({ action: "delete", id: n.id }, "Deleted.")}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
