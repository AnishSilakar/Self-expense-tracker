"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkNegativeBalance, type AlertOutcome } from "@/lib/alerts";
import { requireUser } from "@/lib/auth/session";
import { isValidCalendarDate, monthKey, periodFromDate, type Period } from "@/lib/period";
import { getCategories } from "@/lib/repo/categories";
import { getSettings, plannedIncomeFor } from "@/lib/repo/settings";
import { createTransaction, deleteTransaction, updateTransaction, type TransactionInput } from "@/lib/repo/transactions";
import { ISO_DATE, MONTH_KEY } from "@/lib/schemas";

export type TransactionFormState = {
  error?: string;
  fieldErrors?: Partial<Record<"type" | "amount" | "categoryId" | "date" | "description", string>>;
  values?: Record<string, string>;
};

const formSchema = z.object({
  type: z.enum(["income", "expense"], { message: "Choose income or expense." }),
  amount: z.coerce
    .number({ message: "Enter an amount." })
    .finite()
    .positive("Amount must be greater than zero.")
    .max(1_000_000_000, "Amount is too large."),
  categoryId: z.string().min(1, "Choose a category."),
  date: z.string().regex(ISO_DATE, "Enter a valid date.").refine(isValidCalendarDate, "Enter a valid date."),
  description: z.string().trim().max(500, "Keep the description under 500 characters."),
});

async function parseForm(formData: FormData): Promise<{ input: TransactionInput } | { state: TransactionFormState }> {
  const values = Object.fromEntries(
    ["type", "amount", "categoryId", "date", "description"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  const parsed = formSchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: TransactionFormState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof NonNullable<TransactionFormState["fieldErrors"]>;
      fieldErrors[key] ??= issue.message;
    }
    return { state: { error: "Please fix the highlighted fields.", fieldErrors, values } };
  }
  const category = (await getCategories()).find((c) => c.id === parsed.data.categoryId);
  if (!category || category.type !== parsed.data.type) {
    return { state: { fieldErrors: { categoryId: `Choose a valid ${parsed.data.type} category.` }, values } };
  }
  return {
    input: {
      ...parsed.data,
      amount: Math.round(parsed.data.amount * 100) / 100,
      categoryName: category.name,
    },
  };
}

function alertParam(outcome: AlertOutcome) {
  return outcome.status === "sent" || outcome.status === "failed" || outcome.status === "disabled"
    ? `&alert=${outcome.status}`
    : outcome.status === "already-sent"
      ? "&alert=negative"
      : "";
}

async function checkAll(periods: Period[]) {
  const outcomes = await Promise.all(periods.map((p) => checkNegativeBalance(p)));
  // Report the most important outcome for the user's message.
  const order: AlertOutcome["status"][] = ["failed", "sent", "disabled", "already-sent", "ok"];
  return outcomes.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))[0];
}

export async function createTransactionAction(_prev: TransactionFormState, formData: FormData): Promise<TransactionFormState> {
  await requireUser();
  const result = await parseForm(formData);
  if ("state" in result) return result.state;

  let tx;
  try {
    tx = await createTransaction(result.input);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the record.", values: Object.fromEntries(formData) as Record<string, string> };
  }
  const outcome = await checkAll([tx]);
  const next = formData.get("addAnother") === "1" ? "/transactions/new" : "/transactions";
  redirect(`${next}?month=${monthKey(tx)}&saved=created${alertParam(outcome)}`);
}

export async function updateTransactionAction(
  original: { year: number; month: number; id: string },
  _prev: TransactionFormState,
  formData: FormData,
): Promise<TransactionFormState> {
  await requireUser();
  const result = await parseForm(formData);
  if ("state" in result) return result.state;

  let tx;
  try {
    ({ tx } = await updateTransaction({ year: original.year, month: original.month }, original.id, result.input));
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the record.", values: Object.fromEntries(formData) as Record<string, string> };
  }
  const periods = [{ year: original.year, month: original.month }];
  if (tx.year !== original.year || tx.month !== original.month) periods.push(tx);
  const outcome = await checkAll(periods);
  redirect(`/transactions?month=${monthKey(tx)}&saved=updated${alertParam(outcome)}`);
}

const deleteSchema = z.object({
  id: z.string().min(1),
  month: z.string().regex(MONTH_KEY),
});

export async function deleteTransactionAction(formData: FormData) {
  await requireUser();
  const parsed = deleteSchema.safeParse({ id: formData.get("id"), month: formData.get("month") });
  if (!parsed.success) throw new Error("Invalid request.");
  const period = periodFromDate(`${parsed.data.month}-01`);
  await deleteTransaction(period, parsed.data.id);
  await checkNegativeBalance(period);
  if (formData.get("redirect") === "list") redirect(`/transactions?month=${parsed.data.month}&saved=deleted`);
  refresh();
}

/** Records the planned income for a month as a Salary entry in one click. */
export async function recordPlannedIncomeAction(formData: FormData) {
  await requireUser();
  const month = String(formData.get("month") ?? "");
  if (!MONTH_KEY.test(month)) throw new Error("Invalid month.");
  const period = periodFromDate(`${month}-01`);
  const [settings, categories] = await Promise.all([getSettings(), getCategories()]);
  const category = categories.find((c) => c.id === "salary") ?? categories.find((c) => c.type === "income");
  if (!category) throw new Error("Create an income category first.");
  await createTransaction({
    type: "income",
    amount: plannedIncomeFor(settings, period),
    categoryId: category.id,
    categoryName: category.name,
    description: "Monthly salary",
    date: `${month}-01`,
  });
  await checkNegativeBalance(period);
  refresh();
}
