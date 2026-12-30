"use client";

import { useState, type FormEvent } from "react";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { ROLE_LABELS, groupOptions, groupPath, isWithin, type Board } from "@/lib/tasks/rules";
import { markSeen } from "@/components/staff/notifications/seen";
import { call } from "./api";
import ClientPicker, { type ClientChoice } from "./ClientPicker";
import ItemsEditor from "./ItemsEditor";

// New task. Picking a checklist copies its items in, so they can be changed
// for this one task without touching the preset.
export default function TaskForm({
  board,
  onDone,
  onCancel,
}: {
  board: Board;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [client, setClient] = useState<ClientChoice>({ code: null, name: "" });
  const [groupId, setGroupId] = useState("");
  const [presetId, setPresetId] = useState("");
  const [items, setItems] = useState<string[]>([]);
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [monthly, setMonthly] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Checklists of the chosen group and everything inside it.
  const presets = board.presets.filter((p) => groupId && isWithin(board.groups, p.groupId, groupId));
  const chosen = board.presets.find((p) => p.id === presetId);
  // Shows where inside the chosen group each checklist sits.
  const label = (p: (typeof presets)[number]) => {
    const inner = groupPath(board.groups, p.groupId).slice(groupPath(board.groups, groupId).length).replace(/^ › /, "");
    return inner ? `${inner} › ${p.name}` : p.name;
  };

  function choosePreset(id: string) {
    setPresetId(id);
    const preset = board.presets.find((p) => p.id === id);
    setItems(preset ? [...preset.items] : []);
    // Fills the title, unless the person has typed their own.
    if (!title || title === chosen?.name) setTitle(preset?.name ?? "");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await call<{ id: string }>("/api/staff/tasks", "POST", {
        title,
        clientCode: client.code,
        clientName: client.name,
        groupId: chosen?.groupId ?? groupId,
        presetName: chosen?.name ?? "",
        items,
        assigneeId,
        dueDate,
        monthly,
        notes,
      });
      if (assigneeId === board.me.id) markSeen(board.me.id, created.id);
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${CARD} grid gap-4 sm:grid-cols-2`}>
      <h2 className="font-serif text-lg text-navy sm:col-span-2">New task</h2>
      <label className="text-sm font-medium text-navy">
        Group
        <select
          value={groupId}
          onChange={(e) => {
            setGroupId(e.target.value);
            choosePreset("");
          }}
          className={INPUT}
        >
          <option value="">No group</option>
          {groupOptions(board.groups).map((g) => (
            <option key={g.id} value={g.id}>
              {g.path}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium text-navy">
        Checklist
        <select value={presetId} onChange={(e) => choosePreset(e.target.value)} disabled={!groupId} className={INPUT}>
          <option value="">{groupId && !presets.length ? "No checklist in this group yet" : "No preset"}</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {label(p)}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium text-navy">
        Task title
        <input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className={INPUT} />
      </label>
      <ClientPicker value={client} onChange={setClient} />
      <label className="text-sm font-medium text-navy">
        Assign to
        <select required value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={INPUT}>
          <option value="">Choose a person</option>
          {board.people
            .filter((p) => p.active)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({ROLE_LABELS[p.role]})
              </option>
            ))}
        </select>
      </label>
      <div className="text-sm font-medium text-navy">
        <label>
          Due date
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required={monthly} className={INPUT} />
        </label>
        <label className="mt-2 flex items-center gap-2 font-normal">
          <input type="checkbox" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} className="h-4 w-4 accent-saffron" />
          Repeat every month on this date
        </label>
      </div>
      <div className="sm:col-span-2">
        <p className="mb-2 text-sm font-medium text-navy">
          Checklist items {presetId && <span className="font-normal text-navy/50">(change them for this task if needed)</span>}
        </p>
        <ItemsEditor items={items} onChange={setItems} />
      </div>
      <label className="text-sm font-medium text-navy sm:col-span-2">
        Notes (optional)
        <textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className={INPUT} />
        <span className="mt-1 block text-xs font-normal text-navy/50">
          Don&apos;t type passwords, PAN or Aadhaar numbers here.
        </span>
      </label>
      {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className={BTN}>
          {busy ? "Saving…" : "Create task"}
        </button>
        <button type="button" onClick={onCancel} className={BTN_QUIET}>
          Cancel
        </button>
      </div>
    </form>
  );
}
