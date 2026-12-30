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
  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-6 shrink-0 text-right text-xs text-navy/40">{i + 1}.</span>
          <input
            aria-label={`Checklist item ${i + 1}`}
            value={item}
            maxLength={200}
            onChange={(e) => set(i, e.target.value)}
            className={`${INPUT} !mt-0 min-w-0 flex-1 !py-2 text-sm`}
          />
          <button
            type="button"
            aria-label={`Remove item ${i + 1}`}
            onClick={() => onChange(items.filter((_, n) => n !== i))}
            className="shrink-0 rounded-full px-2 py-1 text-lg leading-none text-navy/40 hover:text-red-600"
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
