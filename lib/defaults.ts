import type { CategoriesFile, Settings } from "./schemas";

/** Categorical slots, in a colour-vision-deficiency-safe order. */
export const CATEGORY_COLORS = [
  "#257de0", // blue
  "#f47230", // orange
  "#00b894", // aqua
  "#f2a600", // yellow
  "#ee7fac", // magenta
  "#008a17", // green
  "#6a4ce2", // violet
  "#ec4647", // red
];

export const DEFAULT_ALERT_RECIPIENT = "anishsilakar5@gmail.com";
export const DEFAULT_MONTHLY_INCOME = 80_000;

export function defaultSettings(now: string): Settings {
  return {
    version: 1,
    currency: "NPR",
    timezone: "Asia/Kathmandu",
    defaultMonthlyIncome: DEFAULT_MONTHLY_INCOME,
    monthlyIncome: {},
    alerts: {
      enabled: true,
      recipient: process.env.ALERT_EMAIL_TO?.trim().toLowerCase() || DEFAULT_ALERT_RECIPIENT,
    },
    updatedAt: now,
  };
}

export function defaultCategories(now: string): CategoriesFile {
  const expense = (id: string, name: string, percentage: number, isSavings: boolean, color: string) => ({
    id, name, type: "expense" as const, percentage, isSavings, color, createdAt: now, updatedAt: now,
  });
  const income = (id: string, name: string, color: string) => ({
    id, name, type: "income" as const, percentage: 0, isSavings: false, color, createdAt: now, updatedAt: now,
  });
  return {
    version: 1,
    categories: [
      expense("daily-expenses", "Daily Expenses", 55, false, CATEGORY_COLORS[0]),
      expense("clothes-entertainment", "Clothes & Entertainment", 5, false, CATEGORY_COLORS[1]),
      expense("loan-interest", "Loan & Interest", 10, false, CATEGORY_COLORS[2]),
      expense("travel-festival-savings", "Travel & Festival Savings", 15, true, CATEGORY_COLORS[3]),
      expense("future-savings-investment", "Future Savings/Investment", 15, true, CATEGORY_COLORS[4]),
      income("salary", "Salary", CATEGORY_COLORS[5]),
      income("other-income", "Other Income", CATEGORY_COLORS[6]),
    ],
  };
}
