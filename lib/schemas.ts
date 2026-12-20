import { z } from "zod";

export const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
export const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const money = z
  .number()
  .finite()
  .nonnegative()
  .max(1_000_000_000_000)
  .transform((n) => Math.round(n * 100) / 100);

/* ---------------- users.json ---------------- */

export const userSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(200),
  passwordHash: z.string().min(1),
  /** Bumped on password change; invalidates every existing session. */
  sessionVersion: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type User = z.infer<typeof userSchema>;

export const usersFileSchema = z.object({
  version: z.literal(1),
  users: z.array(userSchema),
});
export type UsersFile = z.infer<typeof usersFileSchema>;

/* ---------------- settings.json ---------------- */

export const settingsSchema = z.object({
  version: z.literal(1),
  currency: z.string().trim().min(1).max(8),
  timezone: z.string().min(1),
  /** Planned income used for every month without its own override. */
  defaultMonthlyIncome: money,
  /** Planned income per month, keyed "YYYY-MM". */
  monthlyIncome: z.record(z.string().regex(MONTH_KEY), money),
  alerts: z.object({
    enabled: z.boolean(),
    recipient: z.string().trim().toLowerCase().email(),
  }),
  updatedAt: z.string(),
});
export type Settings = z.infer<typeof settingsSchema>;

/* ---------------- categories.json ---------------- */

export const categorySchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(60),
  type: z.enum(["income", "expense"]),
  /** Share of the planned monthly income allocated to this expense category. */
  percentage: z.number().min(0).max(100),
  /** Expense categories that represent money set aside rather than spent. */
  isSavings: z.boolean(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Category = z.infer<typeof categorySchema>;

export const categoriesFileSchema = z.object({
  version: z.literal(1),
  categories: z.array(categorySchema),
});
export type CategoriesFile = z.infer<typeof categoriesFileSchema>;

/* ---------------- transactions/YYYY/MM.json ---------------- */

export const transactionSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["income", "expense"]),
  amount: money.refine((n) => n > 0, "Amount must be greater than zero"),
  categoryId: z.string().min(1),
  /** Snapshot of the category name, shown if the category is later deleted. */
  categoryName: z.string(),
  description: z.string().trim().max(500),
  date: z.string().regex(ISO_DATE),
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Transaction = z.infer<typeof transactionSchema>;

export const monthFileSchema = z.object({
  version: z.literal(1),
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  transactions: z.array(transactionSchema),
  /** Set when a negative-balance alert was sent; cleared when the balance recovers. */
  negativeBalanceAlert: z
    .object({ sentAt: z.string(), balance: z.number() })
    .nullable(),
  updatedAt: z.string(),
});
export type MonthFile = z.infer<typeof monthFileSchema>;
