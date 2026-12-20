import { formatMoney, formatPercent } from "@/lib/format";
import type { BudgetRow } from "@/lib/finance";
import { BudgetStatus } from "../ui";

/**
 * Budget vs. actual, one meter per category. The track is the budget; the fill is
 * what was spent. Over-budget spending is drawn past the track's end in the
 * critical status colour, always paired with the "Over by" text.
 */
export function BudgetBars({ rows, currency }: { rows: BudgetRow[]; currency: string }) {
  return (
    <ul className="space-y-5">
      {rows.map((row) => {
        const scale = Math.max(row.budget, row.actual, 1);
        const budgetPct = (row.budget / scale) * 100;
        const withinPct = (Math.min(row.actual, row.budget) / scale) * 100;
        const overPct = (Math.max(row.actual - row.budget, 0) / scale) * 100;
        return (
          <li key={row.categoryId}>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
              <span className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: row.color }} aria-hidden />
                {row.name}
                {row.isSavings && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 uppercase">Savings</span>}
                <span className="text-xs font-normal text-slate-400">{formatPercent(row.percentage, row.percentage % 1 ? 1 : 0)}</span>
              </span>
              <span className="text-sm tabular-nums text-slate-600">
                <span className="font-semibold text-slate-900">{formatMoney(row.actual, currency)}</span>
                {" / "}
                {formatMoney(row.budget, currency)}
              </span>
            </div>
            <div className="relative h-2 w-full">
              <div className="absolute inset-y-0 left-0 rounded-full bg-slate-100" style={{ width: `${budgetPct}%` }} />
              <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${withinPct}%`, backgroundColor: row.color }} />
              {overPct > 0 && (
                <div
                  className="absolute inset-y-0 rounded-r-full"
                  style={{ left: `calc(${budgetPct}% + 2px)`, width: `calc(${overPct}% - 2px)`, backgroundColor: "var(--status-critical)" }}
                />
              )}
            </div>
            <div className="mt-1 flex justify-between text-xs text-slate-500">
              <span>{row.budget > 0 ? `${Math.round(row.usage * 100)}% used` : "No allocation"}</span>
              <BudgetStatus budget={row.budget} actual={row.actual} currency={currency} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** One whole split into parts (thin segmented bar) — no text inside; a table carries values. */
export function SegmentedBar({ parts }: { parts: { key: string; value: number; color: string; label: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return <div className="h-2 rounded-full bg-slate-100" />;
  return (
    <div className="flex h-2 w-full gap-0.5" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
      {parts.filter((p) => p.value > 0).map((p) => (
        <div key={p.key} className="h-full rounded-full" style={{ width: `${(p.value / total) * 100}%`, backgroundColor: p.color }} title={p.label} />
      ))}
    </div>
  );
}
