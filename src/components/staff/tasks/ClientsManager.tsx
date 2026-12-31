"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { readWorkbookFile } from "@/lib/gst/readWorkbook";
import { writeXlsx, type CellInput } from "@/lib/gst/writeXlsx";
import {
  CONSTITUTIONS,
  IMPORT_BATCH,
  NEWEST_FIRST,
  PAGE_SIZE,
  parseClientSheets,
  type Client,
  type ClientFacets,
  type ClientSort,
  type ClientView,
  type ParsedClients,
} from "@/lib/tasks/clientRules";
import { todayIST } from "@/lib/tasks/rules";
import { call } from "./api";

const HEADINGS = ["Client ID", "Client Name", "Constitution", "Year of Joining"];
const EMPTY = { code: "", name: "", constitution: "", joinedYear: "" };

const COLUMNS: { key: ClientSort; label: string }[] = [
  { key: "code", label: HEADINGS[0] },
  { key: "name", label: HEADINGS[1] },
  { key: "constitution", label: HEADINGS[2] },
  { key: "year", label: HEADINGS[3] },
];

const SORTS: { value: string; label: string }[] = [
  { value: "code:desc", label: "Newest first (Client ID)" },
  { value: "code:asc", label: "Oldest first (Client ID)" },
  { value: "name:asc", label: "Name, A to Z" },
  { value: "name:desc", label: "Name, Z to A" },
  { value: "constitution:asc", label: "Constitution, A to Z" },
  { value: "constitution:desc", label: "Constitution, Z to A" },
  { value: "year:desc", label: "Year of joining, latest first" },
  { value: "year:asc", label: "Year of joining, earliest first" },
];

function download(name: string, rows: CellInput[][]) {
  const bytes = writeXlsx([
    {
      name: "Clients",
      colWidths: [16, 46, 28, 18],
      rows: [HEADINGS.map((v) => ({ v, s: "header" as const })), ...rows],
      freeze: { rows: 1 },
      // Excel's own sort and filter buttons on the headings.
      ...(rows.length ? { autoFilter: `A1:D${rows.length + 1}` } : {}),
    },
  ]);
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ClientsManager({ canDelete }: { canDelete: boolean }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [view, setView] = useState<ClientView>(NEWEST_FIRST);
  const [facets, setFacets] = useState<ClientFacets>({ years: [], constitutions: [] });
  const latest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<(typeof EMPTY & { mode: "add" | "update" }) | null>(null);
  const [upload, setUpload] = useState<ParsedClients | null>(null);
  const [progress, setProgress] = useState("");

  const load = useCallback(async () => {
    // A slow reply to an earlier choice must not replace a later one.
    const ticket = ++latest.current;
    try {
      const data = await call<{ clients: Client[]; total: number }>(
        `/api/staff/clients?${new URLSearchParams({ ...view, page: String(page) })}`
      );
      if (ticket !== latest.current) return;
      setClients(data.clients);
      setTotal(data.total);
      setError("");
    } catch (err) {
      if (ticket !== latest.current) return;
      setError((err as Error).message);
    }
    setLoading(false);
  }, [view, page]);

  const loadFacets = useCallback(async () => {
    try {
      setFacets(await call<ClientFacets>("/api/staff/clients?facets=1"));
    } catch {
      // The list still works without the drop-down choices.
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadFacets();
  }, [loadFacets]);

  useEffect(() => {
    // Waits for a pause in typing before searching.
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNotice(await work());
      await Promise.all([load(), loadFacets()]);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const ok = await run(async () => {
      await call("/api/staff/clients", "POST", form);
      return form.mode === "add" ? `${form.name} added.` : "Changes saved.";
    });
    if (ok) setForm(null);
  }

  async function chooseFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    setUpload(null);
    try {
      const book = await readWorkbookFile(file);
      const parsed = parseClientSheets(book.sheets.filter((s) => !s.hidden));
      if (parsed.noHeader) {
        setError('No "Client ID" and "Client Name" headings were found. Use the template to lay the file out.');
      } else if (book.sheets.some((s) => s.truncated)) {
        setError("That file is too long to read in one go. Split it into smaller files.");
      } else {
        setUpload(parsed);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function importAll() {
    if (!upload) return;
    let added = 0;
    let updated = 0;
    const ok = await run(async () => {
      for (let i = 0; i < upload.clients.length; i += IMPORT_BATCH) {
        setProgress(`Importing ${i + 1} to ${Math.min(i + IMPORT_BATCH, upload.clients.length)} of ${upload.clients.length}…`);
        const res = await call<{ added: number; updated: number }>("/api/staff/clients", "POST", {
          action: "import",
          clients: upload.clients.slice(i, i + IMPORT_BATCH),
        });
        added += res.added;
        updated += res.updated;
      }
      return `Import finished: ${added} added, ${updated} updated.`;
    });
    setProgress("");
    if (ok) setUpload(null);
    else if (added + updated > 0) setNotice(`${added} added and ${updated} updated before it stopped. Import the same file again to finish.`);
  }

  async function exportAll() {
    await run(async () => {
      const data = await call<{ clients: Client[] }>("/api/staff/clients?all=1");
      download(
        `Clients_${todayIST()}.xlsx`,
        data.clients.map((c) => [
          { v: c.code, s: "text" },
          { v: c.name, s: "textWrap" },
          { v: c.constitution, s: "text" },
          { v: c.joinedYear ?? "", s: "textCenter" },
        ])
      );
      return `${data.clients.length} clients exported.`;
    });
  }

  const field = (key: keyof typeof EMPTY) => ({
    value: form?.[key] ?? "",
    onChange: (e: { target: { value: string } }) => setForm((f) => f && { ...f, [key]: e.target.value }),
    className: INPUT,
  });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(view.code || view.name || view.constitution || view.year);

  // Any change of sort or filter starts again from the first page.
  function change(next: Partial<ClientView>) {
    setView((v) => ({ ...v, ...next }));
    setPage(0);
  }
  const clearFilters = () => change({ code: "", name: "", constitution: "", year: "" });

  // One filter control per column, used under the headings and, on phones,
  // above the table.
  function filter(key: ClientSort, label: string) {
    const common = {
      "aria-label": `Filter by ${label}`,
      className: `${INPUT} !mt-0 !w-full !px-2 !py-1.5 text-sm font-normal normal-case tracking-normal`,
    };
    if (key === "code" || key === "name") {
      return <input {...common} placeholder={key === "code" ? "ID contains" : "Name contains"} value={view[key]} onChange={(e) => change({ [key]: e.target.value })} />;
    }
    const options = key === "year" ? facets.years : facets.constitutions;
    return (
      <select {...common} value={view[key]} onChange={(e) => change({ [key]: e.target.value })}>
        <option value="">{key === "year" ? "All years" : "All constitutions"}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-2xl text-navy">Clients</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN_QUIET} onClick={() => download("Client_upload_template.xlsx", [])}>
            Download template
          </button>
          <label className={`${BTN_QUIET} cursor-pointer`}>
            Bulk upload
            <input type="file" accept=".xlsx,.csv" onChange={chooseFile} disabled={busy} className="sr-only" />
          </label>
          <button type="button" className={BTN_QUIET} disabled={busy} onClick={exportAll}>
            Export to Excel
          </button>
          <button type="button" className={BTN} onClick={() => setForm({ ...EMPTY, mode: "add" })}>
            Add client
          </button>
        </div>
      </div>

      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      {notice && <p className="mt-3 text-sm font-medium text-emerald-700">{notice}</p>}

      {upload && (
        <section className={`${CARD} mt-5`}>
          <h2 className="font-serif text-lg text-navy">Check before importing</h2>
          <p className="mt-2 text-sm text-navy/70">
            {upload.clients.length} client{upload.clients.length === 1 ? "" : "s"} ready.
            {upload.problems.length > 0 && ` ${upload.problems.length} row(s) will be left out.`} A Client ID
            that is already in the list updates that client.
          </p>
          {upload.problems.length > 0 && (
            <ul className="mt-3 max-h-40 overflow-y-auto rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {upload.problems.slice(0, 200).map((p) => (
                <li key={p.row}>
                  Row {p.row}: {p.message}
                </li>
              ))}
            </ul>
          )}
          {upload.clients.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-navy/50">
                  <tr>
                    {HEADINGS.map((h) => (
                      <th key={h} className="py-2 pr-4">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {upload.clients.slice(0, 5).map((c) => (
                    <tr key={c.code} className="border-t border-navy/5 text-navy">
                      <td className="py-2 pr-4">{c.code}</td>
                      <td className="py-2 pr-4">{c.name}</td>
                      <td className="py-2 pr-4">{c.constitution}</td>
                      <td className="py-2 pr-4">{c.joinedYear}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {upload.clients.length > 5 && <p className="mt-1 text-xs text-navy/50">First 5 shown.</p>}
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={BTN} disabled={busy || !upload.clients.length} onClick={importAll}>
              Import {upload.clients.length}
            </button>
            <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setUpload(null)}>
              Cancel
            </button>
            <span className="text-sm text-navy/60">{progress}</span>
          </div>
        </section>
      )}

      {form && (
        <form onSubmit={save} className={`${CARD} mt-5 grid gap-4 sm:grid-cols-2`}>
          <h2 className="font-serif text-lg text-navy sm:col-span-2">
            {form.mode === "add" ? "Add client" : "Edit client"}
          </h2>
          <label className="text-sm font-medium text-navy">
            Client ID
            <input required maxLength={30} disabled={form.mode === "update"} {...field("code")} />
          </label>
          <label className="text-sm font-medium text-navy">
            Client name
            <input required maxLength={200} {...field("name")} />
          </label>
          <label className="text-sm font-medium text-navy">
            Constitution
            <select {...field("constitution")}>
              <option value="">Not set</option>
              {[...new Set([...CONSTITUTIONS, form.constitution].filter(Boolean))].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-navy">
            Year of joining
            <input inputMode="numeric" maxLength={4} {...field("joinedYear")} />
          </label>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button type="submit" disabled={busy} className={BTN}>
              Save client
            </button>
            <button type="button" className={BTN_QUIET} onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="w-full text-sm font-medium text-navy sm:w-64">
          Sort
          <select
            value={`${view.sort}:${view.dir}`}
            onChange={(e) => {
              const [sort, dir] = e.target.value.split(":") as [ClientSort, ClientView["dir"]];
              change({ sort, dir });
            }}
            className={`${INPUT} !py-2 text-sm`}
          >
            {SORTS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <button type="button" className={`${BTN_QUIET} staff-appear`} onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:hidden">
        {COLUMNS.map((c) => (
          <div key={c.key}>{filter(c.key, c.label)}</div>
        ))}
      </div>

      <div className="staff-card mt-3 overflow-x-auto rounded-2xl border border-navy/10 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-navy/10 text-xs uppercase tracking-wider text-navy/50">
            <tr>
              {COLUMNS.map((c) => {
                const sorted = view.sort === c.key;
                return (
                  <th key={c.key} className="px-4 pt-3 pb-2" aria-sort={sorted ? (view.dir === "asc" ? "ascending" : "descending") : "none"}>
                    <button
                      type="button"
                      className={`flex items-center gap-1 font-semibold uppercase tracking-wider hover:text-saffron ${sorted ? "text-navy" : ""}`}
                      // A second press on the same heading reverses it.
                      onClick={() => change({ sort: c.key, dir: sorted ? (view.dir === "asc" ? "desc" : "asc") : c.key === "year" || c.key === "code" ? "desc" : "asc" })}
                    >
                      {c.label}
                      <span aria-hidden="true">{sorted ? (view.dir === "asc" ? "▲" : "▼") : "↕"}</span>
                    </button>
                  </th>
                );
              })}
              <th className="px-4 pt-3 pb-2">Actions</th>
            </tr>
            <tr className="hidden sm:table-row">
              {COLUMNS.map((c) => (
                <th key={c.key} className="px-4 pb-3">
                  {filter(c.key, c.label)}
                </th>
              ))}
              <th className="px-4 pb-3" />
            </tr>
          </thead>
          <tbody>
            {clients.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-navy/50">
                  {loading ? "Loading…" : filtered ? "No client matches these filters." : "No clients yet."}
                </td>
              </tr>
            )}
            {clients.map((c) => (
              <tr key={c.code} className="border-b border-navy/5 last:border-0">
                <td className="whitespace-nowrap px-4 py-3 text-navy/70">{c.code}</td>
                <td className="px-4 py-3 font-medium text-navy">
                  <Link href={`/staff/clients/view?code=${encodeURIComponent(c.code)}`} className="underline-offset-2 hover:text-saffron hover:underline">
                    {c.name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-navy/70">{c.constitution || "—"}</td>
                <td className="px-4 py-3 text-navy/70">{c.joinedYear ?? "—"}</td>
                <td className="px-4 py-3">
                  <div className="flex gap-3 whitespace-nowrap text-xs font-medium">
                    <button
                      type="button"
                      className="text-navy hover:text-saffron"
                      onClick={() => {
                        setForm({ mode: "update", code: c.code, name: c.name, constitution: c.constitution, joinedYear: String(c.joinedYear ?? "") });
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Edit
                    </button>
                    <Link href={`/staff/clients/view?code=${encodeURIComponent(c.code)}`} className="text-navy hover:text-saffron">
                      View
                    </Link>
                    {canDelete && (
                      <button
                        type="button"
                        className="text-navy/40 hover:text-red-600"
                        disabled={busy}
                        onClick={() =>
                          confirm(`Delete ${c.name} from the client list? Their tasks are kept.`) &&
                          run(async () => {
                            await call("/api/staff/clients", "POST", { action: "delete", code: c.code });
                            return `${c.name} deleted.`;
                          })
                        }
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-navy/60">
        <span>
          {total.toLocaleString("en-IN")} client{total === 1 ? "" : "s"}
          {filtered ? " match" + (total === 1 ? "es" : "") : ""}
        </span>
        <span className="flex items-center gap-3">
          <button type="button" className={BTN_QUIET} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          Page {page + 1} of {pages}
          <button type="button" className={BTN_QUIET} disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </span>
      </div>
    </div>
  );
}
