"use client";

import { BTN_QUIET, INPUT } from "@/components/staff/ui";
import { MAX_ITEMS } from "@/lib/tasks/rules";

// An editable list of checklist lines, used for presets and for new tasks.
export default function ItemsEditor({
  items,
  onChange,
}: {
  items: string[];
  onChange: (items: string[]) => void;
}) {
  const set = (i: number, value: string) => onChange(items.map((x, n) => (n === i ? value : x)));
  const move = (i: number, by: number) => {
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const arrow = "px-1 text-xs leading-none text-navy/40 hover:text-saffron disabled:invisible";
  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-1 sm:gap-2">
          <span className="hidden w-6 shrink-0 text-right text-xs text-navy/40 sm:block">{i + 1}.</span>
          {/* Wraps long items, so they can be read in full on a phone. */}
          <textarea
            aria-label={`Checklist item ${i + 1}`}
            value={item}
            maxLength={200}
            rows={2}
            onChange={(e) => set(i, e.target.value.replace(/[\r\n]+/g, " "))}
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            className={`${INPUT} field-sizing-content !mt-0 min-w-0 flex-1 resize-none !px-2 !py-2 text-sm sm:!px-4`}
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
            className="shrink-0 rounded-full px-1 py-1 text-lg leading-none text-navy/40 hover:text-red-600"
          >
            ×
          </button>
        </div>
      ))}
      {items.length < MAX_ITEMS && (
        <button type="button" className={BTN_QUIET} onClick={() => onChange([...items, ""])}>
          + Add item
        </button>
      )}
    </div>
  );
}
