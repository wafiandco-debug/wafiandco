"use client";

import { useEffect, useRef, useState } from "react";
import { DSC_COLUMNS, filterChoices, type DscColumn, type DscRecord, type DscSort } from "@/lib/dsc/rules";

// A column's heading button: how to sort by it, and which of its values to show.
// Under the heading on a computer, and a sheet at the bottom on a phone.
export default function ColumnMenu({
  column,
  records,
  sort,
  onSort,
  ticked,
  onTick,
  alignRight,
}: {
  column: DscColumn;
  records: DscRecord[];
  sort: DscSort;
  onSort: (next: DscSort) => void;
  ticked: string[];
  onTick: (values: string[]) => void;
  alignRight?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const { label, asc, desc } = DSC_COLUMNS[column];
  const sorted = sort.column === column;

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const choices = open ? filterChoices(records, column) : [];
  const term = find.trim().toLowerCase();
  const listed = choices.filter((c) => c.value.toLowerCase().includes(term));

  return (
    <div ref={box} className="relative inline-block normal-case tracking-normal">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Sort and filter by ${label}${ticked.length ? ", filtered" : ""}`}
        onClick={() => {
          setOpen((v) => !v);
          setFind("");
        }}
        className={`flex items-center gap-1 whitespace-nowrap text-left font-semibold hover:text-saffron ${sorted || ticked.length ? "text-navy" : ""}`}
      >
        <span className="lg:text-xs lg:uppercase lg:tracking-wide">{label}</span>
        {sorted && <span aria-hidden="true">{sort.dir === "asc" ? "↑" : "↓"}</span>}
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className={`h-3 w-3 shrink-0 ${ticked.length ? "fill-saffron stroke-saffron" : "fill-none stroke-current opacity-60"}`}
        >
          <path d="M1 2h10L7.200 6.500V10L4.800 9V6.500z" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`${label}: sort and filter`}
          className={`staff-appear fixed inset-x-3 bottom-3 z-40 rounded-xl border border-navy/15 bg-white p-3 text-sm font-normal text-navy shadow-xl lg:absolute lg:inset-x-auto lg:bottom-auto lg:top-full lg:mt-2 lg:w-64 ${
            alignRight ? "lg:right-0" : "lg:left-0"
          }`}
        >
          <p className="mb-2 text-xs font-medium text-navy/50 lg:hidden">{label}</p>
          <div className="grid gap-1">
            {(["asc", "desc"] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                aria-pressed={sorted && sort.dir === dir}
                onClick={() => {
                  onSort({ column, dir });
                  setOpen(false);
                }}
                className={`rounded-lg px-3 py-1.5 text-left ${sorted && sort.dir === dir ? "bg-navy text-white" : "hover:bg-navy/5"}`}
              >
                {dir === "asc" ? "↑ " : "↓ "}
                {dir === "asc" ? asc : desc}
              </button>
            ))}
          </div>
          <div className="mt-2 border-t border-navy/10 pt-2">
            <p className="text-xs text-navy/50">Show only</p>
            {choices.length > 8 && (
              <input
                type="search"
                aria-label={`Find in ${label}`}
                placeholder="Search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                className="mt-1 w-full rounded-lg border border-navy/20 px-3 py-1.5 outline-none focus:border-saffron"
              />
            )}
            <ul className="mt-1 max-h-48 overflow-y-auto">
              {listed.map((c) => (
                <li key={c.value}>
                  <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-navy/5">
                    <input
                      type="checkbox"
                      checked={ticked.includes(c.value)}
                      onChange={(e) => onTick(e.target.checked ? [...ticked, c.value] : ticked.filter((v) => v !== c.value))}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-saffron"
                    />
                    <span className="min-w-0 flex-1 break-words">{c.value}</span>
                    <span className="text-xs text-navy/40">{c.count}</span>
                  </label>
                </li>
              ))}
              {!listed.length && <li className="px-1 py-1 text-navy/50">Nothing found</li>}
            </ul>
          </div>
          <div className="mt-2 flex justify-between border-t border-navy/10 pt-2">
            <button type="button" className="font-medium text-navy/60 hover:text-saffron disabled:opacity-40" disabled={!ticked.length} onClick={() => onTick([])}>
              Clear
            </button>
            <button type="button" className="font-semibold hover:text-saffron" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
