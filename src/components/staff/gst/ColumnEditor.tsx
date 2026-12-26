import { FIELDS, requiredFields } from "@/lib/gst/fields";
import { columnLetter } from "@/lib/gst/table";
import type { ColumnMapping, FieldKey, FileKind } from "@/lib/gst/types";

interface Props {
  headers: string[];
  kind: FileKind;
  mapping: ColumnMapping;
  /** Required columns still not chosen, as labels. */
  missing: string[];
  onChange: (field: FieldKey, columns: number[]) => void;
}

/** Shows which column the tool took for each field, and lets the staff member correct it. */
export default function ColumnEditor({ headers, kind, mapping, missing, onChange }: Props) {
  const needed = new Set<FieldKey>(requiredFields(kind));
  const sorted = [...FIELDS].sort((a, b) => Number(needed.has(b.key)) - Number(needed.has(a.key)));
  const taxFields: FieldKey[] = ["igst", "cgst", "sgst"];
  const options = headers.map((h, i) => ({ i, text: `${columnLetter(i)}: ${h || "(no heading)"}` }));

  return (
    <div className="mt-4 divide-y divide-navy/10">
      {sorted.map((f) => {
        const isNeeded = needed.has(f.key) || (taxFields.includes(f.key) && missing.some((m) => /Tax amounts/.test(m)));
        const cols = mapping[f.key] ?? [];
        return (
          <div key={f.key} className="grid gap-2 py-3 md:grid-cols-[14rem_1fr]">
            <div>
              <p className="text-sm font-medium text-navy">
                {f.label}
                {isNeeded && <span className="ml-1 text-xs font-normal text-red-600">needed</span>}
              </p>
              <p className="text-xs text-navy/50">{f.help}</p>
            </div>
            <div className="flex min-w-0 flex-wrap items-start gap-2">
              {cols.map((c, idx) => (
                <span key={c} className="flex items-center gap-1 rounded-lg bg-mist px-3 py-1.5 text-sm text-navy">
                  {options[c]?.text ?? `Column ${columnLetter(c)}`}
                  <button
                    type="button"
                    aria-label={`Remove ${options[c]?.text}`}
                    className="ml-1 text-navy/50 hover:text-red-600"
                    onClick={() => onChange(f.key, cols.filter((_, j) => j !== idx))}
                  >
                    ×
                  </button>
                </span>
              ))}
              {(f.multi || cols.length === 0) && (
                <select
                  aria-label={`Add a column for ${f.label}`}
                  value=""
                  onChange={(e) => {
                    if (e.target.value === "") return;
                    onChange(f.key, [...cols, Number(e.target.value)].sort((a, b) => a - b));
                  }}
                  className="max-w-full rounded-lg border border-navy/20 px-3 py-1.5 text-sm text-navy"
                >
                  <option value="">{cols.length ? "+ add another column" : "— not in this file —"}</option>
                  {options
                    .filter((o) => !cols.includes(o.i))
                    .map((o) => (
                      <option key={o.i} value={o.i}>
                        {o.text}
                      </option>
                    ))}
                </select>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
