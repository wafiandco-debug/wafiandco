"use client";

import { useState, type FormEvent } from "react";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { ROLE_LABELS, isSuper, type Board, type Step } from "@/lib/tasks/rules";
import { markSeen } from "@/components/staff/notifications/seen";
import { call } from "./api";
import ClientPicker, { type ClientChoice } from "./ClientPicker";
import GroupPicker from "./GroupPicker";
import ItemsEditor from "./ItemsEditor";
import ScheduleFields, { NEW_SCHEDULE, toSchedule } from "./ScheduleFields";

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
  const [items, setItems] = useState<Step[]>([]);
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [repeats, setRepeats] = useState(false);
  const [schedule, setSchedule] = useState(NEW_SCHEDULE);
  const [createNow, setCreateNow] = useState(true);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Only the checklists of the sub-group picked, not of everything around it.
  const presets = board.presets.filter((p) => p.groupId === groupId);
  const chosen = board.presets.find((p) => p.id === presetId);
  const split = board.groups.some((g) => g.parentId === groupId);
  const noChecklist = !groupId
    ? "Choose a group first"
    : presets.length
      ? "No preset"
      : split
        ? "Choose a sub-group first"
        : "No checklist here yet";

  function choosePreset(id: string) {
    setPresetId(id);
    const preset = board.presets.find((p) => p.id === id);
    setItems(preset ? preset.items.map((label, i) => ({ label, checkerId: preset.checkers[i] ?? null })) : []);
    // Fills the title, unless the person has typed their own.
    if (!title || title === chosen?.name) setTitle(preset?.name ?? "");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const repeat = repeats ? toSchedule(schedule) : null;
    if (repeats && !repeat) return setError("Check the creation day and the due day.");
    setBusy(true);
    setError("");
    try {
      const created = await call<{ id: string }>("/api/staff/tasks", "POST", {
        title,
        clientCode: client.code,
        clientName: client.name,
        groupId: chosen?.groupId ?? groupId,
        presetName: chosen?.name ?? "",
        presetId: chosen?.id ?? "",
        items: items.map((s) => s.label),
        checkers: items.map((s) => s.checkerId),
        assigneeId,
        dueDate: repeats && !createNow ? "" : dueDate,
        repeat: repeat && { ...repeat, createNow },
        notes,
      });
      if (created.id && assigneeId === board.me.id) markSeen(board.me.id, created.id);
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${CARD} grid gap-4 sm:grid-cols-2`}>
      <h2 className="font-serif text-lg text-navy sm:col-span-2">New task</h2>
      <GroupPicker
        groups={board.groups}
        value={groupId}
        onChange={(id) => {
          setGroupId(id);
          // Drop the old checklist's items, but keep any typed by hand.
          if (presetId) choosePreset("");
        }}
      />
      <label className="text-sm font-medium text-navy">
        Checklist
        <select
          value={presetId}
          onChange={(e) => choosePreset(e.target.value)}
          disabled={!presets.length}
          className={`${INPUT} disabled:bg-navy/5 disabled:text-navy/40`}
        >
          <option value="">{noChecklist}</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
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
      {repeats && !createNow ? (
        <p className="self-end text-sm text-navy/60">The first one is made on the next creation day.</p>
      ) : (
        <label className="text-sm font-medium text-navy">
          {repeats ? "Due date of the one made now" : "Due date"}
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required={repeats} className={INPUT} />
        </label>
      )}
      <div className="rounded-xl border border-navy/10 bg-navy/[0.02] p-4 sm:col-span-2">
        <label className="flex items-center gap-2 text-sm font-medium text-navy">
          <input type="checkbox" checked={repeats} onChange={(e) => setRepeats(e.target.checked)} className="h-4 w-4 accent-saffron" />
          Repeat this task
        </label>
        {repeats && (
          <div className="staff-appear mt-3 space-y-3">
            <ScheduleFields value={schedule} onChange={setSchedule} today={board.today} hasThisPeriod={createNow} />
            <label className="flex items-center gap-2 text-sm text-navy">
              <input type="checkbox" checked={createNow} onChange={(e) => setCreateNow(e.target.checked)} className="h-4 w-4 accent-saffron" />
              Also create one now
            </label>
          </div>
        )}
      </div>
      <div className="sm:col-span-2">
        <p className="mb-2 text-sm font-medium text-navy">
          Checklist items {presetId && <span className="font-normal text-navy/50">(change them for this task if needed)</span>}
        </p>
        <ItemsEditor items={items} onChange={setItems} people={board.people} canAssign={isSuper(board.me.role)} />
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
