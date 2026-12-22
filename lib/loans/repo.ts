import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { checkNegativeBalance } from "../alerts";
import { periodFromDate, todayIn, type Period } from "../period";
import { getCategories } from "../repo/categories";
import { getSettings } from "../repo/settings";
import { removeLinkedTransaction, upsertLinkedTransaction } from "../repo/transactions";
import { getStorage, StorageConflictError } from "../storage/driver";
import { readJson, updateJson } from "../storage/json-store";
import { dataScope } from "../storage/scope";
import {
  amortize,
  buildLedger,
  LEDGER_ASSUMPTIONS,
  METHOD_ASSUMPTIONS,
  METHOD_LABELS,
  type LedgerRow,
  type LedgerSummary,
  type LoanTerms,
} from "./calc";
import { LOAN_ID, loanFileSchema, type LoanDetails, type LoanFile, type LoanPayment } from "./schema";

/**
 * Storage: one JSON file per loan in the signed-in user's folder,
 * users/<userId>/loans/loan_001.json, loan_002.json, …
 * Each file holds the loan's terms, EMI calculation, original schedule,
 * installment ledger, complete payment history and summary. Derived parts are
 * recalculated from the terms and payments on every save, so they can never
 * drift from the source data.
 */
const loansPrefix = async () => (await dataScope()).key("loans/");
export const loanKey = async (id: string) => {
  if (!LOAN_ID.test(id)) throw new Error("Invalid loan id.");
  return `${await loansPrefix()}${id}.json`;
};
const LOAN_FILE = /(?:^|\/)loans\/loan_(\d{3,})\.json$/;

export type LoanView = LoanFile & {
  ledger: LedgerRow[];
  live: LedgerSummary;
  /** "active" | "closed" | "repaid" */
  effectiveStatus: "active" | "closed" | "repaid";
};

const termsOf = (d: LoanDetails): LoanTerms => ({
  principal: d.principal,
  annualRate: d.annualRate,
  startDate: d.startDate,
  durationMonths: d.durationMonths,
  method: d.method,
  emi: d.emi,
});

async function today() {
  return todayIn((await getSettings()).timezone).date;
}

/** Recalculates every derived part of a loan file from its terms and payments. */
function materialize(
  base: Pick<LoanFile, "id" | "details" | "status" | "payments" | "createdAt"> & { summary?: LoanFile["summary"] },
  todayDate: string,
  autoStatus = false,
): LoanFile {
  const terms = termsOf(base.details);
  const original = amortize(terms);
  const ledger = buildLedger(terms, base.payments, todayDate);
  const payments = base.payments
    .map((p) => {
      const a = ledger.allocations[p.id] ?? { interest: 0, principal: 0, unapplied: 0 };
      return { ...p, interestPart: a.interest, principalPart: a.principal, unappliedPart: a.unapplied };
    })
    .sort((a, b) => a.installmentNo - b.installmentNo || a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  return {
    version: 1,
    id: base.id,
    details: base.details,
    status: autoStatus ? autoStatusFor(base, ledger.summary.isRepaid) : base.status,
    calculation: {
      method: terms.method,
      methodLabel: METHOD_LABELS[terms.method],
      emi: original.emi,
      emiSource: base.details.emi ? "bank" : "calculated",
      monthlyRate: original.monthlyRate,
      installments: original.installments,
      totalInterest: original.totalInterest,
      totalPayable: original.totalPayable,
      assumptions: [...METHOD_ASSUMPTIONS[terms.method], ...LEDGER_ASSUMPTIONS],
    },
    schedule: original.rows,
    installments: ledger.rows,
    payments,
    summary: { ...ledger.summary, asOf: todayDate },
    createdAt: base.createdAt,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * After a payment change: a loan that becomes fully repaid is closed, and one
 * that was closed only because it was repaid reopens if it no longer is.
 * A loan the user closed by hand stays closed.
 */
function autoStatusFor(base: { status: LoanFile["status"]; summary?: LoanFile["summary"] }, isRepaid: boolean) {
  if (isRepaid) return "closed" as const;
  if (base.status === "closed" && base.summary?.isRepaid === true) return "active" as const;
  return base.status;
}

function toView(file: LoanFile, todayDate: string): LoanView {
  const ledger = buildLedger(termsOf(file.details), file.payments, todayDate);
  return {
    ...file,
    ledger: ledger.rows,
    live: ledger.summary,
    effectiveStatus: ledger.summary.isRepaid ? "repaid" : file.status,
  };
}

/* ---------------- reads ---------------- */

export const listLoans = cache(async (): Promise<LoanView[]> => {
  const keys = (await getStorage().list(await loansPrefix())).filter((k) => LOAN_FILE.test(k));
  const [files, todayDate] = await Promise.all([Promise.all(keys.map((k) => readJson(k, loanFileSchema))), today()]);
  return files
    .filter((f): f is LoanFile => !!f)
    .map((f) => toView(f, todayDate))
    .sort((a, b) => a.id.localeCompare(b.id));
});

export const getLoan = cache(async (id: string): Promise<LoanView | null> => {
  if (!LOAN_ID.test(id)) return null;
  const [file, todayDate] = await Promise.all([readJson(await loanKey(id), loanFileSchema), today()]);
  return file ? toView(file, todayDate) : null;
});

/* ---------------- loan CRUD ---------------- */

export async function createLoan(details: LoanDetails): Promise<LoanFile> {
  const storage = getStorage();
  const todayDate = await today();
  for (let attempt = 0; attempt < 10; attempt++) {
    const keys = await storage.list(await loansPrefix());
    const max = keys.reduce((m, k) => Math.max(m, Number(k.match(LOAN_FILE)?.[1] ?? 0)), 0);
    const id = `loan_${String(max + 1).padStart(3, "0")}`;
    const now = new Date().toISOString();
    const file = loanFileSchema.parse(
      materialize({ id, details, status: "active", payments: [], createdAt: now }, todayDate),
    );
    try {
      // etag null = create only; fails if another request took this number first.
      await storage.write(await loanKey(id), JSON.stringify(file, null, 2), null);
      return file;
    } catch (error) {
      if (!(error instanceof StorageConflictError)) throw error;
    }
  }
  throw new Error("Could not allocate a loan number. Please try again.");
}

function notFound(): never {
  throw new Error("Loan not found. It may have been deleted.");
}

async function updateLoan<R>(
  id: string,
  mutate: (file: LoanFile) => { file: Omit<LoanFile, "updatedAt">; result: R },
  autoStatus = true,
) {
  const todayDate = await today();
  return updateJson(await loanKey(id), loanFileSchema, notFound, (current) => {
    const { file, result } = mutate(current);
    return { next: materialize(file, todayDate, autoStatus), result };
  });
}

export async function updateLoanDetails(id: string, details: LoanDetails, status: "active" | "closed") {
  const loan = await updateLoan(id, (file) => ({ file: { ...file, details, status }, result: file }), false);
  // Lender names appear in linked expense descriptions; refresh them.
  const updated = await getLoanFresh(id);
  if (updated && updated.details.lender !== loan.details.lender) {
    await Promise.all(updated.payments.filter((p) => p.syncToExpenses).map((p) => syncExpense(updated, p, p.date)));
  }
}

/**
 * Deletes the loan file. Linked expense records stay unless `removeExpenses`,
 * since that money really was paid.
 */
export async function deleteLoan(id: string, removeExpenses: boolean) {
  const loan = await getLoanFresh(id);
  if (!loan) notFound();
  if (removeExpenses) {
    const linked = loan.payments.filter((p) => p.expenseTransactionId);
    await Promise.all(linked.map((p) => removeLinkedTransaction(p.expenseTransactionId!, p.date)));
    await recheckAlerts(linked.map((p) => periodFromDate(p.date)));
  }
  await getStorage().remove(await loanKey(id));
}

async function getLoanFresh(id: string) {
  return readJson(await loanKey(id), loanFileSchema);
}

/* ---------------- payments ---------------- */

export type PaymentInput = Pick<LoanPayment, "installmentNo" | "date" | "amount" | "note" | "syncToExpenses">;

const expenseIdFor = (loanId: string, paymentId: string) => `loanpay-${loanId}-${paymentId}`;

export async function addPayment(loanId: string, input: PaymentInput) {
  const paymentId = randomUUID();
  const now = new Date().toISOString();
  const payment: LoanPayment = {
    id: paymentId,
    ...input,
    expenseTransactionId: input.syncToExpenses ? expenseIdFor(loanId, paymentId) : null,
    interestPart: 0, principalPart: 0, unappliedPart: 0,
    createdAt: now, updatedAt: now,
  };
  await updateLoan(loanId, (file) => ({ file: { ...file, payments: [...file.payments, payment] }, result: null }));
  return { paymentId, ...(await finishPaymentChange(loanId, paymentId, null)) };
}

export async function updatePayment(loanId: string, paymentId: string, input: PaymentInput) {
  const previous = await updateLoan(loanId, (file) => {
    const index = file.payments.findIndex((p) => p.id === paymentId);
    if (index === -1) throw new Error("Payment not found.");
    const old = file.payments[index];
    const payments = [...file.payments];
    payments[index] = {
      ...old,
      ...input,
      expenseTransactionId: input.syncToExpenses ? expenseIdFor(loanId, paymentId) : null,
      updatedAt: new Date().toISOString(),
    };
    return { file: { ...file, payments }, result: old };
  });
  return finishPaymentChange(loanId, paymentId, previous);
}

export async function deletePayment(loanId: string, paymentId: string) {
  const removed = await updateLoan(loanId, (file) => {
    const old = file.payments.find((p) => p.id === paymentId);
    if (!old) throw new Error("Payment not found.");
    return { file: { ...file, payments: file.payments.filter((p) => p.id !== paymentId) }, result: old };
  });
  if (removed.expenseTransactionId) {
    await removeLinkedTransaction(removed.expenseTransactionId, removed.date);
    await recheckAlerts([periodFromDate(removed.date)]);
  }
}

/** After a payment is saved: create/update/remove its expense mirror, then re-check balances. */
async function finishPaymentChange(loanId: string, paymentId: string, previous: LoanPayment | null) {
  const loan = await getLoanFresh(loanId);
  const payment = loan?.payments.find((p) => p.id === paymentId);
  if (!loan || !payment) return { expense: "none" as const };

  const periods: Period[] = [periodFromDate(payment.date)];
  if (previous) periods.push(periodFromDate(previous.date));

  let expense: "synced" | "removed" | "none" | "no-category" | "failed" = "none";
  try {
    if (payment.syncToExpenses) {
      expense = await syncExpense(loan, payment, previous?.expenseTransactionId ? previous.date : null);
    } else if (previous?.expenseTransactionId) {
      await removeLinkedTransaction(previous.expenseTransactionId, previous.date);
      expense = "removed";
    }
  } catch (error) {
    // The payment itself is saved; saving it again retries the expense link.
    console.error("[loans] expense sync failed", error);
    expense = "failed";
  }
  await recheckAlerts(periods);
  return { expense };
}

async function findLoanCategory() {
  const categories = await getCategories();
  return (
    categories.find((c) => c.id === "loan-interest" && c.type === "expense") ??
    categories.find((c) => c.type === "expense" && /loan/i.test(c.name)) ??
    null
  );
}

async function syncExpense(loan: LoanFile, payment: LoanPayment, previousDate: string | null) {
  const category = await findLoanCategory();
  if (!category) return "no-category" as const;
  const label = loan.details.name ? `${loan.details.lender} (${loan.details.name})` : loan.details.lender;
  await upsertLinkedTransaction(
    {
      id: expenseIdFor(loan.id, payment.id),
      type: "expense",
      amount: payment.amount,
      categoryId: category.id,
      categoryName: category.name,
      description: `Loan payment · ${label} · installment #${payment.installmentNo}${payment.note ? ` · ${payment.note}` : ""}`.slice(0, 500),
      date: payment.date,
      source: { kind: "loan-payment", loanId: loan.id, paymentId: payment.id },
    },
    previousDate,
  );
  return "synced" as const;
}

async function recheckAlerts(periods: Period[]) {
  const unique = [...new Map(periods.map((p) => [`${p.year}-${p.month}`, p])).values()];
  await Promise.all(unique.map((p) => checkNegativeBalance(p).catch((e) => console.error("[loans] alert check failed", e))));
}

export { findLoanCategory };
