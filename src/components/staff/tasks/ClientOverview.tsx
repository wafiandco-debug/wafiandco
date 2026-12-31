"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/components/staff/Avatar";
import { CARD } from "@/components/staff/ui";
import { expiryState } from "@/lib/dsc/rules";
import type { ClientPage } from "@/lib/tasks/clientPage";
import { bucketOf, formatDate, formatDateTime } from "@/lib/tasks/rules";
import { call } from "./api";

export default function ClientOverview({ code }: { code: string }) {
  const [data, setData] = useState<ClientPage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = () =>
      call<ClientPage>(`/api/staff/clients/view?code=${encodeURIComponent(code)}`).then(
        (d) => {
          setData(d);
          setError("");
        },
        (err: Error) => setError(err.message)
      );
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [code]);

  const back = (
    <Link href="/staff/clients" className="text-sm font-medium text-navy/60 hover:text-saffron">
      ← All clients
    </Link>
  );
  if (!data) {
    return (
      <div>
        {back}
        <p className={`mt-4 text-sm ${error ? "text-red-600" : "text-navy/60"}`}>{error || "Loading…"}</p>
      </div>
    );
  }

  const { client, open, completed, dscs, today } = data;
  const overdue = open.filter((t) => !t.waitingClient && bucketOf(t.dueDate, today) === "overdue").length;
  const figures = [
    ["Open", open.length, "text-navy"],
    ["Overdue", overdue, "text-red-600"],
    ["Waiting for client", open.filter((t) => t.waitingClient).length, "text-sky-800"],
    ["Completed", data.completedTotal, "text-emerald-700"],
  ] as const;

  const row = (t: ClientPage["open"][number]) => (
    <li key={t.id} className="staff-card staff-lift rounded-xl border border-navy/10 bg-white">
      <Link href={`/staff/tasks/${t.id}`} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <span className="flex min-w-0 items-start gap-3">
          {t.assigneeId && <Avatar id={t.assigneeId} name={t.assigneeName} />}
          <span className="min-w-0">
            <span className="block break-words font-medium text-navy">{t.title}</span>
            <span className="block text-sm text-navy/60">{t.assigneeName}</span>
            {t.waitingClient && (
              <span className="mt-1 block break-words text-xs text-sky-800">
                Waiting for client since {formatDate(t.waitingClient.since)} · {t.waitingClient.note}
              </span>
            )}
          </span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
          {t.total > 0 && <span className="rounded-full bg-navy/5 px-2.5 py-0.5 text-navy/70">{t.done}/{t.total} ticked</span>}
          <span className={t.status === "open" && bucketOf(t.dueDate, today) === "overdue" ? "font-semibold text-red-600" : "text-navy/70"}>
            {t.completedAt ? `Done ${formatDateTime(t.completedAt)}` : formatDate(t.dueDate)}
          </span>
        </span>
      </Link>
    </li>
  );

  return (
    <div>
      {back}
      <h1 className="mt-3 break-words font-serif text-2xl text-navy">{client.name}</h1>
      <p className="mt-2 text-sm text-navy/60">
        {[`Client ID ${client.code}`, client.constitution, client.joinedYear && `With us since ${client.joinedYear}`].filter(Boolean).join(" · ")}
      </p>

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {figures.map(([label, value, tone]) => (
          <div key={label} className={`${CARD} !p-4`}>
            <dd className={`font-serif text-3xl ${value ? tone : "text-navy/30"}`}>{value}</dd>
            <dt className="mt-1 text-xs text-navy/70">{label}</dt>
          </div>
        ))}
      </dl>

      <h2 className="mt-8 font-serif text-lg text-navy">Open tasks ({open.length})</h2>
      {open.length === 0 ? <p className="mt-2 text-sm text-navy/60">Nothing open for this client.</p> : <ul className="staff-stagger mt-3 space-y-2">{open.map(row)}</ul>}

      <h2 className="mt-8 font-serif text-lg text-navy">DSCs ({dscs.length})</h2>
      {dscs.length === 0 ? (
        <p className="mt-2 text-sm text-navy/60">No DSC is recorded for this client.</p>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {dscs.map((d) => {
            const expiry = expiryState(d.expiryDate, today);
            return (
              <li key={d.id} className={`${CARD} !p-4 text-sm`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-navy">{d.dscNo}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${d.status === "IN" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                    {d.status}
                  </span>
                </div>
                <p className="mt-1 break-words text-navy">{d.partyName}</p>
                <p className={`text-xs ${expiry === "expired" ? "text-red-600" : expiry === "soon" ? "text-amber-700" : "text-navy/60"}`}>
                  {d.expiryDate ? `${expiry === "expired" ? "Expired" : "Expires"} ${formatDate(d.expiryDate)}` : "No expiry date"}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-8 font-serif text-lg text-navy">Completed tasks ({data.completedTotal})</h2>
      {completed.length === 0 ? <p className="mt-2 text-sm text-navy/60">Nothing completed yet.</p> : <ul className="mt-3 space-y-2">{completed.map(row)}</ul>}
      {data.completedTotal > completed.length && <p className="mt-2 text-xs text-navy/50">Showing the latest {completed.length}.</p>}
    </div>
  );
}
