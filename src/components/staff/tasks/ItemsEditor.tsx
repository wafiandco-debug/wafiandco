"use client";

import { BTN_QUIET, INPUT } from "@/components/staff/ui";
import { MAX_ITEMS, canManage, type Person, type Step } from "@/lib/tasks/rules";

export const NEW_STEP: Step = { label: "", checkerId: null };

/** The select of who may tick an item. Only Managers and Super Admins can be named. */
export function CheckerSelect({
  people,
  value,
  onChange,
  label,
  disabled,
}: {
  people: Person[];
  value: string | null;
  onChange: (id: string | null) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-navy/60">
      <span className="shrink-0">Ticked by</span>
      <select
        aria-label={label}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
        className={`${INPUT} !mt-0 !w-full !max-w-64 min-w-0 !px-2 !py-1 text-xs ${value ? "!border-saffron/60 font-medium !text-navy" : ""}`}
      >
        <option value="">Whoever has it</option>
        {people
          // A deactivated name stays listed where already chosen, so it can be seen and changed.
          .filter((p) => (p.active && canManage(p.role)) || p.id === value)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.active ? "" : " (deactivated)"}
            </option>
          ))}
      </select>
    </label>
  );
}

// An editable list of checklist lines, used for presets and for new tasks.
// Only a Super Admin chooses who ticks each line; others see the choice and
// can't change or remove a line that has one.
export default function ItemsEditor({
  items,
  onChange,
  people,
  canAssign,
}: {
  items: Step[];
  onChange: (items: Step[]) => void;
  people: Person[];
  canAssign: boolean;
}) {
  const set = (i: number, patch: Partial<Step>) => onChange(items.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const move = (i: number, by: number) => {
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const arrow = "px-1 text-xs leading-none text-navy/40 hover:text-saffron disabled:invisible";
  return (
    <div className="space-y-3">
      {items.map((item, i) => {
        const fixed = !canAssign && Boolean(item.checkerId);
        return (
          <div key={i} className="space-y-1">
            <div className="flex items-center gap-1 sm:gap-2">
              <span className="hidden w-6 shrink-0 text-right text-xs text-navy/40 sm:block">{i + 1}.</span>
              {/* Wraps long items, so they can be read in full on a phone. */}
              <textarea
                aria-label={`Checklist item ${i + 1}`}
                value={item.label}
                readOnly={fixed}
                maxLength={200}
                rows={2}
                onChange={(e) => set(i, { label: e.target.value.replace(/[\r\n]+/g, " ") })}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                className={`${INPUT} field-sizing-content !mt-0 min-w-0 flex-1 resize-none !px-2 !py-2 text-sm sm:!px-4 ${fixed ? "!bg-navy/5" : ""}`}
              />
              <span className="flex shrink-0 flex-col gap-1">
                <button type="button" aria-label={`Move item ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)} className={arrow}>
                  ▲
                </button>
                <button type="button" aria-label={`Move item ${i + 1} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)} className={arrow}>
                  ▼
                </button>
              </span>
              <button
                type="button"
                aria-label={`Remove item ${i + 1}`}
                onClick={() => onChange(items.filter((_, n) => n !== i))}
                className={`shrink-0 rounded-full px-1 py-1 text-lg leading-none text-navy/40 hover:text-red-600 ${fixed ? "invisible" : ""}`}
              >
                ×
              </button>
            </div>
            <div className="sm:pl-8">
              {canAssign ? (
                <CheckerSelect people={people} value={item.checkerId} label={`Who ticks item ${i + 1}`} onChange={(checkerId) => set(i, { checkerId })} />
              ) : (
                item.checkerId && (
                  <p className="text-xs text-navy/60">Only {people.find((p) => p.id === item.checkerId)?.name ?? "a Manager"} can tick this.</p>
                )
              )}
            </div>
          </div>
        );
      })}
      {items.length < MAX_ITEMS && (
        <button type="button" className={BTN_QUIET} onClick={() => onChange([...items, NEW_STEP])}>
          + Add item
        </button>
      )}
    </div>
  );
}
