"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BTN, BTN_QUIET, INPUT } from "@/components/staff/ui";
import { call } from "@/components/staff/tasks/api";
import {
  DEFAULT_SORT,
  DSC_COLUMNS,
  expiryState,
  remarkLines,
  viewDsc,
  type DscColumn,
  type DscFilters,
  type DscRecord,
  type DscSort,
  type DscStatus,
} from "@/lib/dsc/rules";
import { formatDate } from "@/lib/tasks/rules";
import ColumnMenu from "./ColumnMenu";
import { DscForm, MovementForm } from "./DscForms";
import DscUpload from "./DscUpload";
import { downloadRegister } from "./download";

type Data = { records: DscRecord[]; today: string };
type Filter = "all" | "IN" | "OUT" | "expired" | "soon";
type Panel = { kind: "add" } | { kind: "edit"; id: string } | { kind: "move"; id: string; direction: DscStatus } | { kind: "upload" } | null;

/** A shown PIN is hidden again after this long. */
const PIN_SHOWN_MS = 30_000;

export default function DscRegister({ canEdit, canDelete }: { canEdit: boolean; canDelete: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<DscSort>(DEFAULT_SORT);
  const [columnFilters, setColumnFilters] = useState<DscFilters>({});
  const [panel, setPanel] = useState<Panel>(null);
  const [pins, setPins] = useState<Record<string, string>>({});
  const [withPins, setWithPins] = useState(false);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const load = useCallback(async () => {
    try {
      setData(await call<Data>("/api/staff/dsc"));
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    // Loading on mount and when the tab is looked at again, so IN/OUT is current.
    const first = setTimeout(load, 0);
    const seen = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", seen);
    const pending = timers.current;
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", seen);
      pending.forEach(clearTimeout);
    };
  }, [load]);

  function open(next: Panel) {
    setPanel(next);
    if (next) requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }
  const saved = () => {
    setPanel(null);
    load();
  };

  const hide = (id: string) => setPins((p) => Object.fromEntries(Object.entries(p).filter(([key]) => key !== id)));

  async function show(id: string) {
    setError("");
    try {
      const { pin } = await call<{ pin: string }>("/api/staff/dsc", "POST", { action: "pin", id });
      setPins((p) => ({ ...p, [id]: pin }));
      clearTimeout(timers.current.get(id));
      timers.current.set(id, setTimeout(() => hide(id), PIN_SHOWN_MS));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function exportExcel() {
    if (!data) return;
    setBusy(true);
    setError("");
    try {
      const all = withPins ? (await call<{ pins: Record<string, string> }>("/api/staff/dsc", "POST", { action: "pins" })).pins : undefined;
      downloadRegister(shown, `DSC_Register_${data.today}.xlsx`, all);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  if (!data) {
    return error ? (
      <p role="alert" className="text-sm font-medium text-red-600">{error}</p>
    ) : (
      <p className="text-sm text-navy/60">Loading the register…</p>
    );
  }

  const { records, today } = data;
  const counts: Record<Filter, number> = { all: records.length, IN: 0, OUT: 0, expired: 0, soon: 0 };
  for (const r of records) {
    counts[r.status]++;
    const state = expiryState(r.expiryDate, today);
    if (state === "expired" || state === "soon") counts[state]++;
  }
  const term = q.trim().toLowerCase();
  const shown = viewDsc(
    records.filter(
      (r) =>
        (filter === "all" || (filter === "IN" || filter === "OUT" ? r.status === filter : expiryState(r.expiryDate, today) === filter)) &&
        (!term || [r.dscNo, r.partyName, r.entityName, r.entityCode ?? ""].some((v) => v.toLowerCase().includes(term)))
    ),
    sort,
    columnFilters
  );
  const columns = Object.keys(DSC_COLUMNS) as DscColumn[];
  const narrowed = filter !== "all" || Boolean(term) || Object.values(columnFilters).some((v) => v?.length);
  const menu = (column: DscColumn, alignRight?: boolean) => (
    <ColumnMenu
      column={column}
      records={records}
      sort={sort}
      onSort={setSort}
      ticked={columnFilters[column] ?? []}
      onTick={(values) => setColumnFilters((f) => ({ ...f, [column]: values }))}
      alignRight={alignRight}
    />
  );
  function clearFilters() {
    setFilter("all");
    setQ("");
    setColumnFilters({});
  }
  const target = panel && "id" in panel ? records.find((r) => r.id === panel.id) : undefined;

  const pill = (status: DscStatus) => (
    <span
      className={`inline-block rounded-full px-3 py-0.5 text-xs font-bold ${
        status === "IN" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
      }`}
    >
      {status}
    </span>
  );
  const remark = (r: DscRecord) => {
    const lines = remarkLines(r);
    return lines.length ? (
      lines.map((l) => (
        <p key={l.label} className="break-words">
          <span className="text-navy/50">{l.label}:</span> {l.text}
        </p>
      ))
    ) : (
      <span className="text-navy/40">—</span>
    );
  };
  const expiry = (r: DscRecord) => {
    const state = expiryState(r.expiryDate, today);
    return (
      <span className={state === "expired" ? "font-semibold text-red-600" : state === "soon" ? "font-semibold text-amber-700" : ""}>
        {r.expiryDate ? formatDate(r.expiryDate) : "—"}
        {state === "expired" && <span className="block text-xs">Expired</span>}
        {state === "soon" && <span className="block text-xs">Expiring soon</span>}
      </span>
    );
  };
  const pin = (r: DscRecord) => {
    if (!r.hasPin) return <span className="text-navy/40">—</span>;
    if (!canEdit) return <span className="text-navy/40" title="Only Managers and Super Admins can see PINs">••••••</span>;
    const value = pins[r.id];
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2">
        <span className="whitespace-nowrap font-mono max-lg:whitespace-normal max-lg:break-all">{value ?? "••••••"}</span>
        <button
          type="button"
          className="text-xs font-medium text-navy underline underline-offset-2 hover:text-saffron"
          onClick={() => (value === undefined ? show(r.id) : hide(r.id))}
          aria-label={`${value === undefined ? "Show" : "Hide"} PIN of ${r.partyName}`}
        >
          {value === undefined ? "Show" : "Hide"}
        </button>
      </span>
    );
  };
  const actions = (r: DscRecord) => (
    <span className="inline-flex items-center gap-3 whitespace-nowrap">
      <button
        type="button"
        className="rounded-full border border-navy/20 px-3 py-1 text-xs font-semibold text-navy transition-colors hover:border-saffron hover:text-saffron"
        onClick={() => open({ kind: "move", id: r.id, direction: r.status === "IN" ? "OUT" : "IN" })}
      >
        {r.status === "IN" ? "Outward" : "Inward"}
      </button>
      {canEdit && (
        <button type="button" className="text-xs font-medium text-navy/60 underline-offset-2 hover:text-saffron hover:underline" onClick={() => open({ kind: "edit", id: r.id })}>
          Edit
        </button>
      )}
    </span>
  );

  const FILTERS: [Filter, string][] = [
    ["all", "All"],
    ["IN", "IN"],
    ["OUT", "OUT"],
    ["expired", "Expired"],
    ["soon", "Expiring in 30 days"],
  ];

  return (
    <div className="space-y-5">
      <div ref={top} className="flex scroll-mt-28 flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-2xl text-navy">DSC Register</h1>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button type="button" className={BTN} onClick={() => open({ kind: "add" })}>
                Add DSC
              </button>
              <button type="button" className={BTN_QUIET} onClick={() => open({ kind: "upload" })}>
                Bulk upload
              </button>
            </>
          )}
          <button type="button" className={BTN_QUIET} onClick={exportExcel} disabled={busy || !shown.length}>
            {busy ? "Preparing…" : "Export to Excel"}
          </button>
          {canEdit && (
            <label className="flex items-center gap-1.5 text-xs text-navy/70">
              <input type="checkbox" checked={withPins} onChange={(e) => setWithPins(e.target.checked)} className="h-4 w-4 accent-saffron" />
              with PINs
            </label>
          )}
        </div>
      </div>

      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}

      {panel?.kind === "add" && <DscForm key="add" record={null} today={today} canDelete={false} onClose={() => setPanel(null)} onSaved={saved} />}
      {panel?.kind === "edit" && target && (
        <DscForm key={target.id} record={target} today={today} canDelete={canDelete} onClose={() => setPanel(null)} onSaved={saved} />
      )}
      {panel?.kind === "move" && target && (
        <MovementForm
          key={target.id + panel.direction}
          record={target}
          direction={panel.direction}
          today={today}
          onClose={() => setPanel(null)}
          onSaved={saved}
        />
      )}
      {panel?.kind === "upload" && <DscUpload records={records} today={today} onClose={() => setPanel(null)} onUploaded={load} />}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              filter === key ? "border-navy bg-navy text-white" : "border-navy/15 bg-white text-navy hover:border-saffron"
            }`}
          >
            {label} ({counts[key]})
          </button>
        ))}
        <input
          type="search"
          aria-label="Search the register"
          placeholder="Search party, entity or DSC No."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className={`${INPUT} !mt-0 sm:ml-auto sm:!w-72`}
        />
      </div>

      {/* Phones have no column headings, so the same buttons sit here. */}
      <div className="flex flex-wrap gap-2 lg:hidden">
        {columns.map((column) => (
          <div key={column} className="rounded-full border border-navy/15 bg-white px-3 py-1.5 text-sm">
            {menu(column)}
          </div>
        ))}
      </div>

      {(narrowed || sort.column !== DEFAULT_SORT.column || sort.dir !== DEFAULT_SORT.dir) && (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-navy/70">
          <span>
            Showing {shown.length} of {records.length}, sorted by {DSC_COLUMNS[sort.column].label} ({DSC_COLUMNS[sort.column][sort.dir].toLowerCase()})
          </span>
          <button
            type="button"
            className="font-medium text-navy underline underline-offset-2 hover:text-saffron"
            onClick={() => {
              clearFilters();
              setSort(DEFAULT_SORT);
            }}
          >
            Reset
          </button>
        </p>
      )}

      {!records.length ? (
        <p className="rounded-2xl border border-navy/10 bg-white p-6 text-sm text-navy/60">
          {canEdit ? "The register is empty. Add a DSC or upload your list." : "The register is empty."}
        </p>
      ) : (
        <>
          {/* No clipping here: the column menus open over the table. */}
          <div className="hidden rounded-2xl border border-navy/10 bg-white shadow-sm lg:block">
            <table className="w-full text-left text-sm text-navy">
              <thead className="border-b border-navy/10 text-xs uppercase tracking-wide text-navy/50">
                <tr>
                  {columns.map((column) => (
                    <th
                      key={column}
                      scope="col"
                      aria-sort={sort.column !== column ? "none" : sort.dir === "asc" ? "ascending" : "descending"}
                      className="px-3 py-3 font-semibold"
                    >
                      {menu(column, column === "remark" || column === "expiry")}
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-3 font-semibold">DSC PIN</th>
                  <th scope="col" className="px-3 py-3" />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-b border-navy/5 align-top last:border-0 hover:bg-navy/[0.02]">
                    <td className="whitespace-nowrap px-3 py-3 font-medium">{r.dscNo}</td>
                    <td className="px-3 py-3">{r.entityName || <span className="text-navy/40">—</span>}</td>
                    <td className="px-3 py-3 font-medium">{r.partyName}</td>
                    <td className="px-3 py-3">{pill(r.status)}</td>
                    <td className="px-3 py-3">{remark(r)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{expiry(r)}</td>
                    <td className="px-3 py-3">{pin(r)}</td>
                    <td className="px-3 py-3 text-right">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!shown.length && (
            <p className="rounded-2xl border border-navy/10 bg-white p-6 text-sm text-navy/60">Nothing matches.</p>
          )}
          <ul className="space-y-3 lg:hidden">
            {shown.map((r) => (
              <li key={r.id} className="rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{r.partyName}</p>
                    <p className="break-words text-navy/60">{[r.dscNo, r.entityName].filter(Boolean).join(" · ")}</p>
                  </div>
                  {pill(r.status)}
                </div>
                <div className="mt-2">{remark(r)}</div>
                <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
                  <div>
                    <dt className="text-xs text-navy/50">Expiry Date</dt>
                    <dd>{expiry(r)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-navy/50">DSC PIN</dt>
                    <dd>{pin(r)}</dd>
                  </div>
                </dl>
                <div className="mt-3">{actions(r)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
