import type { IssueGroup, Severity } from "@/lib/gst/types";

export const SEVERITY_STYLE: Record<Severity, { label: string; chip: string; ring: string }> = {
  must: { label: "Must fix", chip: "bg-red-100 text-red-700", ring: "border-red-200" },
  review: { label: "Review", chip: "bg-amber-100 text-amber-800", ring: "border-amber-200" },
  info: { label: "Information", chip: "bg-sky-100 text-sky-800", ring: "border-sky-200" },
};

/** The problems found in a file, each opening to show the rows and what to do. */
export default function IssueList({ issues }: { issues: IssueGroup[] }) {
  return (
    <div className="mt-5 space-y-3">
      {issues.map((g) => (
        <details key={g.code} className={`rounded-xl border ${SEVERITY_STYLE[g.severity].ring} p-4`}>
          <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm font-medium text-navy">
            <span className={`rounded-full px-2.5 py-0.5 text-xs ${SEVERITY_STYLE[g.severity].chip}`}>
              {SEVERITY_STYLE[g.severity].label}
            </span>
            {g.title}
            <span className="text-navy/50">({g.rows.length})</span>
          </summary>
          <p className="mt-3 text-sm text-navy/80">{g.explain}</p>
          <p className="mt-1 text-sm text-navy/80">
            <strong>What to do:</strong> {g.action}
          </p>
          <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto text-sm text-navy/80">
            {g.rows.slice(0, 100).map((r, i) => (
              <li key={i}>
                Row {r.row}
                {r.detail ? <span className="text-navy/60"> — {r.detail}</span> : null}
              </li>
            ))}
            {g.rows.length > 100 && <li className="text-navy/50">…and {g.rows.length - 100} more</li>}
          </ul>
        </details>
      ))}
    </div>
  );
}
