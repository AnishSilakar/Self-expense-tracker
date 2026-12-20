import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BudgetBars } from "@/components/charts/budget-bars";
import { ColumnChart } from "@/components/charts/column-chart";
import { SubmitButton } from "@/components/confirm-button";
import { Notice } from "@/components/notice";
import { Card, EmptyState, MonthNav, PageHeader, PageSkeleton, StatTile, Swatch, TypeBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { loadMonth, loadYear, resolveMonth } from "@/lib/data";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import { monthKey, monthLabel, MONTH_NAMES, shortMonth } from "@/lib/period";
import { recordPlannedIncomeAction } from "../transactions/actions";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage(props: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<><PageHeader title="Dashboard" /><PageSkeleton /></>}>
      <Dashboard searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  const user = await requireUser();
  const { period, params } = await resolveMonth(searchParams);
  const [{ summary, transactions, categories, settings }, year] = await Promise.all([loadMonth(period), loadYear(period.year)]);
  const currency = settings.currency;
  const mk = monthKey(period);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const expenseRows = summary.budgetRows;
  const spendingRows = expenseRows.filter((r) => !r.isSavings);
  const savingsRows = expenseRows.filter((r) => r.isSavings);
  const savingsBudget = savingsRows.reduce((s, r) => s + r.budget, 0);
  const unallocated = Math.max(0, 100 - summary.allocatedPercent);

  return (
    <>
      <PageHeader
        title={`Welcome back, ${user.name.split(" ")[0]}`}
        description={`Overview for ${monthLabel(period)}`}
        actions={
          <>
            <MonthNav period={period} basePath="/dashboard" />
            <Link href={`/transactions/new?month=${mk}`} className="btn-primary">+ Add record</Link>
          </>
        }
      />
      <Notice params={params} />

      {summary.balance < 0 && (
        <div className="mb-5 alert-error" role="alert">
          <strong>▲ Negative balance:</strong> you have spent {formatMoney(-summary.balance, currency)} more than your recorded income this month.
          {settings.alerts.enabled ? ` An alert is emailed to ${settings.alerts.recipient}.` : " Email alerts are off."}
        </div>
      )}

      {summary.income === 0 && summary.plannedIncome > 0 && (
        <div className="card mb-5 flex flex-col gap-3 border-blue-200 bg-blue-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-blue-900">
            No income recorded for {monthLabel(period)} yet. Your planned income is <strong>{formatMoney(summary.plannedIncome, currency)}</strong>.
          </p>
          <form action={recordPlannedIncomeAction} className="shrink-0">
            <input type="hidden" name="month" value={mk} />
            <SubmitButton className="btn-primary" pendingLabel="Recording…">Record salary</SubmitButton>
          </form>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Total income" value={summary.income} currency={currency} hint={`Planned ${formatMoney(summary.plannedIncome, currency)}`} />
        <StatTile
          label="Total expenses"
          value={summary.expenses}
          currency={currency}
          hint={summary.income > 0 ? `${formatPercent((summary.expenses / summary.income) * 100)} of income` : `${summary.transactionCount} records`}
        />
        <StatTile
          label="Savings & investment"
          value={summary.savings}
          currency={currency}
          hint={`Target ${formatMoney(savingsBudget, currency)}${summary.income > 0 ? ` · ${formatPercent(summary.savingsRate)} of income` : ""}`}
        />
        <StatTile
          label="Remaining balance"
          value={summary.balance}
          currency={currency}
          tone={summary.balance < 0 ? "negative" : "positive"}
          hint={summary.balance < 0 ? "▲ Below zero" : "Income − expenses − savings"}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <Card
          className="xl:col-span-3"
          title="Budget vs. actual"
          description={`Allocations of ${formatMoney(summary.plannedIncome, currency)} planned income${unallocated > 0 ? ` · ${formatPercent(unallocated, 1)} unallocated` : ""}`}
          action={<Link href="/budget" className="text-xs font-medium text-emerald-700 hover:underline">Edit budget</Link>}
        >
          {expenseRows.length ? (
            <div className="space-y-6">
              <BudgetBars rows={spendingRows} currency={currency} />
              {savingsRows.length > 0 && (
                <div className="border-t border-slate-100 pt-5">
                  <p className="mb-4 text-xs font-medium tracking-wide text-slate-500 uppercase">Savings & investment</p>
                  <BudgetBars rows={savingsRows} currency={currency} />
                </div>
              )}
            </div>
          ) : (
            <EmptyState title="No expense categories">
              <Link href="/categories/new" className="text-emerald-700 hover:underline">Create a category</Link>
            </EmptyState>
          )}
        </Card>

        <Card
          className="xl:col-span-2"
          title="Recent records"
          action={<Link href={`/transactions?month=${mk}`} className="text-xs font-medium text-emerald-700 hover:underline">View all</Link>}
        >
          {transactions.length === 0 ? (
            <EmptyState title="Nothing recorded yet" />
          ) : (
            <ul className="-my-2 divide-y divide-slate-100">
              {transactions.slice(0, 8).map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <Swatch color={catById.get(t.categoryId)?.color ?? "#8a8a8a"} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">{t.description || t.categoryName}</p>
                    <p className="text-xs text-slate-500">{formatDate(t.date)} · {catById.get(t.categoryId)?.name ?? t.categoryName}</p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-semibold tabular-nums ${t.type === "income" ? "text-blue-700" : "text-slate-900"}`}>
                      {t.type === "income" ? "+" : "−"}{formatMoney(t.amount, currency)}
                    </p>
                    <TypeBadge type={t.type} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Daily spending" description={`Expenses and savings per day, ${monthLabel(period)}`}>
          <ColumnChart
            ariaLabel={`Daily spending in ${monthLabel(period)}`}
            currency={currency}
            labelEvery={5}
            series={[{ key: "expense", name: "Spent", color: "var(--series-expense)" }]}
            data={summary.daily.map((d) => ({
              label: String(d.day),
              tooltipLabel: `${d.day} ${MONTH_NAMES[period.month - 1]}`,
              values: { expense: d.expense },
            }))}
          />
        </Card>
        <Card
          title={`${period.year} by month`}
          description="Income, expenses and savings for each month"
          action={<Link href={`/reports/yearly?year=${period.year}`} className="text-xs font-medium text-emerald-700 hover:underline">Yearly report</Link>}
        >
          <ColumnChart
            ariaLabel={`Monthly income, expenses and savings for ${period.year}`}
            currency={currency}
            series={[
              { key: "income", name: "Income", color: "var(--series-income)" },
              { key: "expenses", name: "Expenses", color: "var(--series-expense)" },
              { key: "savings", name: "Savings", color: "var(--series-savings)" },
            ]}
            data={year.summary.months.map((m) => ({
              label: shortMonth(m.month),
              tooltipLabel: `${MONTH_NAMES[m.month - 1]} ${period.year}`,
              values: { income: m.income, expenses: m.expenses, savings: m.savings },
            }))}
          />
        </Card>
      </div>

      <Card className="mt-6" title={`${period.year} month-wise summary`} description="Click a month to open it">
        <div className="-mx-5 -my-5 relative overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Month</th>
                <th className="text-right">Income</th>
                <th className="text-right">Expenses</th>
                <th className="text-right">Savings</th>
                <th className="text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              {year.summary.months.filter((m) => m.count > 0 || m.month === period.month).map((m) => (
                <tr key={m.month} className={m.month === period.month ? "bg-emerald-50/50" : "hover:bg-slate-50/60"}>
                  <td>
                    <Link href={`/dashboard?month=${period.year}-${String(m.month).padStart(2, "0")}`} className="font-medium text-slate-800 hover:text-emerald-700">
                      {MONTH_NAMES[m.month - 1]}
                    </Link>
                  </td>
                  <td className="text-right tabular-nums">{formatMoney(m.income, currency)}</td>
                  <td className="text-right tabular-nums">{formatMoney(m.expenses, currency)}</td>
                  <td className="text-right tabular-nums">{formatMoney(m.savings, currency)}</td>
                  <td className={`text-right font-medium tabular-nums ${m.balance < 0 ? "text-red-700" : ""}`}>{formatMoney(m.balance, currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-semibold">
                <td className="px-4 py-3">Year to date</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatMoney(year.summary.totals.income, currency)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatMoney(year.summary.totals.expenses, currency)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatMoney(year.summary.totals.savings, currency)}</td>
                <td className={`px-4 py-3 text-right tabular-nums ${year.summary.totals.balance < 0 ? "text-red-700" : ""}`}>{formatMoney(year.summary.totals.balance, currency)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </>
  );
}
