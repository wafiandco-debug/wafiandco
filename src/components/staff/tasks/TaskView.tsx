"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BTN, BTN_QUIET, CARD, INPUT } from "@/components/staff/ui";
import {
  ROLE_LABELS,
  canManage,
  checkerLabel,
  describeSchedule,
  formatDate,
  formatDateTime,
  groupPath,
  isSuper,
  type Group,
  type Me,
  type Person,
  type TaskDetail,
} from "@/lib/tasks/rules";
import Avatar from "@/components/staff/Avatar";
import { celebrate } from "@/components/staff/celebrate";
import WellDone from "@/components/staff/home/WellDone";
import { markSeen } from "@/components/staff/notifications/seen";
import { call } from "./api";
import GroupPicker from "./GroupPicker";
import { CheckerSelect } from "./ItemsEditor";
import ClientPicker, { type ClientChoice } from "./ClientPicker";

type Data = { me: Me; task: TaskDetail; people: Person[]; groups: Group[] };

export default function TaskView({ id }: { id: string }) {
  const router = useRouter();
  const url = `/api/staff/tasks/${id}`;
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toId, setToId] = useState("");
  const [note, setNote] = useState("");
  const [future, setFuture] = useState(false);
  const [newItem, setNewItem] = useState("");
  const [editing, setEditing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await call<Data>(url));
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }, [url]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function act(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await call<Data | { transferred: true }>(url, "PATCH", body);
      if ("transferred" in next) router.push("/staff/tasks");
      else {
        // A task that comes to you by your own action shouldn't pop up as news.
        const to = next.task.assigneeId;
        if (to === next.me.id) markSeen(next.me.id, next.task.id);
        if (body.action !== "transfer" && data && to !== data.task.assigneeId) {
          setNotice(`Passed to ${next.people.find((p) => p.id === to)?.name ?? "someone else"}.`);
        }
        setData(next);
        if (body.action === "complete" && next.task.status === "completed") celebrate();
      }
      setBusy(false);
      return true;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      // Someone else may have changed the task; show how it stands now.
      call<Data>(url).then(setData, () => undefined);
      return false;
    }
  }

  async function remove() {
    if (!confirm("Delete this task and its history? This can't be undone. A repeating schedule will still continue unless you stop it first.")) return;
    setBusy(true);
    try {
      await call(url, "DELETE");
      router.push("/staff/tasks");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const back = (
    <Link href="/staff/tasks" className="text-sm font-medium text-navy/60 hover:text-saffron">
      ← All tasks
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

  const { me, task, people, groups } = data;
  const manager = canManage(me.role);
  const open = task.status === "open";
  const left = task.total - task.done;
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name;
  const holder = nameOf(task.assigneeId) ?? "Unassigned";
  // False for someone who prepared it while it is with another person.
  const holding = manager || task.assigneeId === me.id;
  const preparer = task.workerId !== task.assigneeId ? nameOf(task.workerId) : undefined;
  const nextStep = task.items.find((i) => !i.done);
  const group = groupPath(groups, task.groupId);

  return (
    <div>
      {back}
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words font-serif text-2xl text-navy">{task.title}</h1>
          <p className="mt-1 break-words text-sm text-navy/60">
            {manager && task.clientCode ? (
              <Link href={`/staff/clients/view?code=${encodeURIComponent(task.clientCode)}`} className="font-medium underline underline-offset-2 hover:text-saffron">
                {task.clientName}
              </Link>
            ) : (
              task.clientName
            )}
            {[group, task.presetName && `Checklist: ${task.presetName}`].filter(Boolean).map((x) => ` · ${x}`)}
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${open ? "bg-navy/5 text-navy" : "bg-emerald-100 text-emerald-700"}`}>
          {open ? "Open" : "Completed"}
        </span>
      </div>

      <dl className={`${CARD} mt-5 grid grid-cols-2 gap-4 !p-4 text-sm sm:grid-cols-4`}>
        {[
          [
            "With",
            [preparer ? `${holder} (prepared by ${preparer})` : holder, task.waitingFor && `waiting for any ${ROLE_LABELS[task.waitingFor]}`].filter(Boolean).join(", "),
          ],
          ["Due", formatDate(task.dueDate)],
          ["Created by", task.createdBy],
          task.completedAt
            ? ["Completed", `${task.completedBy}, ${formatDateTime(task.completedAt)}`]
            : ["Repeats", task.repeating && task.schedule ? describeSchedule(task.schedule) : "No"],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-navy/50">{k}</dt>
            <dd className="flex items-center gap-2 break-words text-navy">
              {k === "With" && task.assigneeId && <Avatar id={task.assigneeId} name={holder} className="h-7 w-7 text-[10px]" />}
              <span className="min-w-0">{v}</span>
            </dd>
          </div>
        ))}
        {task.notes && (
          <div className="col-span-2 sm:col-span-4">
            <dt className="text-navy/50">Notes</dt>
            <dd className="whitespace-pre-wrap break-words text-navy">{task.notes}</dd>
          </div>
        )}
      </dl>

      {error && <p role="alert" className="mt-4 text-sm font-medium text-red-600">{error}</p>}
      {notice && <p role="status" className="staff-appear mt-4 text-sm font-medium text-emerald-700">{notice}</p>}
      {manager && !open && <WellDone taskId={task.id} />}
      {task.waitingClient && (
        <div className="staff-appear mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-navy">
          <span className="min-w-0 break-words">
            <span className="font-medium">Waiting for the client</span> since {formatDate(task.waitingClient.since)}: {task.waitingClient.note}
          </span>
          {holding && (
            <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => act({ action: "client-received" })}>
              Received from client
            </button>
          )}
        </div>
      )}
      {open && !holding && (
        <p className="mt-4 rounded-xl border border-saffron/40 bg-saffron/10 px-4 py-3 text-sm text-navy">
          This is with {holder} now{nextStep ? `, for "${nextStep.label}"` : ""}. You can still take back your own tick.
        </p>
      )}
      {open && holding && !manager && task.waitingFor && (
        <p className="mt-4 rounded-xl border border-saffron/40 bg-saffron/10 px-4 py-3 text-sm text-navy">
          Waiting for any {ROLE_LABELS[task.waitingFor]} to tick &quot;{nextStep?.label}&quot;. You can still take back your own tick.
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className={`${CARD} min-w-0 lg:col-span-2`}>
          <h2 className="font-serif text-lg text-navy">
            Checklist {task.total > 0 && <span className="text-sm text-navy/50">({task.done} of {task.total} done)</span>}
          </h2>
          {task.total === 0 && <p className="mt-2 text-sm text-navy/60">This task has no checklist.</p>}
          {task.total > 0 && (
            <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-navy/10">
              <div
                className={`staff-progress h-full rounded-full transition-[width] duration-500 ${task.done === task.total ? "bg-emerald-600" : "bg-gradient-brand"}`}
                style={{ width: `${(task.done / task.total) * 100}%` }}
              />
            </div>
          )}
          {isSuper(me.role) && open && task.total > 0 && (
            <div className="mt-3">
              <button type="button" aria-pressed={assigning} className={`${BTN_QUIET} mr-2`} onClick={() => setAssigning((v) => !v)}>
                {assigning ? "Done choosing" : "Choose who ticks each item"}
              </button>
              {assigning && task.repeating && <span className="ml-2 text-xs text-navy/50">Future repeats use your choice too.</span>}
            </div>
          )}
          <ul className="mt-3 space-y-1">
            {task.items.map((item) => (
              <li key={item.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                <label className={`flex items-start gap-3 rounded-lg px-2 py-2 ${item.locked || !open ? "" : "cursor-pointer hover:bg-navy/5"}`}>
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={busy || !open || item.locked !== null}
                    onChange={(e) => act({ action: "tick", itemId: item.id, done: e.target.checked })}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600"
                  />
                  <span className="min-w-0">
                    <span className={`block break-words text-sm ${item.done ? "text-navy/50 line-through" : "text-navy"}`}>{item.label}</span>
                    {item.done && item.doneAt && (
                      <span className="block text-xs text-navy/40">
                        {item.doneBy}, {formatDateTime(item.doneAt)}
                      </span>
                    )}
                    {item.checker && !item.done && (
                      <span className="mt-0.5 inline-block rounded-full bg-saffron/15 px-2 py-0.5 text-xs text-navy">
                        {item.checker === me.id || item.checker === me.role ? "For you to tick" : `Ticked by ${checkerLabel(people, item.checker)}`}
                      </span>
                    )}
                    {/* "With someone else" is said once, above the list. */}
                    {open && item.locked && !item.checker && !item.locked.startsWith("With ") && (
                      <span className="block text-xs text-navy/50">{item.locked}</span>
                    )}
                  </span>
                </label>
                {assigning && open && (
                  <div className="pb-2 pl-2 sm:pl-10">
                    <CheckerSelect people={people} value={item.checker} disabled={busy} label={`Who ticks ${item.label}`} onChange={(checker) => act({ action: "set-checker", itemId: item.id, checker })} />
                  </div>
                )}
                </div>
                {manager && open && (!item.checker || isSuper(me.role)) && (
                  <button
                    type="button"
                    aria-label={`Remove ${item.label}`}
                    disabled={busy}
                    onClick={() => confirm(`Remove "${item.label}" from this task?`) && act({ action: "remove-item", itemId: item.id })}
                    className="shrink-0 px-2 py-1.5 text-lg leading-none text-navy/30 hover:text-red-600"
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
          {manager && open && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                if (newItem.trim() && (await act({ action: "add-item", label: newItem }))) setNewItem("");
              }}
            >
              <input aria-label="New checklist item" placeholder="Add an item" maxLength={200} value={newItem} onChange={(e) => setNewItem(e.target.value)} className={`${INPUT} !mt-0 min-w-0 flex-1 !py-2 text-sm`} />
              <button type="submit" disabled={busy} className={BTN_QUIET}>
                Add
              </button>
            </form>
          )}
          {open && (holding || task.undo) && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-navy/10 pt-4">
              {holding && (
                <button type="button" disabled={busy || left > 0} onClick={() => act({ action: "complete" })} className={BTN}>
                  Mark as completed
                </button>
              )}
              {task.undo && (
                <button type="button" disabled={busy} title={task.undo.label} onClick={() => act({ action: "tick", itemId: task.undo!.itemId, done: false })} className={BTN_QUIET}>
                  ↶ Undo last tick
                </button>
              )}
              {holding && left > 0 && <span className="text-sm text-navy/60">Tick the remaining {left} to complete.</span>}
            </div>
          )}
          {!open && manager && (
            <div className="mt-5 border-t border-navy/10 pt-4">
              <button type="button" disabled={busy} onClick={() => act({ action: "reopen" })} className={BTN_QUIET}>
                Reopen task
              </button>
            </div>
          )}
        </section>

        <div className="min-w-0 space-y-6">
          {open && holding && !task.waitingClient && (
            <form
              className={CARD}
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                if (pending.trim() && (await act({ action: "wait-client", note: pending }))) setPending("");
              }}
            >
              <h2 className="font-serif text-lg text-navy">Waiting for the client?</h2>
              <input
                aria-label="What is pending from the client"
                placeholder="What is pending, e.g. bank statements"
                maxLength={200}
                value={pending}
                onChange={(e) => setPending(e.target.value)}
                className={`${INPUT} text-sm`}
              />
              <button type="submit" disabled={busy || !pending.trim()} className={`${BTN_QUIET} mt-3`}>
                Mark as waiting
              </button>
            </form>
          )}
          {open && holding && (
            <form
              className={CARD}
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                if (await act({ action: "transfer", toId, note, future })) {
                  setToId("");
                  setNote("");
                  setFuture(false);
                }
              }}
            >
              <h2 className="font-serif text-lg text-navy">Transfer</h2>
              <label className="mt-3 block text-sm font-medium text-navy">
                To
                <select required value={toId} onChange={(e) => setToId(e.target.value)} className={INPUT}>
                  <option value="">Choose a person</option>
                  {people
                    .filter((p) => p.active && p.id !== task.assigneeId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="mt-3 block text-sm font-medium text-navy">
                Note (optional)
                <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={INPUT} />
              </label>
              {manager && task.repeating && (
                <label className="mt-3 flex items-center gap-2 text-sm text-navy">
                  <input type="checkbox" checked={future} onChange={(e) => setFuture(e.target.checked)} className="h-4 w-4 accent-saffron" />
                  Also give future repeats to them
                </label>
              )}
              <button type="submit" disabled={busy} className={`${BTN_QUIET} mt-4`}>
                Transfer task
              </button>
              {!manager && <p className="mt-2 text-xs text-navy/50">Once transferred, it leaves your list.</p>}
            </form>
          )}

          {manager && (
            <div className={`${CARD} flex flex-wrap gap-2`}>
              {open && (
                <button type="button" className={BTN_QUIET} onClick={() => setEditing((v) => !v)}>
                  {editing ? "Close editing" : "Edit details"}
                </button>
              )}
              {task.repeating && (
                <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => confirm("Stop repeating this task? Tasks already made stay.") && act({ action: "stop-repeat" })}>
                  Stop repeating
                </button>
              )}
              {isSuper(me.role) && (
                <button type="button" disabled={busy} onClick={remove} className={`${BTN_QUIET} !text-red-600`}>
                  Delete task
                </button>
              )}
              {!open && !task.repeating && !isSuper(me.role) && <p className="text-sm text-navy/60">Reopen the task to edit it.</p>}
            </div>
          )}
        </div>
      </div>

      {editing && open && (
        <EditForm
          task={task}
          groups={groups}
          busy={busy}
          onSave={async (values) => {
            if (await act({ action: "edit", ...values })) setEditing(false);
          }}
        />
      )}

      <section className={`${CARD} mt-6`}>
        <h2 className="font-serif text-lg text-navy">History</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {[...task.history].reverse().map((h) => (
            <li key={h.id} className="break-words text-navy/70">
              <span className="text-navy/40">{formatDateTime(h.at)}</span> · <span className="font-medium text-navy">{h.who}</span> {h.kind}
              {h.detail && `: ${h.detail}`}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function EditForm({
  task,
  groups,
  busy,
  onSave,
}: {
  task: TaskDetail;
  groups: Group[];
  busy: boolean;
  onSave: (values: Record<string, string | null>) => void;
}) {
  const [values, setValues] = useState({
    title: task.title,
    groupId: task.groupId ?? "",
    dueDate: task.dueDate ?? "",
    notes: task.notes,
  });
  const [client, setClient] = useState<ClientChoice>({ code: task.clientCode, name: task.clientName });
  const bind = (key: keyof typeof values) => ({
    value: values[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
    className: INPUT,
  });
  return (
    <form
      className={`${CARD} mt-6 grid gap-4 sm:grid-cols-2`}
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...values, clientCode: client.code, clientName: client.name });
      }}
    >
      <h2 className="font-serif text-lg text-navy sm:col-span-2">Edit details</h2>
      <label className="text-sm font-medium text-navy">
        Task title
        <input required maxLength={200} {...bind("title")} />
      </label>
      <ClientPicker value={client} onChange={setClient} keep={task.clientName} />
      <GroupPicker groups={groups} value={values.groupId} onChange={(groupId) => setValues((v) => ({ ...v, groupId }))} />
      <label className="text-sm font-medium text-navy">
        Due date
        <input type="date" {...bind("dueDate")} />
      </label>
      <label className="text-sm font-medium text-navy sm:col-span-2">
        Notes
        <textarea rows={3} maxLength={2000} {...bind("notes")} />
      </label>
      <div className="sm:col-span-2">
        <button type="submit" disabled={busy} className={BTN}>
          Save changes
        </button>
        {task.repeat && <p className="mt-2 text-xs text-navy/50">Changes apply to this task only, not to later repeats.</p>}
      </div>
    </form>
  );
}
