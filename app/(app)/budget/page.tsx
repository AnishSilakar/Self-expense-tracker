import type { Metadata } from "next";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { monthKey, monthLabel, periodFromDate, todayIn } from "@/lib/period";
import { getCategories } from "@/lib/repo/categories";
import { getSettings, plannedIncomeFor } from "@/lib/repo/settings";
import { deleteMonthIncomeAction } from "./actions";
import { AllocationForm, DefaultIncomeForm, MonthIncomeForm } from "./forms";

export const metadata: Metadata = { title: "Budget & Income" };

export default function BudgetPage() {
  return (
    <>
      <PageHeader title="Budget & Income" description="Planned monthly income and how it is allocated across categories." />
      <Suspense fallback={<PageSkeleton tiles={0} />}>
        <Budget />
      </Suspense>
    </>
  );
}

async function Budget() {
  await requireUser();
  const [settings, categories] = await Promise.all([getSettings(), getCategories()]);
  const today = todayIn(settings.timezone);
  const currentKey = monthKey(today.period);
  const overrides = Object.entries(settings.monthlyIncome).sort(([a], [b]) => b.localeCompare(a));

  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <div className="min-w-0 space-y-6 xl:col-span-2">
        <Card title="Monthly income">
          <DefaultIncomeForm value={settings.defaultMonthlyIncome} currency={settings.currency} />
        </Card>

        <Card title="Month-specific income" description="Override the planned income for a particular month (bonus, raise, unpaid leave…).">
          <MonthIncomeForm defaultMonth={currentKey} defaultAmount={plannedIncomeFor(settings, today.period)} currency={settings.currency} />
          <div className="mt-5">
            {overrides.length === 0 ? (
              <EmptyState title="No overrides">Every month uses the default income.</EmptyState>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {overrides.map(([key, value]) => (
                  <li key={key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span className="font-medium">{monthLabel(periodFromDate(`${key}-01`))}</span>
                    <span className="flex items-center gap-3">
                      <span className="tabular-nums">{formatMoney(value, settings.currency)}</span>
                      <form action={deleteMonthIncomeAction}>
                        <input type="hidden" name="month" value={key} />
                        <ConfirmButton message={`Remove the planned income for ${key}? It will use the default.`} className="btn-ghost px-2 py-1 text-xs text-red-700" pendingLabel="…">
                          Remove
                        </ConfirmButton>
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Card
        className="xl:col-span-3"
        title="Allocation"
        description={`Percentages of the default income (${formatMoney(settings.defaultMonthlyIncome, settings.currency)}). Each month's budget uses that month's planned income.`}
      >
        <AllocationForm
          categories={categories.filter((c) => c.type === "expense").map(({ id, name, color, percentage, isSavings }) => ({ id, name, color, percentage, isSavings }))}
          plannedIncome={settings.defaultMonthlyIncome}
          currency={settings.currency}
        />
      </Card>
    </div>
  );
}
