"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import type { Board, Group, Preset } from "@/lib/tasks/rules";
import { call } from "./api";
import ItemsEditor from "./ItemsEditor";

type Draft = { id?: string; groupId: string; name: string; items: string[] };

export default function ChecklistManager() {
  const [lists, setLists] = useState<{ groups: Group[]; presets: Preset[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [newGroup, setNewGroup] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);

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
      setLists(await call("/api/staff/checklists", "POST", body));
      setBusy(false);
      return true;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      return false;
    }
  }

  const editor = draft && (
    <form
      className="mt-3 rounded-xl border border-saffron/50 p-4"
      onSubmit={async (e: FormEvent) => {
        e.preventDefault();
        if (await act({ action: "save-preset", ...draft })) setDraft(null);
      }}
    >
      <label className="block text-sm font-medium text-navy">
        Checklist name
        <input required autoFocus maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={INPUT} />
      </label>
      <p className="mb-2 mt-3 text-sm font-medium text-navy">Items</p>
      <ItemsEditor items={draft.items} onChange={(items) => setDraft({ ...draft, items })} />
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

  return (
    <div>
      <Link href="/staff/tasks" className="text-sm font-medium text-navy/60 hover:text-saffron">
        ← All tasks
      </Link>
      <h1 className="mt-3 font-serif text-2xl text-navy">Checklists</h1>
      <p className="mt-1 text-sm text-navy/60">
        Ready-made checklists, arranged by group. A new task copies the items, so changing a
        checklist here doesn&apos;t alter tasks already created.
      </p>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-red-600">{error}</p>}
      {!lists && !error && <p className="mt-4 text-sm text-navy/60">Loading…</p>}

      {lists && (
        <>
          <form
            className="mt-5 flex max-w-md gap-2"
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (await act({ action: "add-group", name: newGroup })) setNewGroup("");
            }}
          >
            <input required aria-label="New group name" placeholder="New group name" maxLength={60} value={newGroup} onChange={(e) => setNewGroup(e.target.value)} className={`${INPUT} !mt-0 min-w-0 flex-1 !py-2 text-sm`} />
            <button type="submit" disabled={busy} className={BTN_QUIET}>
              Add group
            </button>
          </form>

          <div className="mt-5 grid items-start gap-5 md:grid-cols-2">
            {lists.groups.map((g) => (
              <section key={g.id} className={`${CARD} min-w-0`}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="min-w-0 break-words font-serif text-lg text-navy">{g.name}</h2>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => confirm(`Delete the group "${g.name}" and its checklists? Existing tasks are kept.`) && act({ action: "delete-group", id: g.id })}
                    className="shrink-0 text-xs font-medium text-navy/40 hover:text-red-600"
                  >
                    Delete group
                  </button>
                </div>
                <ul className="mt-3 space-y-2">
                  {lists.presets
                    .filter((p) => p.groupId === g.id)
                    .map((p) =>
                      draft?.id === p.id ? (
                        <li key={p.id}>{editor}</li>
                      ) : (
                        <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg bg-navy/5 px-3 py-2">
                          <span className="min-w-0 break-words text-sm text-navy">
                            {p.name} <span className="text-navy/50">({p.items.length})</span>
                          </span>
                          <span className="flex shrink-0 gap-3 text-xs font-medium">
                            <button type="button" className="text-navy hover:text-saffron" onClick={() => setDraft({ ...p, items: [...p.items] })}>
                              Edit
                            </button>
                            <button type="button" className="text-navy/40 hover:text-red-600" disabled={busy} onClick={() => confirm(`Delete the checklist "${p.name}"?`) && act({ action: "delete-preset", id: p.id })}>
                              Delete
                            </button>
                          </span>
                        </li>
                      )
                    )}
                </ul>
                {draft && !draft.id && draft.groupId === g.id ? (
                  editor
                ) : (
                  <button type="button" className={`${BTN_QUIET} mt-3`} onClick={() => setDraft({ groupId: g.id, name: "", items: [""] })}>
                    + New checklist
                  </button>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
