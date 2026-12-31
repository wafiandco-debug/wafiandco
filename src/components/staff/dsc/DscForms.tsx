"use client";

import { useState, type FormEvent } from "react";
import SimilarPopup from "./SimilarPopup";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import ClientPicker from "@/components/staff/tasks/ClientPicker";
import { call } from "@/components/staff/tasks/api";
import { formatDate } from "@/lib/tasks/rules";
import { NO_ENTITY, type DscRecord, type DscStatus } from "@/lib/dsc/rules";

const LABEL = "block text-sm font-medium text-navy";

function useSave(done: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A save held back because the name looks like one already registered.
  const [held, setHeld] = useState<{ body: object; similar: DscRecord[] } | null>(null);
  async function save(body: object) {
    setBusy(true);
    setError("");
    try {
      const res = await call<{ ok: boolean; similar?: DscRecord[] }>("/api/staff/dsc", "POST", body);
      if (res.similar?.length) {
        setHeld({ body, similar: res.similar });
        setBusy(false);
      } else done();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  const confirm = () => {
    if (!held) return;
    setHeld(null);
    save({ ...held.body, confirmed: true });
  };
  return { busy, error, save, held, confirm, cancel: () => setHeld(null) };
}

/** Records that a DSC has come in or gone out. */
export function MovementForm({
  record,
  direction,
  today,
  onClose,
  onSaved,
}: {
  record: DscRecord;
  direction: DscStatus;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(today);
  const [by, setBy] = useState("");
  const { busy, error, save } = useSave(onSaved);
  const inward = direction === "IN";

  function submit(e: FormEvent) {
    e.preventDefault();
    save({ action: "move", id: record.id, direction, date, by });
  }

  return (
    <form onSubmit={submit} className={`${CARD} staff-appear`}>
      <h2 className="font-serif text-lg text-navy">{inward ? "Inward" : "Outward"}: {record.partyName}</h2>
      <p className="mt-1 break-words text-sm text-navy/60">{[record.dscNo, record.entityName].filter(Boolean).join(" · ")}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className={LABEL}>
          Date
          <input type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
        </label>
        <div>
          <label className={LABEL}>
            {inward ? "Inward by" : "Outward by"}
            <input
              required
              autoFocus
              maxLength={120}
              value={by}
              onChange={(e) => setBy(e.target.value)}
              placeholder={inward ? "Name of the person who brought it" : "Name of the person taking it"}
              className={INPUT}
            />
          </label>
          {inward && (
            <label className="mt-2 flex items-center gap-2 text-sm text-navy">
              <input type="checkbox" checked={by === "New"} onChange={(e) => setBy(e.target.checked ? "New" : "")} className="h-4 w-4 accent-saffron" />
              New DSC
            </label>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="submit" className={BTN} disabled={busy}>
          {busy ? "Saving…" : inward ? "Mark IN" : "Mark OUT"}
        </button>
        <button type="button" className={BTN_QUIET} onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Adds a DSC, or corrects one. */
export function DscForm({
  record,
  nextNo,
  today,
  canDelete,
  onClose,
  onSaved,
}: {
  record: DscRecord | null;
  /** The number a new entry is expected to get. */
  nextNo: string;
  today: string;
  canDelete: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState({
    partyName: record?.partyName ?? "",
    expiryDate: record?.expiryDate ?? "",
    status: record?.status ?? ("IN" as DscStatus),
    inwardDate: record ? (record.inwardDate ?? "") : today,
    inwardBy: record ? record.inwardBy : "New",
    outwardDate: record?.outwardDate ?? "",
    outwardBy: record?.outwardBy ?? "",
    pin: "",
  });
  // A new entry starts unchosen; an entry without an entity starts as None.
  const [entity, setEntity] = useState<{ code: string | null; name: string }>(() =>
    !record ? { code: null, name: "" } : record.entityName ? { code: record.entityCode, name: record.entityName } : { code: "", name: NO_ENTITY }
  );
  const [removePin, setRemovePin] = useState(false);
  const { busy, error, save, held, confirm, cancel } = useSave(onSaved);
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [key]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    save({ action: "save", id: record?.id, ...f, entityCode: entity.code ?? "", noEntity: entity.code === "", removePin });
  }

  const field = (key: "inwardDate" | "outwardDate" | "expiryDate", label: string) => (
    <label className={LABEL}>
      {label}
      <input type="date" value={f[key]} onChange={set(key)} className={INPUT} />
    </label>
  );
  const name = (key: "inwardBy" | "outwardBy", label: string) => (
    <label className={LABEL}>
      {label}
      <input maxLength={120} value={f[key]} onChange={set(key)} className={INPUT} />
    </label>
  );

  return (
    <form onSubmit={submit} className={`${CARD} staff-appear`}>
      <h2 className="font-serif text-lg text-navy">{record ? `Edit ${record.dscNo}` : "Add DSC"}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={LABEL}>
            DSC No.
            <input
              readOnly
              tabIndex={-1}
              value={record?.dscNo ?? nextNo}
              className={`${INPUT} cursor-not-allowed !bg-navy/5 !text-navy/50 focus:!border-navy/20 focus:!ring-0`}
            />
          </label>
          <p className="mt-1 text-xs text-navy/50">Numbered automatically</p>
        </div>
        <ClientPicker none source="/api/staff/dsc?clients=1&" label="Entity Name" value={entity} onChange={setEntity} />
        <label className={LABEL}>
          Party Name (DSC owner)
          <input required maxLength={120} value={f.partyName} onChange={set("partyName")} className={INPUT} />
        </label>
        <label className={LABEL}>
          Status
          <select value={f.status} onChange={set("status")} className={INPUT}>
            <option value="IN">IN</option>
            <option value="OUT">OUT</option>
          </select>
        </label>
        {field("expiryDate", "Expiry Date")}
        <div>
          <label className={LABEL}>
            DSC PIN
            <input
              type="password"
              autoComplete="new-password"
              maxLength={64}
              value={f.pin}
              onChange={set("pin")}
              disabled={removePin}
              placeholder={record?.hasPin ? "Leave blank to keep it" : ""}
              className={INPUT}
            />
          </label>
          {record?.hasPin && (
            <label className="mt-2 flex items-center gap-2 text-sm text-navy">
              <input type="checkbox" checked={removePin} onChange={(e) => setRemovePin(e.target.checked)} className="h-4 w-4 accent-saffron" />
              Remove the saved PIN
            </label>
          )}
        </div>
        {field("inwardDate", "Inward Date")}
        {name("inwardBy", "Inward by")}
        <div className="hidden lg:block" />
        {field("outwardDate", "Outward Date")}
        {name("outwardBy", "Outward by")}
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" className={BTN} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className={BTN_QUIET} onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {record && canDelete && (
          <button
            type="button"
            disabled={busy}
            className="ml-auto text-sm font-medium text-red-600 underline-offset-2 hover:underline disabled:opacity-60"
            onClick={() => {
              if (window.confirm(`Delete ${record.dscNo} (${record.partyName}) from the register? This can't be undone.`)) {
                save({ action: "delete", id: record.id });
              }
            }}
          >
            Delete
          </button>
        )}
      </div>
      {held && (
        <SimilarPopup title="A similar name is already registered" confirmLabel={record ? "Save anyway" : "Add anyway"} onConfirm={confirm} onCancel={cancel}>
          <p>Check that this is not the same DSC.</p>
          <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto">
            {held.similar.map((r) => (
              <li key={r.id} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
                <span className="block break-words font-medium">{r.partyName}</span>
                <span className="block break-words text-xs text-navy/60">
                  {[r.dscNo, r.entityName || NO_ENTITY, r.status, r.expiryDate ? `Expires ${formatDate(r.expiryDate)}` : ""].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </SimilarPopup>
      )}
    </form>
  );
}
