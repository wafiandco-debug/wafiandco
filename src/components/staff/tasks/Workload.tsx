"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/components/staff/Avatar";
import { CARD } from "@/components/staff/ui";
import { ROLE_LABELS } from "@/lib/tasks/rules";
import type { Workload as Data, WorkloadCounts, WorkloadRow } from "@/lib/tasks/workload";
import { call } from "./api";

const COLUMNS: { key: keyof WorkloadCounts; label: string; tone: string }[] = [
  { key: "open", label: "Open", tone: "text-navy" },
  { key: "overdue", label: "Overdue", tone: "text-red-600" },
  { key: "today", label: "Due today", tone: "text-amber-700" },
  { key: "client", label: "Waiting for client", tone: "text-sky-800" },
  { key: "checking", label: "Out for checking", tone: "text-navy" },
  { key: "completed", label: "Completed this month", tone: "text-emerald-700" },
];

const number = (value: number, tone: string) => (
  <span className={value ? `font-semibold ${tone}` : "text-navy/30"}>{value}</span>
);

export default function Workload() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = () =>
      call<Data>("/api/staff/workload").then(
        (d) => {
          setData(d);
          setError("");
        },
        (err: Error) => setError(err.message)
      );
    const first = setTimeout(load, 0);
    const seen = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);

  const most = Math.max(1, ...(data?.rows ?? []).map((r) => r.open));
  const total = (key: keyof WorkloadCounts) => (data?.rows ?? []).reduce((sum, r) => sum + r[key], 0);

  // Each name opens the Tasks page filtered to that person.
  const person = (r: WorkloadRow) => (
    <Link href={`/staff/tasks?person=${r.id ?? "none"}`} className="group flex min-w-0 items-center gap-3">
      {r.id && <Avatar id={r.id} name={r.name} />}
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium text-navy group-hover:text-saffron">{r.name}</span>
        {r.role && <span className="block text-xs text-navy/50">{ROLE_LABELS[r.role]}</span>}
        {/* How much is on each desk, against the busiest one. */}
        <span aria-hidden="true" className="mt-1.5 block h-1.5 w-40 max-w-full overflow-hidden rounded-full bg-navy/10">
          <span className="staff-progress block h-full rounded-full bg-gradient-brand" style={{ width: `${(r.open / most) * 100}%` }} />
        </span>
      </span>
    </Link>
  );

  return (
    <div>
      <Link href="/staff/tasks" className="text-sm font-medium text-navy/60 hover:text-saffron">
        ← All tasks
      </Link>
      <h1 className="mt-3 font-serif text-2xl text-navy">Team workload</h1>
      <p className="mt-2 text-sm text-navy/60">
        Open work counts for whoever has it now. Completed counts {data ? `tasks finished in ${data.month}` : "this month's finished tasks"}, for the person who
        prepared them. Choose a name to see their tasks.
      </p>
      {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
      {!data && !error && <p className="mt-4 text-sm text-navy/60">Loading…</p>}

      {data && (
        <>
          <div className="staff-card mt-5 hidden rounded-2xl border border-navy/10 bg-white lg:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-navy/10 text-xs uppercase tracking-wide text-navy/50">
                  <th className="px-4 py-3 font-semibold">Person</th>
                  {COLUMNS.map((c) => (
                    <th key={c.key} className="w-28 px-2 py-3 text-center font-semibold">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id ?? "none"} className="border-b border-navy/5 hover:bg-navy/[0.02]">
                    <td className="px-4 py-3">{person(r)}</td>
                    {COLUMNS.map((c) => (
                      <td key={c.key} className="px-3 py-3 text-center text-base">
                        {number(r[c.key], c.tone)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-navy/10">
                  <th className="px-4 py-3 font-semibold text-navy">Total</th>
                  {COLUMNS.map((c) => (
                    <td key={c.key} className="px-3 py-3 text-center text-base">
                      {number(total(c.key), c.tone)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>

          <ul className="staff-stagger mt-5 space-y-3 lg:hidden">
            {data.rows.map((r) => (
              <li key={r.id ?? "none"} className={`${CARD} !p-4`}>
                {person(r)}
                <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
                  {COLUMNS.map((c) => (
                    <div key={c.key}>
                      <dd className="text-lg">{number(r[c.key], c.tone)}</dd>
                      <dt className="text-xs text-navy/50">{c.label}</dt>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
