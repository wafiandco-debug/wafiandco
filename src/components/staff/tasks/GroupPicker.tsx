"use client";

import { INPUT } from "@/components/staff/ui";
import { groupChain, type Group } from "@/lib/tasks/rules";

// Group and sub-group as separate drop-downs. A third one appears where a
// sub-group is split further, such as ROC, Filings, Company. The value is the
// deepest one chosen, or "" for none.
export default function GroupPicker({
  groups,
  value,
  onChange,
  filter = false,
}: {
  groups: Group[];
  value: string;
  onChange: (id: string) => void;
  /** Compact, unlabelled drop-downs for filtering a list. */
  filter?: boolean;
}) {
  const [top, sub, further] = groupChain(groups, value);
  const under = (parent: Group | undefined) => (parent ? groups.filter((g) => g.parentId === parent.id) : []);

  const levels = [
    {
      label: "Group",
      options: groups.filter((g) => g.parentId === null),
      selected: top,
      back: "",
      blank: filter ? "All groups" : "No group",
    },
    {
      label: "Sub-group",
      options: under(top),
      selected: sub,
      back: top?.id ?? "",
      blank: !top ? "Choose a group first" : !under(top).length ? "No sub-groups" : filter ? "All sub-groups" : "Choose a sub-group",
    },
  ];
  if (under(sub).length) {
    levels.push({
      label: `${sub.name} for`,
      options: under(sub),
      selected: further,
      back: sub.id,
      blank: filter ? "All" : "Choose one",
    });
  }

  return (
    <>
      {levels.map((level) => {
        // A filter bar only shows the drop-downs that offer a choice.
        if (filter && level.label !== "Group" && !level.options.length) return null;
        const select = (
          <select
            aria-label={filter ? `Filter by ${level.label.toLowerCase()}` : undefined}
            value={level.selected?.id ?? ""}
            disabled={!level.options.length}
            // Choosing the blank entry goes back to the level above.
            onChange={(e) => onChange(e.target.value || level.back)}
            className={filter ? `${INPUT} staff-appear !mt-0 !w-full !py-2 text-sm sm:!w-44` : `${INPUT} disabled:bg-navy/5 disabled:text-navy/40`}
          >
            <option value="">{level.blank}</option>
            {level.options.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        );
        return filter ? (
          <span key={level.label} className="contents">
            {select}
          </span>
        ) : (
          <label key={level.label} className="staff-appear text-sm font-medium text-navy">
            {level.label}
            {select}
          </label>
        );
      })}
    </>
  );
}
