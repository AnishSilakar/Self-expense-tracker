import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ColumnChart } from "@/components/charts/column-chart";
import { PrintButton } from "@/components/print-button";
import { BudgetStatus, Card, EmptyState, PageHeader, PageSkeleton, StatTile, Swatch, YearNav } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { loadYear, resolveYear } from "@/lib/data";
import { formatMoney, formatPercent } from "@/lib/format";
import { MONTH_NAMES, pad2, shortMonth } from "@/lib/period";
import { listMonths } from "@/lib/repo/transactions";

export const metadata: Metadata = { title: "Yearly Report" };

export default function YearlyReportPage(props: PageProps<"/reports/yearly">) {
  return (
    <Suspense fallback={<><PageHeader title="Yearly report" /><PageSkeleton /></>}>
      <Report searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Report({ searchParams }: { searchParams: PageProps<"/reports/yearly">["searchParams"] }) {
  await requireUser();
  const { year } = await resolveYear(searchParams);
  const [{ summary: y, settings }, months] = await Promise.all([loadYear(year), listMonths()]);
  const currency = settings.currency;
  const m = (n: number) => formatMoney(n, currency);
  const active = y.months.filter((x) => x.count > 0);
  const years = [...new Set(months.map((p) => p.year))].sort((a, b) => b - a);
  const savingsRate = y.totals.income > 0 ? (y.totals.savings / y.totals.income) * 100 : 0;
  const avgExpense = active.length ? y.totals.expenses / active.length : 0;

  return (
    <>
      <PageHeader
        title={`Yearly report · ${year}`}
        description={`${active.length} month${active.length === 1 ? "" : "s"} with records · ${y.totals.count} records`}
        actions={
          <>
            <YearNav year={year} basePath="/reports/yearly" />
            <a href={`/api/export?year=${year}`} className="btn-secondary">Export CSV</a>
            <PrintButton />
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Total income" value={y.totals.income} currency={currency} />
        <StatTile label="Total expenses" value={y.totals.expenses} currency={currency} hint={`Avg ${m(avgExpense)} per active month`} />
        <StatTile label="Savings & investment" value={y.totals.savings} currency={currency} hint={`${formatPercent(savingsRate)} of income`} />
        <StatTile label="Net balance" value={y.totals.balance} currency={currency} tone={y.totals.balance < 0 ? "negative" : "positive"} />
      </div>

      <Card className="mt-6" title="Month by month" description="Income, expenses and savings">
        <ColumnChart
          ariaLabel={`Monthly income, expenses and savings for ${year}`}
          currency={currency}
          height={280}
          series={[
            { key: "income", name: "Income", color: "var(--series-income)" },
            { key: "expenses", name: "Expenses", color: "var(--series-expense)" },
            { key: "savings", name: "Savings", color: "var(--series-savings)" },
          ]}
          data={y.months.map((x) => ({
            label: shortMonth(x.month),
            tooltipLabel: `${MONTH_NAMES[x.month - 1]} ${year}`,
            values: { income: x.income, expenses: x.expenses, savings: x.savings },
          }))}
        />
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Month-wise summary">
          <div className="-mx-5 -my-5 relative overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr><th>Month</th><th className="text-right">Income</th><th className="text-right">Expenses</th><th className="text-right">Savings</th><th className="text-right">Balance</th></tr>
              </thead>
              <tbody>
                {y.months.map((x) => (
                  <tr key={x.month} className={x.count === 0 ? "text-slate-400" : ""}>
                    <td>
                      <Link href={`/reports/monthly?month=${year}-${pad2(x.month)}`} className="font-medium hover:text-emerald-700">{MONTH_NAMES[x.month - 1]}</Link>
                    </td>
                    <td className="text-right tabular-nums">{m(x.income)}</td>
                    <td className="text-right tabular-nums">{m(x.expenses)}</td>
                    <td className="text-right tabular-nums">{m(x.savings)}</td>
                    <td className={`text-right font-medium tabular-nums ${x.balance < 0 ? "text-red-700" : ""}`}>{m(x.balance)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-semibold">
                  <td className="px-4 py-3">Total</td>
                  <td className="px-4 py-3 text-right tabular-nums">{m(y.totals.income)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{m(y.totals.expenses)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{m(y.totals.savings)}</td>
                  <td className={`px-4 py-3 text-right tabular-nums ${y.totals.balance < 0 ? "text-red-700" : ""}`}>{m(y.totals.balance)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>

        <Card title="Categories for the year" description="Budget counts only months with records">
          {y.categories.length === 0 ? <EmptyState title="No categories" /> : (
            <div className="-mx-5 -my-5 relative overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr><th>Category</th><th className="text-right">Budget</th><th className="text-right">Actual</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {y.categories.map((c) => (
                    <tr key={c.categoryId}>
                      <td><span className="flex items-center gap-2 font-medium"><Swatch color={c.color} />{c.name}</span></td>
                      <td className="text-right tabular-nums">{m(c.budget)}</td>
                      <td className="text-right font-medium tabular-nums">{m(c.actual)}</td>
                      <td><BudgetStatus budget={c.budget} actual={c.actual} currency={currency} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {years.length > 0 && (
        <Card className="no-print mt-6" title="Historical records" description="Years with saved data">
          <div className="flex flex-wrap gap-2">
            {years.map((yr) => (
              <Link key={yr} href={`/reports/yearly?year=${yr}`} className={`rounded-full border px-3 py-1 text-xs font-medium ${yr === year ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                {yr}
              </Link>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
