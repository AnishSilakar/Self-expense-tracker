import { z } from "zod";
import { ISO_DATE } from "../schemas";

const money = z.number().finite().nonnegative().max(1_000_000_000_000);

export const LOAN_ID = /^loan_\d{3,}$/;

export const loanDetailsSchema = z.object({
  /** bank or lender name */
  lender: z.string().trim().min(1).max(80),
  /** optional label, e.g. "Home loan" */
  name: z.string().trim().max(80),
  principal: money.refine((n) => n > 0, "Principal must be greater than zero"),
  annualRate: z.number().finite().min(0).max(100),
  startDate: z.string().regex(ISO_DATE),
  durationMonths: z.number().int().min(1).max(600),
  method: z.enum(["reducing_monthly", "reducing_daily", "flat"]),
  /** the bank's EMI if entered; null = calculated */
  emi: money.nullable(),
  notes: z.string().trim().max(500),
});
export type LoanDetails = z.infer<typeof loanDetailsSchema>;

export const loanPaymentSchema = z.object({
  id: z.string().min(1),
  installmentNo: z.number().int().min(1),
  date: z.string().regex(ISO_DATE),
  amount: money.refine((n) => n > 0, "Amount must be greater than zero"),
  note: z.string().trim().max(300),
  /** mirror this payment as an expense in the Loan & Interest category */
  syncToExpenses: z.boolean(),
  /** id of the linked expense record, when synced */
  expenseTransactionId: z.string().nullable(),
  // Allocation, recalculated on every save:
  interestPart: money,
  principalPart: money,
  unappliedPart: money,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LoanPayment = z.infer<typeof loanPaymentSchema>;

const row = z.record(z.string(), z.unknown());

/** One file per loan: loans/loan_001.json */
export const loanFileSchema = z.object({
  version: z.literal(1),
  id: z.string().regex(LOAN_ID),
  details: loanDetailsSchema,
  status: z.enum(["active", "closed"]),
  /** EMI calculation at origination (all installments paid on time) */
  calculation: z.object({
    method: z.string(),
    methodLabel: z.string(),
    emi: money,
    emiSource: z.enum(["calculated", "bank"]),
    monthlyRate: z.number(),
    installments: z.number().int(),
    totalInterest: money,
    totalPayable: money,
    assumptions: z.array(z.string()),
  }),
  /** original month-wise amortization schedule */
  schedule: z.array(row),
  /** installment ledger: scheduled vs actual, principal/interest paid, balances, status */
  installments: z.array(row),
  /** complete payment history */
  payments: z.array(loanPaymentSchema),
  /** totals as of the last save */
  summary: row,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LoanFile = z.infer<typeof loanFileSchema>;
