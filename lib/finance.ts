import { daysInMonth, type Period } from "./period";
import type { Category, Transaction } from "./schemas";

export type BudgetRow = {
  categoryId: string;
  name: string;
  color: string;
  percentage: number;
  isSavings: boolean;
  budget: number;
  actual: number;
  remaining: number;
  /** actual / budget, 0..∞ (0 when there is no budget) */
  usage: number;
  count: number;
};

export type MonthSummary = {
  plannedIncome: number;
  income: number;
  /** spending in non-savings expense categories */
  expenses: number;
  /** money moved into savings/investment categories */
  savings: number;
  /** everything that left the balance: expenses + savings */
  outflow: number;
  /** income − outflow */
  balance: number;
  savingsRate: number;
  budgetRows: BudgetRow[];
  incomeRows: { categoryId: string; name: string; color: string; amount: number; count: number }[];
  daily: { day: number; expense: number; income: number }[];
  transactionCount: number;
  allocatedPercent: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function summarizeMonth(
  period: Period,
  transactions: Transaction[],
  categories: Category[],
  plannedIncome: number,
): MonthSummary {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const expenseCats = categories.filter((c) => c.type === "expense");

  const rows = new Map<string, BudgetRow>(
    expenseCats.map((c) => [
      c.id,
      {
        categoryId: c.id,
        name: c.name,
        color: c.color,
        percentage: c.percentage,
        isSavings: c.isSavings,
        budget: round2((plannedIncome * c.percentage) / 100),
        actual: 0,
        remaining: 0,
        usage: 0,
        count: 0,
      },
    ]),
  );
  const incomeRows = new Map<string, MonthSummary["incomeRows"][number]>();
  const days = daysInMonth(period);
  const daily = Array.from({ length: days }, (_, i) => ({ day: i + 1, expense: 0, income: 0 }));

  let income = 0;
  let expenses = 0;
  let savings = 0;

  for (const tx of transactions) {
    const cat = byId.get(tx.categoryId);
    const day = Number(tx.date.slice(8, 10));
    if (tx.type === "income") {
      income += tx.amount;
      if (daily[day - 1]) daily[day - 1].income += tx.amount;
      const row = incomeRows.get(tx.categoryId) ?? {
        categoryId: tx.categoryId,
        name: cat?.name ?? `${tx.categoryName} (deleted)`,
        color: cat?.color ?? "#8a8a8a",
        amount: 0,
        count: 0,
      };
      row.amount += tx.amount;
      row.count += 1;
      incomeRows.set(tx.categoryId, row);
      continue;
    }

    if (daily[day - 1]) daily[day - 1].expense += tx.amount;
    let row = rows.get(tx.categoryId);
    if (!row) {
      // Spending against a deleted (or income) category: show it, unbudgeted.
      row = {
        categoryId: tx.categoryId,
        name: cat?.name ?? `${tx.categoryName} (deleted)`,
        color: "#8a8a8a",
        percentage: 0,
        isSavings: false,
        budget: 0,
        actual: 0,
        remaining: 0,
        usage: 0,
        count: 0,
      };
      rows.set(tx.categoryId, row);
    }
    row.actual += tx.amount;
    row.count += 1;
    if (row.isSavings) savings += tx.amount;
    else expenses += tx.amount;
  }

  const budgetRows = [...rows.values()].map((r) => ({
    ...r,
    actual: round2(r.actual),
    remaining: round2(r.budget - r.actual),
    usage: r.budget > 0 ? r.actual / r.budget : r.actual > 0 ? Infinity : 0,
  }));

  const outflow = round2(expenses + savings);
  return {
    plannedIncome,
    income: round2(income),
    expenses: round2(expenses),
    savings: round2(savings),
    outflow,
    balance: round2(income - outflow),
    savingsRate: income > 0 ? (savings / income) * 100 : 0,
    budgetRows,
    incomeRows: [...incomeRows.values()].sort((a, b) => b.amount - a.amount),
    daily: daily.map((d) => ({ ...d, expense: round2(d.expense), income: round2(d.income) })),
    transactionCount: transactions.length,
    allocatedPercent: expenseCats.reduce((sum, c) => sum + c.percentage, 0),
  };
}

export type YearSummary = {
  year: number;
  months: { month: number; income: number; expenses: number; savings: number; balance: number; count: number }[];
  totals: { income: number; expenses: number; savings: number; balance: number; count: number };
  categories: { categoryId: string; name: string; color: string; isSavings: boolean; actual: number; budget: number }[];
};

export function summarizeYear(
  year: number,
  byMonth: Map<number, Transaction[]>,
  categories: Category[],
  plannedIncomeFor: (period: Period) => number,
): YearSummary {
  const catTotals = new Map<string, YearSummary["categories"][number]>();
  const months = Array.from({ length: 12 }, (_, i) => {
    const period = { year, month: i + 1 };
    const s = summarizeMonth(period, byMonth.get(i + 1) ?? [], categories, plannedIncomeFor(period));
    for (const row of s.budgetRows) {
      const t = catTotals.get(row.categoryId) ?? {
        categoryId: row.categoryId, name: row.name, color: row.color, isSavings: row.isSavings, actual: 0, budget: 0,
      };
      t.actual += row.actual;
      // Only count budget for months that actually have records, so the
      // comparison isn't skewed by months that haven't happened yet.
      if (s.transactionCount > 0) t.budget += row.budget;
      catTotals.set(row.categoryId, t);
    }
    return { month: i + 1, income: s.income, expenses: s.expenses, savings: s.savings, balance: s.balance, count: s.transactionCount };
  });
  const totals = months.reduce(
    (acc, m) => ({
      income: acc.income + m.income,
      expenses: acc.expenses + m.expenses,
      savings: acc.savings + m.savings,
      balance: acc.balance + m.balance,
      count: acc.count + m.count,
    }),
    { income: 0, expenses: 0, savings: 0, balance: 0, count: 0 },
  );
  return {
    year,
    months,
    totals: {
      income: round2(totals.income), expenses: round2(totals.expenses), savings: round2(totals.savings),
      balance: round2(totals.balance), count: totals.count,
    },
    categories: [...catTotals.values()].map((c) => ({ ...c, actual: round2(c.actual), budget: round2(c.budget) })),
  };
}
