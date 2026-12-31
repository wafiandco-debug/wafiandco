"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import { MAX_DEPTH, groupChain, isWithin, type Board, type Group, type Person, type Preset, type Step } from "@/lib/tasks/rules";
import { call } from "./api";
import ItemsEditor, { NEW_STEP } from "./ItemsEditor";

type Lists = { groups: Group[]; presets: Preset[]; people: Person[] };
type Draft = { id?: string; groupId: string; name: string; items: Step[] };
type Naming = { mode: "add" | "rename"; groupId: string; name: string };

const LINK = "font-medium text-navy hover:text-saffron";
const QUIET_LINK = "font-medium text-navy/40 hover:text-red-600";

export default function ChecklistManager({ canEdit }: { canEdit: boolean }) {
  const [lists, setLists] = useState<Lists | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [topId, setTopId] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLists(await call<Board>("/api/staff/tasks"));
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function act(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      const next = await call<Omit<Lists, "people">>("/api/staff/checklists", "POST", body);
      setLists((prev) => ({ people: prev?.people ?? [], ...next }));
      setBusy(false);
      return true;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      return false;
    }
  }

  const tops = lists?.groups.filter((g) => !g.parentId) ?? [];
  const top = tops.find((g) => g.id === topId) ?? tops[0];

  const editor = draft && (
    <form
      className="my-2 rounded-xl border border-saffron/50 p-2 sm:p-4"
      onSubmit={async (e: FormEvent) => {
        e.preventDefault();
        const saved = { ...draft, items: draft.items.map((s) => s.label), checkers: draft.items.map((s) => s.checkerId) };
        if (await act({ action: "save-preset", ...saved })) setDraft(null);
      }}
    >
      <label className="block text-sm font-medium text-navy">
        Checklist name
        <input required autoFocus maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={INPUT} />
      </label>
      <p className="mb-2 mt-3 text-sm font-medium text-navy">Items</p>
      <ItemsEditor items={draft.items} onChange={(items) => setDraft({ ...draft, items })} people={lists?.people ?? []} canAssign={canEdit} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={BTN}>
          Save checklist
        </button>
        <button type="button" className={BTN_QUIET} onClick={() => setDraft(null)}>
          Cancel
        </button>
      </div>
    </form>
  );

  const namingForm = (placeholder: string) =>
    naming && (
      <form
        className="my-2 flex max-w-md gap-2"
        onSubmit={async (e: FormEvent) => {
          e.preventDefault();
          const ok = await act(
            naming.mode === "add"
              ? { action: "add-group", parentId: naming.groupId, name: naming.name }
              : { action: "rename-group", id: naming.groupId, name: naming.name }
          );
          if (ok) setNaming(null);
        }}
      >
        <input required autoFocus aria-label={placeholder} placeholder={placeholder} maxLength={60} value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} className={`${INPUT} !mt-0 min-w-0 flex-1 !py-2 text-sm`} />
        <button type="submit" disabled={busy} className={BTN_QUIET}>
          Save
        </button>
        <button type="button" aria-label="Cancel" className="px-1 text-lg text-navy/40" onClick={() => setNaming(null)}>
          ×
        </button>
      </form>
    );

  // One group with its checklists, then the groups inside it.
  function section(g: Group): ReactNode {
    if (!lists) return null;
    const children = lists.groups.filter((c) => c.parentId === g.id);
    const presets = lists.presets.filter((p) => p.groupId === g.id);
    const depth = groupChain(lists.groups, g.id).length;
    const count = lists.presets.filter((p) => isWithin(lists.groups, p.groupId, g.id)).length;
    return (
      <div key={g.id} className={depth > 1 ? "mt-4 border-l-2 border-navy/10 pl-2 sm:pl-5" : ""}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className={`min-w-0 break-words font-serif text-navy ${depth === 1 ? "text-xl" : "text-lg"}`}>
            {g.name} <span className="text-sm text-navy/40">({count})</span>
          </h2>
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <button type="button" className={LINK} onClick={() => setDraft({ groupId: g.id, name: "", items: [NEW_STEP] })}>
              + Checklist
            </button>
            {depth < MAX_DEPTH && (
              <button type="button" className={LINK} onClick={() => setNaming({ mode: "add", groupId: g.id, name: "" })}>
                + Sub-group
              </button>
            )}
            {canEdit && (
              <>
                <button type="button" className={LINK} onClick={() => setNaming({ mode: "rename", groupId: g.id, name: g.name })}>
                  Rename
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={QUIET_LINK}
                  onClick={() => confirm(`Delete "${g.name}", with its sub-groups and checklists? Existing tasks are kept.`) && act({ action: "delete-group", id: g.id })}
                >
                  Delete
                </button>
              </>
            )}
          </span>
        </div>
        {naming?.groupId === g.id && namingForm(naming.mode === "add" ? "New sub-group name" : "Group name")}
        {draft && !draft.id && draft.groupId === g.id && editor}
        {presets.length > 0 && (
          <ul className="mt-2 space-y-1">
            {presets.map((p) =>
              draft?.id === p.id ? (
                <li key={p.id} className="-mr-2 sm:mr-0">{editor}</li>
              ) : (
                <li key={p.id} className="rounded-lg bg-navy/5 px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" aria-expanded={open === p.id} className="min-w-0 break-words text-left text-sm text-navy" onClick={() => setOpen(open === p.id ? null : p.id)}>
                      <span aria-hidden="true" className="mr-2 text-navy/40">
                        {open === p.id ? "▾" : "▸"}
                      </span>
                      {p.name} <span className="text-navy/50">({p.items.length})</span>
                    </button>
                    {canEdit && (
                      <span className="flex shrink-0 gap-3 text-xs">
                        <button type="button" className={LINK} onClick={() =>
                            setDraft({ id: p.id, groupId: p.groupId, name: p.name, items: p.items.map((label, i) => ({ label, checkerId: p.checkers[i] ?? null })) })
                          }>
                          Edit
                        </button>
                        <button type="button" className={QUIET_LINK} disabled={busy} onClick={() => confirm(`Delete the checklist "${p.name}"?`) && act({ action: "delete-preset", id: p.id })}>
                          Delete
                        </button>
                      </span>
                    )}
                  </div>
                  {open === p.id && (
                    <ol className="mt-2 list-decimal space-y-1 pl-9 text-sm text-navy/70">
                      {p.items.map((item, i) => (
                        <li key={i}>
                          {item}
                          {p.checkers[i] && (
                            <span className="ml-2 inline-block rounded-full bg-saffron/15 px-2 text-xs text-navy">
                              {lists.people.find((x) => x.id === p.checkers[i])?.name ?? "a Manager"} only
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              )
            )}
          </ul>
        )}
        {children.map(section)}
      </div>
    );
  }

  return (
    <div>
      <Link href="/staff/tasks" className="text-sm font-medium text-navy/60 hover:text-saffron">
        ← All tasks
      </Link>
      <h1 className="mt-3 font-serif text-2xl text-navy">Checklists</h1>
      <p className="mt-1 text-sm text-navy/60">
        A new task copies the items, so changing a checklist here doesn&apos;t alter tasks already
        created.{!canEdit && " Only a Super Admin can edit or delete."}
      </p>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-red-600">{error}</p>}
      {!lists && !error && <p className="mt-4 text-sm text-navy/60">Loading…</p>}

      {lists && (
        <>
          <div className="mt-5 flex flex-wrap gap-2">
            {tops.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={top?.id === g.id}
                onClick={() => {
                  setTopId(g.id);
                  setDraft(null);
                  setNaming(null);
                }}
                className={`rounded-full border px-4 py-2 text-sm font-medium ${top?.id === g.id ? "border-navy bg-navy text-white" : "border-navy/15 bg-white text-navy"}`}
              >
                {g.name}
              </button>
            ))}
          </div>

          {top && <section className={`${CARD} mt-4 !p-4 sm:!p-6`}>{section(top)}</section>}

          <form
            className="mt-5 flex max-w-md gap-2"
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (await act({ action: "add-group", name: newGroup })) setNewGroup("");
            }}
          >
            <input required aria-label="New main group name" placeholder="New main group name" maxLength={60} value={newGroup} onChange={(e) => setNewGroup(e.target.value)} className={`${INPUT} !mt-0 min-w-0 flex-1 !py-2 text-sm`} />
            <button type="submit" disabled={busy} className={BTN_QUIET}>
              Add group
            </button>
          </form>
        </>
      )}
    </div>
  );
}
