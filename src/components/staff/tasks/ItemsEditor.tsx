"use client";

import { BTN_QUIET, INPUT } from "@/components/staff/ui";
import { MAX_ITEMS, ROLE_LABELS, checkerLabel, isCheckerRole, type Person, type Step } from "@/lib/tasks/rules";

export const NEW_STEP: Step = { label: "", checker: null };

/**
 * Who ticks an item: a position first, then a name within it, or "Any". Only
 * Managers and Super Admins can be named.
 */
export function CheckerSelect({
  people,
  value,
  onChange,
  label,
  disabled,
}: {
  people: Person[];
  value: string | null;
  onChange: (checker: string | null) => void;
  label: string;
  disabled?: boolean;
}) {
  const position = !value ? "" : isCheckerRole(value) ? value : people.find((p) => p.id === value)?.role === "super_admin" ? "super_admin" : "manager";
  const look = `${INPUT} !mt-0 !w-auto min-w-0 !px-2 !py-1 text-xs ${value ? "!border-saffron/60 font-medium !text-navy" : ""}`;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-navy/60">
      {/* On a phone the label has its own line, so both boxes fit side by side. */}
      <span className="w-full shrink-0 sm:w-auto">Ticked by</span>
      {/* Choosing a position starts at "Any" in it. */}
      <select aria-label={label} value={position} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} className={`${look} shrink-0 ${position ? "max-sm:!w-28" : ""}`}>
        <option value="">Whoever has this task</option>
        <option value="manager">{ROLE_LABELS.manager}</option>
        <option value="super_admin">{ROLE_LABELS.super_admin}</option>
      </select>
      {position && (
        <select
          aria-label={`${label}: which ${ROLE_LABELS[position]}`}
          value={value!}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          // A name needs more room than "Any": on a narrow phone it takes the next line.
          className={`${look} staff-appear flex-1 sm:flex-none ${value === position ? "" : "max-sm:!min-w-[11rem]"}`}
        >
          <option value={position}>Any</option>
          {people
            // Everyone in the position now, plus whoever is already chosen.
            .filter((p) => (p.active && p.role === position) || p.id === value)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {!p.active ? " (deactivated)" : p.role !== position ? ` (no longer ${ROLE_LABELS[position]})` : ""}
              </option>
            ))}
        </select>
      )}
    </div>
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
        const fixed = !canAssign && Boolean(item.checker);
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
                <CheckerSelect people={people} value={item.checker} label={`Who ticks item ${i + 1}`} onChange={(checker) => set(i, { checker })} />
              ) : (
                item.checker && (
                  <p className="text-xs text-navy/60">Ticked by {checkerLabel(people, item.checker)}.</p>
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
