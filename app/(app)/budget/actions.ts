"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { checkNegativeBalance } from "@/lib/alerts";
import { requireUser } from "@/lib/auth/session";
import { periodFromDate } from "@/lib/period";
import { setAllocations } from "@/lib/repo/categories";
import { updateSettings } from "@/lib/repo/settings";
import { MONTH_KEY } from "@/lib/schemas";

export type FormState = { ok?: string; error?: string };

const amount = z.coerce
  .number({ message: "Enter an amount." })
  .finite()
  .min(0, "Income can't be negative.")
  .max(1_000_000_000, "Amount is too large.")
  .transform((n) => Math.round(n * 100) / 100);

export async function saveDefaultIncomeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = amount.safeParse(formData.get("amount"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await updateSettings((s) => ({ ...s, defaultMonthlyIncome: parsed.data }));
  refresh();
  return { ok: "Default monthly income saved." };
}

const overrideSchema = z.object({ month: z.string().regex(MONTH_KEY, "Choose a month."), amount });

export async function saveMonthIncomeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = overrideSchema.safeParse({ month: formData.get("month"), amount: formData.get("amount") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await updateSettings((s) => ({ ...s, monthlyIncome: { ...s.monthlyIncome, [parsed.data.month]: parsed.data.amount } }));
  refresh();
  return { ok: `Planned income for ${parsed.data.month} saved.` };
}

export async function deleteMonthIncomeAction(formData: FormData) {
  await requireUser();
  const month = String(formData.get("month") ?? "");
  if (!MONTH_KEY.test(month)) throw new Error("Invalid month.");
  await updateSettings((s) => {
    const monthlyIncome = { ...s.monthlyIncome };
    delete monthlyIncome[month];
    return { ...s, monthlyIncome };
  });
  // Planned income doesn't change the recorded balance, but keep alert state honest anyway.
  await checkNegativeBalance(periodFromDate(`${month}-01`));
  refresh();
}

export async function saveAllocationsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const percentages: Record<string, number> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("pct:")) continue;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) return { error: "Each allocation must be between 0 and 100%." };
    percentages[key.slice(4)] = Math.round(n * 100) / 100;
  }
  try {
    await setAllocations(percentages);
  } catch (error) {
    return { error: (error as Error).message };
  }
  refresh();
  return { ok: "Allocations saved." };
}
