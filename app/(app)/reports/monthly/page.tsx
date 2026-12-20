import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SegmentedBar } from "@/components/charts/budget-bars";
import { ColumnChart } from "@/components/charts/column-chart";
import { PrintButton } from "@/components/print-button";
import { BudgetStatus, Card, EmptyState, MonthNav, PageHeader, PageSkeleton, StatTile, Swatch } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { loadMonth, resolveMonth } from "@/lib/data";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import { monthKey, monthLabel, MONTH_NAMES, shiftMonth } from "@/lib/period";
import { listMonths } from "@/lib/repo/transactions";

export const metadata: Metadata = { title: "Monthly Report" };

export default function MonthlyReportPage(props: PageProps<"/reports/monthly">) {
  return (
    <Suspense fallback={<><PageHeader title="Monthly report" /><PageSkeleton /></>}>
      <Report searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Report({ searchParams }: { searchParams: PageProps<"/reports/monthly">["searchParams"] }) {
  await requireUser();
  const { period } = await resolveMonth(searchParams);
  const prevPeriod = shiftMonth(period, -1);
  const [{ summary: s, transactions, categories, settings }, { summary: prev }, months] = await Promise.all([
    loadMonth(period),
    loadMonth(prevPeriod),
    listMonths(),
  ]);
  const currency = settings.currency;
  const m = (n: number) => formatMoney(n, currency);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const mk = monthKey(period);
  const spent = s.budgetRows.filter((r) => r.actual > 0).sort((a, b) => b.actual - a.actual);
  const totalBudget = s.budgetRows.reduce((sum, r) => sum + r.budget, 0);

  const delta = (now: number, before: number) => {
    if (before === 0) return now === 0 ? "No change" : "New this month";
    const pct = ((now - before) / before) * 100;
    return `${pct >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(0)}% vs ${MONTH_NAMES[prevPeriod.month - 1].slice(0, 3)}`;
  };

  return (
    <>
      <PageHeader
        title={`Monthly report · ${monthLabel(period)}`}
        description={`${s.transactionCount} records · generated from transactions/${period.year}/${String(period.month).padStart(2, "0")}.json`}
        actions={
          <>
            <MonthNav period={period} basePath="/reports/monthly" />
            <a href={`/api/export?month=${mk}`} className="btn-secondary">Export CSV</a>
            <PrintButton />
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Income" value={s.income} currency={currency} hint={delta(s.income, prev.income)} />
        <StatTile label="Expenses" value={s.expenses} currency={currency} hint={delta(s.expenses, prev.expenses)} />
        <StatTile label="Savings & investment" value={s.savings} currency={currency} hint={`${formatPercent(s.savingsRate)} of income`} />
        <StatTile label="Remaining balance" value={s.balance} currency={currency} tone={s.balance < 0 ? "negative" : "positive"} hint={`Last month ${m(prev.balance)}`} />
      </div>

      <Card className="mt-6" title="Budget vs. actual by category" description={`Planned income ${m(s.plannedIncome)}`}>
        <div className="-mx-5 -my-5 relative overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Category</th>
                <th className="text-right">Allocation</th>
                <th className="text-right">Budget</th>
                <th className="text-right">Actual</th>
                <th className="text-right">Difference</th>
                <th className="text-right">Records</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {s.budgetRows.map((r) => (
                <tr key={r.categoryId}>
                  <td><span className="flex items-center gap-2 font-medium"><Swatch color={r.color} />{r.name}{r.isSavings && <span className="text-xs font-normal text-emerald-700">savings</span>}</span></td>
                  <td className="text-right tabular-nums">{formatPercent(r.percentage, r.percentage % 1 ? 1 : 0)}</td>
                  <td className="text-right tabular-nums">{m(r.budget)}</td>
                  <td className="text-right font-medium tabular-nums">{m(r.actual)}</td>
                  <td className={`text-right tabular-nums ${r.remaining < 0 ? "text-red-700" : ""}`}>{formatMoney(r.remaining, currency, { signed: true })}</td>
                  <td className="text-right tabular-nums">{r.count}</td>
                  <td><BudgetStatus budget={r.budget} actual={r.actual} currency={currency} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-semibold">
                <td className="px-4 py-3">Total</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatPercent(s.allocatedPercent, 1)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{m(totalBudget)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{m(s.outflow)}</td>
                <td className={`px-4 py-3 text-right tabular-nums ${totalBudget - s.outflow < 0 ? "text-red-700" : ""}`}>{formatMoney(totalBudget - s.outflow, currency, { signed: true })}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Where the money went" description="Share of total outflow by category">
          {spent.length === 0 ? <EmptyState title="No spending recorded" /> : (
            <>
              <SegmentedBar parts={spent.map((r) => ({ key: r.categoryId, value: r.actual, color: r.color, label: r.name }))} />
              <ul className="mt-4 space-y-2 text-sm">
                {spent.map((r) => (
                  <li key={r.categoryId} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2"><Swatch color={r.color} />{r.name}</span>
                    <span className="tabular-nums text-slate-600">
                      <span className="font-medium text-slate-900">{m(r.actual)}</span> · {formatPercent((r.actual / s.outflow) * 100)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
        <Card title="Income sources">
          {s.incomeRows.length === 0 ? <EmptyState title="No income recorded" /> : (
            <ul className="space-y-2 text-sm">
              {s.incomeRows.map((r) => (
                <li key={r.categoryId} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2"><Swatch color={r.color} />{r.name} <span className="text-xs text-slate-400">({r.count})</span></span>
                  <span className="font-medium tabular-nums">{m(r.amount)}</span>
                </li>
              ))}
              <li className="flex justify-between border-t border-slate-100 pt-2 font-semibold">
                <span>Total</span><span className="tabular-nums">{m(s.income)}</span>
              </li>
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-6" title="Daily activity" description="Income and outflow per day">
        <ColumnChart
          ariaLabel={`Daily income and outflow, ${monthLabel(period)}`}
          currency={currency}
          labelEvery={5}
          series={[
            { key: "income", name: "Income", color: "var(--series-income)" },
            { key: "expense", name: "Expenses & savings", color: "var(--series-expense)" },
          ]}
          data={s.daily.map((d) => ({
            label: String(d.day),
            tooltipLabel: `${d.day} ${MONTH_NAMES[period.month - 1]} ${period.year}`,
            values: { income: d.income, expense: d.expense },
          }))}
        />
      </Card>

      <Card className="mt-6" title="All records" description={monthLabel(period)}>
        {transactions.length === 0 ? <EmptyState title="No records this month" /> : (
          <div className="-mx-5 -my-5 relative overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr><th>Date</th><th>Category</th><th>Reason / description</th><th className="text-right">Income</th><th className="text-right">Expense</th></tr>
              </thead>
              <tbody>
                {[...transactions].reverse().map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap text-slate-600">{formatDate(t.date)}</td>
                    <td className="whitespace-nowrap">{catById.get(t.categoryId)?.name ?? `${t.categoryName} (deleted)`}</td>
                    <td className="text-slate-600">{t.description}</td>
                    <td className="text-right tabular-nums text-blue-700">{t.type === "income" ? m(t.amount) : ""}</td>
                    <td className="text-right tabular-nums">{t.type === "expense" ? m(t.amount) : ""}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-semibold">
                  <td colSpan={3} className="px-4 py-3">Totals</td>
                  <td className="px-4 py-3 text-right tabular-nums text-blue-700">{m(s.income)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{m(s.outflow)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {months.length > 0 && (
        <Card className="no-print mt-6" title="History" description="Every month with saved records">
          <div className="flex flex-wrap gap-2">
            {months.map((p) => (
              <Link
                key={monthKey(p)}
                href={`/reports/monthly?month=${monthKey(p)}`}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${monthKey(p) === mk ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
              >
                {monthLabel(p)}
              </Link>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
