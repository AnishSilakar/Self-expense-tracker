import Link from "next/link";
import type { ReactNode } from "react";
import { formatMoney } from "@/lib/format";
import { monthKey, monthLabel, shiftMonth, type Period } from "@/lib/period";
import { MonthInput } from "./month-input";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, description, action, children, className = "" }: {
  title?: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`card min-w-0 ${className}`}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          {action && <div className="shrink-0 whitespace-nowrap">{action}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function StatTile({ label, value, currency, hint, tone = "neutral" }: {
  label: string; value: number; currency: string; hint?: ReactNode; tone?: "neutral" | "positive" | "negative";
}) {
  const color = tone === "negative" ? "text-red-700" : tone === "positive" ? "text-emerald-700" : "text-slate-900";
  return (
    <div className="card p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${color}`}>
        {formatMoney(value, currency)}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** Month switcher: previous / picker / next, driven by `?month=YYYY-MM`. */
export function MonthNav({ period, basePath, extra = {} }: { period: Period; basePath: string; extra?: Record<string, string> }) {
  const href = (p: Period) => `${basePath}?${new URLSearchParams({ ...extra, month: monthKey(p) })}`;
  return (
    <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white p-0.5 shadow-xs">
      <Link href={href(shiftMonth(period, -1))} className="btn-ghost px-2 py-1.5" aria-label="Previous month">‹</Link>
      <MonthInput value={monthKey(period)} basePath={basePath} extra={extra} label={monthLabel(period)} />
      <Link href={href(shiftMonth(period, 1))} className="btn-ghost px-2 py-1.5" aria-label="Next month">›</Link>
    </div>
  );
}

export function YearNav({ year, basePath }: { year: number; basePath: string }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white p-0.5 shadow-xs">
      <Link href={`${basePath}?year=${year - 1}`} className="btn-ghost px-2 py-1.5" aria-label="Previous year">‹</Link>
      <span className="min-w-16 px-2 text-center text-sm font-medium tabular-nums">{year}</span>
      <Link href={`${basePath}?year=${year + 1}`} className="btn-ghost px-2 py-1.5" aria-label="Next year">›</Link>
    </div>
  );
}

export function TypeBadge({ type }: { type: "income" | "expense" }) {
  return type === "income" ? (
    <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-blue-600/15">Income</span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-800 ring-1 ring-orange-600/15">Expense</span>
  );
}

export function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} aria-hidden />;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center">
      <p className="text-sm font-medium text-slate-900">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function PageSkeleton({ tiles = 4 }: { tiles?: number }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className={`grid gap-4 sm:grid-cols-2 ${tiles >= 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        {Array.from({ length: tiles }, (_, i) => <div key={i} className="skeleton h-28" />)}
      </div>
      <div className="skeleton h-72" />
      <div className="skeleton h-64" />
    </div>
  );
}

/** Over/under budget status, never colour alone: icon + text. */
export function BudgetStatus({ budget, actual, currency }: { budget: number; actual: number; currency: string }) {
  if (budget <= 0 && actual <= 0) return <span className="text-xs text-slate-400">—</span>;
  if (budget <= 0) return <span className="text-xs font-medium text-red-700">▲ Unbudgeted</span>;
  const diff = budget - actual;
  if (diff < 0) return <span className="text-xs font-medium text-red-700">▲ Over by {formatMoney(-diff, currency)}</span>;
  if (actual / budget >= 0.9) return <span className="text-xs font-medium text-amber-800">● {formatMoney(diff, currency)} left</span>;
  return <span className="text-xs font-medium text-emerald-700">✓ {formatMoney(diff, currency)} left</span>;
}
