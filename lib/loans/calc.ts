/**
 * Loan calculations. Pure functions with no server dependencies, so the same
 * code produces the authoritative numbers on the server and live previews in
 * the browser.
 *
 * Decimal safety: every amount is handled as an integer number of paisa
 * (1 NPR = 100 paisa) and rounded half-up to the paisa at each step, the way a
 * bank statement is. Amounts are converted to rupees only at the edges.
 */

export type InterestMethod = "reducing_monthly" | "reducing_daily" | "flat";

export const INTEREST_METHODS: InterestMethod[] = ["reducing_monthly", "reducing_daily", "flat"];

export const METHOD_LABELS: Record<InterestMethod, string> = {
  reducing_monthly: "Reducing balance (monthly rest)",
  reducing_daily: "Reducing balance (daily, actual/365)",
  flat: "Flat interest",
};

export const METHOD_ASSUMPTIONS: Record<InterestMethod, string[]> = {
  reducing_monthly: [
    "Nepal bank-style EMI on a reducing balance.",
    "Each month's interest = outstanding principal × annual rate ÷ 12.",
    "EMI = P × r × (1 + r)ⁿ ÷ ((1 + r)ⁿ − 1), with r = annual rate ÷ 12, rounded to the paisa.",
    "The last installment is adjusted so the balance ends at exactly zero.",
  ],
  reducing_daily: [
    "Reducing balance with interest accrued on actual days (actual/365), as many Nepali banks charge.",
    "Each installment's interest = outstanding principal × annual rate × days since the previous due date ÷ 365.",
    "EMI uses the same formula as the monthly method; months with more days carry slightly more interest, so the last installment absorbs the difference.",
  ],
  flat: [
    "Flat interest, for comparison: interest is charged on the ORIGINAL principal for the whole term.",
    "Monthly interest = principal × annual rate ÷ 12, every month.",
    "Installment = (principal + total interest) ÷ number of months.",
    "The effective cost is much higher than a reducing-balance loan at the same quoted rate.",
  ],
};

export const LEDGER_ASSUMPTIONS = [
  "Installments fall due monthly on the same day of the month as the start date (or the month's last day if shorter), starting one month after the start date.",
  "A payment pays the interest due first, then principal.",
  "A missed or short payment is carried to the next installment and shown as overdue. No penal interest is added.",
  "An excess payment reduces principal (early repayment). The EMI stays the same, so the loan finishes earlier.",
];

export type LoanTerms = {
  /** NPR */
  principal: number;
  /** % per year */
  annualRate: number;
  /** YYYY-MM-DD, disbursement / start date */
  startDate: string;
  durationMonths: number;
  method: InterestMethod;
  /** NPR; the bank's actual EMI if known. Calculated when omitted. */
  emi?: number | null;
};

export type LedgerPayment = { id: string; installmentNo: number; date: string; amount: number; createdAt?: string };

export type InstallmentStatus = "paid" | "partial" | "excess" | "missed" | "pending" | "upcoming";

export type LedgerRow = {
  no: number;
  dueDate: string;
  openingBalance: number;
  /** interest accrued this period */
  interest: number;
  /** amount due this installment, including any shortfall carried from earlier ones */
  scheduled: number;
  /** actual amount paid against this installment (0 for projected rows) */
  paid: number;
  interestPaid: number;
  principalPaid: number;
  closingBalance: number;
  /** unpaid part of `scheduled` (actual rows only) */
  shortfall: number;
  status: InstallmentStatus;
  /** true = not yet paid; amounts assume the scheduled amount will be paid */
  projected: boolean;
};

export type Allocation = { interest: number; principal: number; unapplied: number };

export type LedgerSummary = {
  emi: number;
  monthlyRate: number;
  totalPaid: number;
  principalPaid: number;
  interestPaid: number;
  outstandingPrincipal: number;
  /** unpaid interest so far + projected interest until the loan is repaid */
  remainingInterest: number;
  remainingPayable: number;
  overdueAmount: number;
  overdueInstallments: number;
  paidInstallments: number;
  partialInstallments: number;
  missedInstallments: number;
  /** payments beyond what the loan required (refund due) */
  unappliedAmount: number;
  nextDue: { no: number; dueDate: string; amount: number } | null;
  /** due date of the final installment, as currently projected */
  projectedEndDate: string | null;
  progressPercent: number;
  isRepaid: boolean;
  /** EMI never covers the interest: the loan would never be repaid */
  neverRepays: boolean;
};

/* ---------------- money ---------------- */

export const toPaisa = (rupees: number) => Math.round(rupees * 100);
export const toRupees = (paisa: number) => paisa / 100;
/** round half-up to an integer number of paisa */
const roundPaisa = (value: number) => Math.round(value + Number.EPSILON * Math.sign(value));

/* ---------------- dates ---------------- */

function parse(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m, d };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** start date + `months` months, clamped to the end of shorter months */
export function addMonths(date: string, months: number): string {
  const { y, m, d } = parse(date);
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, dim))}`;
}

export function daysBetween(a: string, b: string) {
  const pa = parse(a);
  const pb = parse(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

export const dueDateFor = (startDate: string, installmentNo: number) => addMonths(startDate, installmentNo);

/* ---------------- EMI ---------------- */

/** EMI in paisa. */
export function calculateEmiPaisa(terms: Pick<LoanTerms, "principal" | "annualRate" | "durationMonths" | "method">): number {
  const P = toPaisa(terms.principal);
  const n = terms.durationMonths;
  if (n <= 0 || P <= 0) return 0;
  if (terms.method === "flat") {
    const totalInterest = roundPaisa((P * terms.annualRate * n) / 1200);
    return roundPaisa((P + totalInterest) / n);
  }
  const r = terms.annualRate / 1200;
  if (r === 0) return Math.ceil(P / n);
  const growth = Math.pow(1 + r, n);
  return roundPaisa((P * r * growth) / (growth - 1));
}

function interestFor(method: InterestMethod, balance: number, annualRate: number, days: number, flatMonthly: number) {
  if (balance <= 0) return 0;
  if (method === "flat") return flatMonthly;
  if (method === "reducing_daily") return roundPaisa((balance * annualRate * days) / 36500);
  return roundPaisa((balance * annualRate) / 1200);
}

/* ---------------- ledger ---------------- */

/**
 * Builds the installment ledger: actual rows (installments with payments, or
 * whose due date has passed) followed by projected rows that assume the
 * scheduled amount is paid until the loan is repaid.
 *
 * With no payments and a `today` before the first due date, this is the
 * original amortization schedule.
 */
export function buildLedger(terms: LoanTerms, payments: LedgerPayment[], today: string) {
  const P = toPaisa(terms.principal);
  const n = terms.durationMonths;
  const emi = terms.emi && terms.emi > 0 ? toPaisa(terms.emi) : calculateEmiPaisa(terms);
  const flatMonthly = terms.method === "flat" ? roundPaisa((P * terms.annualRate) / 1200) : 0;

  const byInstallment = new Map<number, LedgerPayment[]>();
  for (const p of payments) {
    const list = byInstallment.get(p.installmentNo) ?? [];
    list.push(p);
    byInstallment.set(p.installmentNo, list);
  }
  for (const list of byInstallment.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  }
  const maxPaidNo = payments.reduce((m, p) => Math.max(m, p.installmentNo), 0);

  const rows: LedgerRow[] = [];
  const allocations = new Map<string, Allocation>();
  let balance = P;
  let interestArrears = 0;
  let carry = 0;
  let neverRepays = false;
  // State after the last actual row and after the last row already due.
  let actualEnd = { balance: P, arrears: 0 };
  let overdue = { carry: 0, installments: 0 };
  let runningOverdueCount = 0;

  const maxRows = n + 600;
  for (let i = 1; i <= maxRows; i++) {
    if (balance <= 0 && interestArrears <= 0 && i > maxPaidNo) break;

    const dueDate = dueDateFor(terms.startDate, i);
    const previous = i === 1 ? terms.startDate : dueDateFor(terms.startDate, i - 1);
    const isActual = i <= maxPaidNo || dueDate < today;

    const opening = balance;
    const interest = interestFor(terms.method, balance, terms.annualRate, daysBetween(previous, dueDate), flatMonthly);
    const interestDue = interestArrears + interest;
    const owed = balance + interestDue;
    const scheduled = Math.min(emi + carry, owed);

    let paid = 0;
    let interestPaid = 0;
    let principalPaid = 0;
    let status: InstallmentStatus;
    let shortfall = 0;

    if (isActual) {
      for (const p of byInstallment.get(i) ?? []) {
        const amount = toPaisa(p.amount);
        paid += amount;
        const toInterest = Math.min(amount, interestDue - interestPaid);
        const rest = amount - toInterest;
        const toPrincipal = Math.min(rest, balance - principalPaid);
        interestPaid += toInterest;
        principalPaid += toPrincipal;
        allocations.set(p.id, { interest: toInterest, principal: toPrincipal, unapplied: rest - toPrincipal });
      }
      shortfall = Math.max(0, scheduled - paid);
      status =
        paid === 0 ? (dueDate < today ? "missed" : "pending")
        : paid < scheduled ? "partial"
        : paid > scheduled ? "excess"
        : "paid";
      carry = shortfall;
      if (dueDate < today) {
        runningOverdueCount = shortfall > 0 ? runningOverdueCount + 1 : 0;
        overdue = { carry: shortfall, installments: shortfall > 0 ? runningOverdueCount : 0 };
      }
    } else {
      interestPaid = Math.min(scheduled, interestDue);
      principalPaid = Math.min(scheduled - interestPaid, balance);
      status = "upcoming";
      carry = 0;
      if (principalPaid <= 0 && balance > 0) {
        neverRepays = true;
      }
    }

    interestArrears = interestDue - interestPaid;
    balance -= principalPaid;

    rows.push({
      no: i, dueDate,
      openingBalance: toRupees(opening),
      interest: toRupees(interest),
      scheduled: toRupees(scheduled),
      paid: toRupees(paid),
      interestPaid: toRupees(interestPaid),
      principalPaid: toRupees(principalPaid),
      closingBalance: toRupees(balance),
      shortfall: toRupees(shortfall),
      status,
      projected: !isActual,
    });

    if (isActual) actualEnd = { balance, arrears: interestArrears };
    if (neverRepays) break;
  }

  /* ---- summary ---- */
  const actual = rows.filter((r) => !r.projected);
  const projected = rows.filter((r) => r.projected);
  const sumP = (list: LedgerRow[], key: "interestPaid" | "principalPaid") => list.reduce((s, r) => s + toPaisa(r[key]), 0);

  const totalPaid = payments.reduce((s, p) => s + toPaisa(p.amount), 0);
  const principalPaidTotal = sumP(actual, "principalPaid");
  const interestPaidTotal = sumP(actual, "interestPaid");
  const unapplied = [...allocations.values()].reduce((s, a) => s + a.unapplied, 0);
  const remainingInterest = projected.length ? sumP(projected, "interestPaid") + interestArrears : actualEnd.arrears;
  const next = rows.find((r) => r.dueDate >= today && (r.projected || r.shortfall > 0));

  const summary: LedgerSummary = {
    emi: toRupees(emi),
    monthlyRate: terms.method === "reducing_daily" ? terms.annualRate / 36500 : terms.annualRate / 1200,
    totalPaid: toRupees(totalPaid),
    principalPaid: toRupees(principalPaidTotal),
    interestPaid: toRupees(interestPaidTotal),
    outstandingPrincipal: toRupees(actualEnd.balance),
    remainingInterest: toRupees(remainingInterest),
    remainingPayable: toRupees(actualEnd.balance + remainingInterest),
    overdueAmount: toRupees(overdue.carry),
    overdueInstallments: overdue.installments,
    paidInstallments: actual.filter((r) => r.status === "paid" || r.status === "excess").length,
    partialInstallments: actual.filter((r) => r.status === "partial").length,
    missedInstallments: actual.filter((r) => r.status === "missed").length,
    unappliedAmount: toRupees(unapplied),
    nextDue: next ? { no: next.no, dueDate: next.dueDate, amount: next.projected ? next.scheduled : next.shortfall } : null,
    projectedEndDate: rows.length ? rows[rows.length - 1].dueDate : null,
    progressPercent: P > 0 ? Math.min(100, (principalPaidTotal / P) * 100) : 0,
    isRepaid: actualEnd.balance <= 0 && actualEnd.arrears <= 0 && actual.length > 0,
    neverRepays,
  };

  return {
    rows,
    summary,
    allocations: Object.fromEntries(
      [...allocations].map(([id, a]) => [id, { interest: toRupees(a.interest), principal: toRupees(a.principal), unapplied: toRupees(a.unapplied) }]),
    ),
  };
}

/** Original amortization schedule: every installment paid on time, in full. */
export function amortize(terms: LoanTerms) {
  const { rows, summary } = buildLedger(terms, [], "0000-01-01");
  const totalInterest = rows.reduce((s, r) => s + toPaisa(r.interestPaid), 0);
  return {
    method: terms.method,
    emi: summary.emi,
    monthlyRate: summary.monthlyRate,
    installments: rows.length,
    totalInterest: toRupees(totalInterest),
    totalPayable: toRupees(toPaisa(terms.principal) + totalInterest),
    neverRepays: summary.neverRepays,
    rows: rows.map((r) => ({
      no: r.no,
      dueDate: r.dueDate,
      openingBalance: r.openingBalance,
      payment: r.scheduled,
      interest: r.interestPaid,
      principal: r.principalPaid,
      closingBalance: r.closingBalance,
    })),
  };
}

/** Problems that make the terms unusable (EMI too small, etc.). */
export function validateTerms(terms: LoanTerms): string | null {
  if (terms.method === "flat") return null;
  const P = toPaisa(terms.principal);
  const emi = terms.emi && terms.emi > 0 ? toPaisa(terms.emi) : calculateEmiPaisa(terms);
  const firstInterest = interestFor(
    terms.method, P, terms.annualRate,
    daysBetween(terms.startDate, dueDateFor(terms.startDate, 1)), 0,
  );
  if (emi <= firstInterest) {
    return `The EMI (NPR ${toRupees(emi).toLocaleString("en-IN")}) does not even cover the first month's interest (NPR ${toRupees(firstInterest).toLocaleString("en-IN")}), so the loan would never be repaid.`;
  }
  return null;
}
