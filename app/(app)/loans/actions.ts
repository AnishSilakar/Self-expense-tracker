"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { INTEREST_METHODS, validateTerms } from "@/lib/loans/calc";
import {
  addPayment, createLoan, deleteLoan, deletePayment, getLoan, updateLoanDetails, updatePayment,
  type PaymentInput,
} from "@/lib/loans/repo";
import { LOAN_ID, type LoanDetails } from "@/lib/loans/schema";
import { isValidCalendarDate } from "@/lib/period";
import { ISO_DATE } from "@/lib/schemas";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

const date = z.string().regex(ISO_DATE, "Enter a valid date.").refine(isValidCalendarDate, "Enter a valid date.");
const amount = (label: string) =>
  z.coerce.number({ message: `Enter ${label}.` }).finite().positive(`${label[0].toUpperCase()}${label.slice(1)} must be greater than zero.`).max(1_000_000_000, "Amount is too large.");

const loanForm = z
  .object({
    lender: z.string().trim().min(1, "Enter the bank or lender name.").max(80, "Keep it under 80 characters."),
    name: z.string().trim().max(80, "Keep it under 80 characters."),
    principal: amount("the principal"),
    annualRate: z.coerce.number({ message: "Enter the interest rate." }).finite().min(0, "Rate cannot be negative.").max(100, "Rate must be 100% or less."),
    startDate: date,
    duration: z.coerce.number({ message: "Enter the duration." }).int("Use a whole number.").positive("Duration must be at least 1."),
    durationUnit: z.enum(["months", "years"]),
    method: z.enum(INTEREST_METHODS as [string, ...string[]]),
    emi: z.string().trim(),
    notes: z.string().trim().max(500, "Keep notes under 500 characters."),
    // Only the edit form has a status field; a new loan is active.
    status: z.preprocess((v) => (v === "" ? "active" : v), z.enum(["active", "closed"])),
  })
  .transform((v, ctx) => {
    const durationMonths = v.durationUnit === "years" ? v.duration * 12 : v.duration;
    if (durationMonths > 600) ctx.addIssue({ code: "custom", path: ["duration"], message: "Duration can be at most 50 years." });
    let emi: number | null = null;
    if (v.emi) {
      emi = Number(v.emi);
      if (!Number.isFinite(emi) || emi <= 0) ctx.addIssue({ code: "custom", path: ["emi"], message: "Enter a valid EMI or leave it blank." });
    }
    return { ...v, durationMonths, emi };
  });

const LOAN_FIELDS = ["lender", "name", "principal", "annualRate", "startDate", "duration", "durationUnit", "method", "emi", "notes", "status"];

function collect(formData: FormData, fields: string[]) {
  return Object.fromEntries(fields.map((k) => [k, String(formData.get(k) ?? "")]));
}

function fieldErrors(issues: z.core.$ZodIssue[]) {
  const out: Record<string, string> = {};
  for (const issue of issues) out[String(issue.path[0])] ??= issue.message;
  return out;
}

const message = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

function parseLoan(formData: FormData): { details: LoanDetails; status: "active" | "closed" } | { state: FormState } {
  const values = collect(formData, LOAN_FIELDS);
  const parsed = loanForm.safeParse(values);
  if (!parsed.success) return { state: { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error.issues), values } };
  const v = parsed.data;
  const details: LoanDetails = {
    lender: v.lender,
    name: v.name,
    principal: Math.round(v.principal * 100) / 100,
    annualRate: v.annualRate,
    startDate: v.startDate,
    durationMonths: v.durationMonths,
    method: v.method as LoanDetails["method"],
    emi: v.emi === null ? null : Math.round(v.emi * 100) / 100,
    notes: v.notes,
  };
  const problem = validateTerms(details);
  if (problem) return { state: { error: problem, fieldErrors: { emi: "Too small for this loan." }, values } };
  return { details, status: v.status };
}

export async function createLoanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const result = parseLoan(formData);
  if ("state" in result) return result.state;
  let id: string;
  try {
    ({ id } = await createLoan(result.details));
  } catch (error) {
    return { error: message(error, "Could not save the loan."), values: collect(formData, LOAN_FIELDS) };
  }
  redirect(`/loans/${id}?saved=loan-created`);
}

export async function updateLoanAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  if (!LOAN_ID.test(id)) return { error: "Invalid loan." };
  const result = parseLoan(formData);
  if ("state" in result) return result.state;
  try {
    await updateLoanDetails(id, result.details, result.status);
  } catch (error) {
    return { error: message(error, "Could not save the loan."), values: collect(formData, LOAN_FIELDS) };
  }
  redirect(`/loans/${id}?saved=loan-updated`);
}

export async function deleteLoanAction(formData: FormData) {
  await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!LOAN_ID.test(id)) throw new Error("Invalid loan.");
  await deleteLoan(id, formData.get("removeExpenses") === "1");
  redirect("/loans/list?saved=loan-deleted");
}

/* ---------------- payments ---------------- */

const paymentForm = z.object({
  installmentNo: z.coerce.number({ message: "Choose an installment." }).int().min(1, "Choose an installment.").max(1200, "Choose a valid installment."),
  date,
  amount: amount("the amount paid"),
  note: z.string().trim().max(300, "Keep the note under 300 characters."),
  syncToExpenses: z.boolean(),
});

const PAYMENT_FIELDS = ["installmentNo", "date", "amount", "note"];

async function parsePayment(loanId: string, formData: FormData): Promise<{ input: PaymentInput } | { state: FormState }> {
  const values = { ...collect(formData, PAYMENT_FIELDS), syncToExpenses: formData.get("syncToExpenses") === "1" ? "1" : "" };
  const parsed = paymentForm.safeParse({ ...values, syncToExpenses: values.syncToExpenses === "1" });
  if (!parsed.success) return { state: { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error.issues), values } };
  const loan = await getLoan(loanId);
  if (!loan) return { state: { error: "Loan not found. It may have been deleted.", values } };
  if (parsed.data.installmentNo > loan.details.durationMonths + 600) {
    return { state: { fieldErrors: { installmentNo: "Choose a valid installment." }, values } };
  }
  if (parsed.data.date < loan.details.startDate) {
    return { state: { fieldErrors: { date: "The payment date is before the loan started." }, values } };
  }
  return { input: { ...parsed.data, amount: Math.round(parsed.data.amount * 100) / 100 } };
}

const syncParam = (expense: string) => (expense === "synced" ? "" : `&expense=${expense}`);

export async function addPaymentAction(loanId: string, back: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  if (!LOAN_ID.test(loanId)) return { error: "Invalid loan." };
  const result = await parsePayment(loanId, formData);
  if ("state" in result) return result.state;
  let expense: string;
  try {
    ({ expense } = await addPayment(loanId, result.input));
  } catch (error) {
    return { error: message(error, "Could not save the payment."), values: collect(formData, PAYMENT_FIELDS) };
  }
  redirect(`${safeBack(back, loanId)}saved=payment-created${syncParam(expense)}`);
}

export async function updatePaymentAction(loanId: string, paymentId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  if (!LOAN_ID.test(loanId)) return { error: "Invalid loan." };
  const result = await parsePayment(loanId, formData);
  if ("state" in result) return result.state;
  let expense: string;
  try {
    ({ expense } = await updatePayment(loanId, paymentId, result.input));
  } catch (error) {
    return { error: message(error, "Could not save the payment."), values: collect(formData, PAYMENT_FIELDS) };
  }
  redirect(`/loans/${loanId}?saved=payment-updated${syncParam(expense)}#payments`);
}

export async function deletePaymentAction(formData: FormData) {
  await requireUser();
  const loanId = String(formData.get("loanId") ?? "");
  const paymentId = String(formData.get("paymentId") ?? "");
  if (!LOAN_ID.test(loanId) || !paymentId) throw new Error("Invalid request.");
  await deletePayment(loanId, paymentId);
  if (formData.get("redirect") === "loan") redirect(`/loans/${loanId}?saved=payment-deleted#payments`);
  refresh();
}

/** Only same-app loan pages are valid return targets. */
function safeBack(back: string, loanId: string) {
  const allowed = back.startsWith("/loans/payments") || back === `/loans/${loanId}`;
  const base = allowed ? back : `/loans/${loanId}`;
  return base.includes("?") ? `${base}&` : `${base}?`;
}
