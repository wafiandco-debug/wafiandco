import { formatIsoDate } from "@/lib/gst/dates";
import { formatRupees } from "@/lib/gst/numbers";
import type { Doc, Pair } from "@/lib/gst/reconcile";

// Figures and short lists shared by the reconciliation tools.

export const money = (paise: number) => formatRupees(paise);
export const signed = (paise: number) => (paise > 0 ? "+" : "") + money(paise);

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-navy/10 p-4">
      <dt className="text-xs font-medium uppercase tracking-wide text-navy/60">{label}</dt>
      <dd className="mt-1 font-serif text-xl tabular-nums text-navy">{value}</dd>
      {sub && <p className="mt-0.5 text-xs text-navy/50">{sub}</p>}
    </div>
  );
}

export function DocRows({ docs, limit = 100 }: { docs: Doc[]; limit?: number }) {
  const sorted = [...docs].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
          <tr>
            <th className="py-1 pr-3">Date</th>
            <th className="py-1 pr-3">GSTIN</th>
            <th className="py-1 pr-3">Invoice no.</th>
            <th className="py-1 pr-3 text-right">Taxable</th>
            <th className="py-1 text-right">Tax</th>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((d) => (
            <tr key={d.id} className="border-t border-navy/5">
              <td className="py-1.5 pr-3">{d.date ? formatIsoDate(d.date) : "–"}</td>
              <td className="py-1.5 pr-3 font-mono text-xs">{d.gstin}</td>
              <td className="py-1.5 pr-3 font-mono">{d.invoiceNo}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{money(d.taxable)}</td>
              <td className="py-1.5 text-right tabular-nums">{money(d.tax)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {docs.length > limit && <p className="mt-2 text-xs text-navy/50">Showing the first {limit} of {docs.length}. The Excel report has all of them.</p>}
    </div>
  );
}

export function PairRows({ pairs, limit = 100 }: { pairs: Pair[]; limit?: number }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-navy/50">
          <tr>
            <th className="py-1 pr-3">GSTIN</th>
            <th className="py-1 pr-3">Invoice no.</th>
            <th className="py-1 pr-3 text-right">Taxable difference</th>
            <th className="py-1 text-right">Tax difference</th>
          </tr>
        </thead>
        <tbody>
          {pairs.slice(0, limit).map((p) => (
            <tr key={p.id} className="border-t border-navy/5">
              <td className="py-1.5 pr-3 font-mono text-xs">{p.a.gstin}</td>
              <td className="py-1.5 pr-3 font-mono">{p.a.invoiceNo}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{signed(p.taxableDiff)}</td>
              <td className="py-1.5 text-right tabular-nums">{signed(p.taxDiff)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pairs.length > limit && <p className="mt-2 text-xs text-navy/50">Showing the first {limit} of {pairs.length}.</p>}
    </div>
  );
}
