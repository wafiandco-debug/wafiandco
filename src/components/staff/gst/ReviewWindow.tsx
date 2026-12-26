"use client";

import { useMemo, useRef, useState } from "react";
import { BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { formatIsoDate } from "@/lib/gst/dates";
import { formatRupees } from "@/lib/gst/numbers";
import { diffChars, REASON_TEXT, type Decision, type DiffPart, type Doc, type PairReason, type Proposal } from "@/lib/gst/reconcile";

const money = (paise: number) => formatRupees(paise);

function Marked({ parts }: { parts: DiffPart[] }) {
  return (
    <span className="font-mono">
      {parts.map((p, i) =>
        p.changed ? (
          <mark key={i} className="rounded bg-saffron/30 px-0.5 text-navy">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </span>
  );
}

function Field({ label, children, differs }: { label: string; children: React.ReactNode; differs?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 border-t border-navy/5 py-1.5 text-sm ${differs ? "bg-amber-50/70" : ""}`}>
      <dt className="shrink-0 text-xs uppercase tracking-wide text-navy/50">{label}</dt>
      <dd className="min-w-0 break-words text-right tabular-nums text-navy">{children}</dd>
    </div>
  );
}

function DocCard({ title, doc, other, invoice, party }: { title: string; doc: Doc; other: Doc; invoice: DiffPart[]; party: string }) {
  return (
    <div className="rounded-xl border border-navy/10 p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-saffron">{title}</p>
      <dl className="mt-2">
        <Field label="Invoice no." differs={doc.invoiceNo !== other.invoiceNo}>
          <Marked parts={invoice} />
        </Field>
        <Field label={`${party} GSTIN`} differs={doc.gstin !== other.gstin}>
          <span className="font-mono">{doc.gstin || "–"}</span>
        </Field>
        <Field label="Party">{doc.partyName || "–"}</Field>
        <Field label="Date" differs={doc.date !== other.date}>
          {doc.date ? formatIsoDate(doc.date) : "–"}
        </Field>
        <Field label="Taxable value" differs={doc.taxable !== other.taxable}>
          {money(doc.taxable)}
        </Field>
        <Field label="Total tax" differs={doc.tax !== other.tax}>
          {money(doc.tax)}
        </Field>
        {doc.side === "gstr2b" && <Field label="ITC status">{doc.itc || "–"}</Field>}
        <Field label="Row in file">{doc.srcRows.slice(0, 4).join(", ")}{doc.srcRows.length > 4 ? " …" : ""}</Field>
      </dl>
    </div>
  );
}

const CHOICE_LABEL = { same: "Same invoice", different: "Different invoices", skip: "Skipped" } as const;
const CHOICE_CHIP = {
  same: "bg-emerald-100 text-emerald-700",
  different: "bg-red-100 text-red-700",
  skip: "bg-amber-100 text-amber-800",
  none: "bg-mist text-navy/60",
} as const;

interface Props {
  proposals: Proposal[];
  decisions: Record<string, Decision | undefined>;
  onChange: (next: Record<string, Decision | undefined>) => void;
  /** Name of the return being compared with the books. */
  returnName?: string;
  /** The other party: supplier for purchases, customer for sales. */
  party?: "Supplier" | "Customer";
  reasons?: Record<PairReason, string>;
}

/** Shows each proposed near-match side by side for a person to confirm. */
export default function ReviewWindow({ proposals, decisions, onChange, returnName = "GSTR-2B", party = "Supplier", reasons = REASON_TEXT }: Props) {
  const [index, setIndex] = useState(0);
  // The remark being typed, tied to the pair it was typed for.
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null);
  const [message, setMessage] = useState("");
  const loadRef = useRef<HTMLInputElement>(null);

  const current = proposals[Math.min(index, proposals.length - 1)];
  const decided = proposals.filter((p) => decisions[p.id]?.choice === "same" || decisions[p.id]?.choice === "different").length;
  const diff = useMemo(() => (current ? diffChars(current.a.invoiceNo, current.b.invoiceNo) : null), [current]);

  const remark = current ? (draft?.id === current.id ? draft.text : decisions[current.id]?.remark ?? "") : "";
  const setRemark = (text: string) => current && setDraft({ id: current.id, text });

  function decide(choice: Decision["choice"]) {
    if (!current) return;
    onChange({ ...decisions, [current.id]: { choice, remark: remark.trim() } });
    const next = proposals.findIndex((p, i) => i > index && !decisions[p.id]);
    if (next >= 0) setIndex(next);
    else if (index < proposals.length - 1) setIndex(index + 1);
  }

  // Keyboard shortcuts work only while focus is inside this window, so a key pressed elsewhere on the page cannot decide a pair.
  function onKeyDown(e: React.KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "s") decide("same");
    else if (k === "d") decide("different");
    else if (k === "k") decide("skip");
    else if (k === "arrowright") setIndex((i) => Math.min(proposals.length - 1, i + 1));
    else if (k === "arrowleft") setIndex((i) => Math.max(0, i - 1));
    else return;
    e.preventDefault();
  }

  if (proposals.length === 0) {
    return (
      <div className={CARD}>
        <h2 className="font-serif text-lg text-navy">Near-matches to review</h2>
        <p className="mt-2 text-sm text-navy/70">None. Every invoice was either matched exactly or has no look-alike on the other side.</p>
      </div>
    );
  }

  const sameReason = current ? proposals.filter((p) => p.reason === current.reason && !decisions[p.id]) : [];

  function applyAll(choice: "same" | "different") {
    if (!current || sameReason.length === 0) return;
    const word = choice === "same" ? "the same invoice" : "different invoices";
    if (!window.confirm(`Mark all ${sameReason.length} undecided pairs with this reason as ${word}?\n\n“${reasons[current.reason]}”\n\nEach one is still recorded with your name and the date.`)) return;
    const next = { ...decisions };
    for (const p of sameReason) next[p.id] = { choice, remark: remark.trim() };
    onChange(next);
  }

  function save() {
    const out: Record<string, Decision> = {};
    for (const p of proposals) {
      const d = decisions[p.id];
      if (d) out[p.id] = d;
    }
    const blob = new Blob([JSON.stringify({ kind: "wafi-review-progress", version: 1, savedAt: new Date().toISOString(), decisions: out }, null, 1)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Review_progress.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setMessage("Progress saved to your computer. Load it later with the same two files.");
  }

  async function load(file: File) {
    try {
      const data = JSON.parse(await file.text());
      if (data?.kind !== "wafi-review-progress" || typeof data.decisions !== "object") throw new Error("not a progress file");
      const ids = new Set(proposals.map((p) => p.id));
      const next = { ...decisions };
      let applied = 0;
      let ignored = 0;
      for (const [id, d] of Object.entries<Decision>(data.decisions)) {
        if (ids.has(id) && (d.choice === "same" || d.choice === "different" || d.choice === "skip")) {
          next[id] = { choice: d.choice, remark: String(d.remark ?? "") };
          applied++;
        } else ignored++;
      }
      onChange(next);
      setMessage(`Loaded ${applied} decision${applied === 1 ? "" : "s"}.${ignored ? ` ${ignored} did not match these files and were ignored.` : ""}`);
    } catch {
      setMessage("That is not a review progress file saved by this tool.");
    }
  }

  const d = current ? decisions[current.id] : undefined;
  return (
    <div className={`${CARD} outline-none focus-visible:ring-2 focus-visible:ring-saffron/40`} tabIndex={0} onKeyDown={onKeyDown}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg text-navy">Near-matches to review</h2>
          <p className="mt-1 text-sm text-navy/70">
            The tool found {proposals.length} pair{proposals.length === 1 ? "" : "s"} that look alike but do not match exactly. You decide whether each is the same invoice.
            {" "}
            <strong>{decided}</strong> of {proposals.length} decided.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={save} className={BTN_QUIET}>Save progress</button>
          <button type="button" onClick={() => loadRef.current?.click()} className={BTN_QUIET}>Load progress</button>
          <input
            ref={loadRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) load(f);
            }}
          />
        </div>
      </div>
      {message && <p className="mt-3 rounded-lg bg-sky-50 px-4 py-2 text-sm text-sky-800">{message}</p>}

      <div className="mt-5 flex items-center justify-between gap-3 text-sm">
        <button type="button" onClick={() => setIndex(Math.max(0, index - 1))} disabled={index === 0} className={BTN_QUIET}>← Previous</button>
        <p className="text-navy/70">
          Pair <strong>{Math.min(index, proposals.length - 1) + 1}</strong> of {proposals.length}
          {d && <span className={`ml-2 rounded-full px-2.5 py-0.5 text-xs font-medium ${CHOICE_CHIP[d.choice]}`}>{CHOICE_LABEL[d.choice]}</span>}
        </p>
        <button type="button" onClick={() => setIndex(Math.min(proposals.length - 1, index + 1))} disabled={index >= proposals.length - 1} className={BTN_QUIET}>Next →</button>
      </div>

      {current && diff && (
        <>
          <p className="mt-4 rounded-lg bg-saffron/10 px-4 py-2.5 text-sm text-navy">
            <strong>Why the tool proposed this:</strong> {reasons[current.reason]}.
            {current.otherCandidates > 0 && ` ${current.otherCandidates} other possible match${current.otherCandidates === 1 ? "" : "es"} on the books side.`}
            {" "}Differences are highlighted.
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <DocCard title={returnName} doc={current.a} other={current.b} invoice={diff.a} party={party} />
            <DocCard title="Books" doc={current.b} other={current.a} invoice={diff.b} party={party} />
          </div>
          <p className="mt-3 text-sm text-navy/70">
            Difference ({returnName} minus books): taxable value ₹{money(current.taxableDiff)}, tax ₹{money(current.taxDiff)}.
          </p>

          <label className="mt-4 block text-sm font-medium text-navy">
            Remark (optional, goes into the report)
            <input value={remark} onChange={(e) => setRemark(e.target.value)} maxLength={200} placeholder={party === "Customer" ? "For example: number typed wrongly in the books" : "For example: supplier used the old invoice series"} className={INPUT} />
          </label>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={() => decide("same")} className="rounded-full bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700">
              Same invoice <span className="ml-1 opacity-70">(S)</span>
            </button>
            <button type="button" onClick={() => decide("different")} className="rounded-full bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700">
              Different invoices <span className="ml-1 opacity-70">(D)</span>
            </button>
            <button type="button" onClick={() => decide("skip")} className={BTN_QUIET}>
              Skip for now <span className="ml-1 opacity-60">(K)</span>
            </button>
          </div>
          <p className="mt-2 text-xs text-navy/50">Keyboard, once you have clicked in this window: S, D, K to decide, and the left and right arrow keys to move.</p>

          {sameReason.length > 1 && (
            <div className="mt-4 rounded-lg border border-navy/10 p-3 text-sm text-navy/80">
              {sameReason.length} undecided pairs share this reason. Check a few first, then:
              <span className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => applyAll("same")} className={BTN_QUIET}>Mark all {sameReason.length} as the same invoice</button>
                <button type="button" onClick={() => applyAll("different")} className={BTN_QUIET}>Mark all {sameReason.length} as different</button>
              </span>
            </div>
          )}
        </>
      )}

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
            <tr>
              <th className="py-1 pr-3">#</th>
              <th className="py-1 pr-3">{returnName}</th>
              <th className="py-1 pr-3">Books</th>
              <th className="py-1 pr-3 text-right">Tax difference</th>
              <th className="py-1">Decision</th>
            </tr>
          </thead>
          <tbody>
            {proposals.slice(0, 200).map((p, i) => {
              const dd = decisions[p.id];
              return (
                <tr key={p.id} onClick={() => setIndex(i)} className={`cursor-pointer border-t border-navy/5 hover:bg-mist/60 ${i === index ? "bg-mist" : ""}`}>
                  <td className="py-1.5 pr-3 text-navy/50">{i + 1}</td>
                  <td className="py-1.5 pr-3 font-mono">{p.a.invoiceNo}</td>
                  <td className="py-1.5 pr-3 font-mono">{p.b.invoiceNo}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{money(p.taxDiff)}</td>
                  <td className="py-1.5">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${CHOICE_CHIP[dd?.choice ?? "none"]}`}>{dd ? CHOICE_LABEL[dd.choice] : "Not decided"}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {proposals.length > 200 && <p className="mt-2 text-xs text-navy/50">Showing the first 200 pairs. Use Previous and Next to reach the rest.</p>}
      </div>
    </div>
  );
}
