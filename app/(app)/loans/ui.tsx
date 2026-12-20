import Link from "next/link";
import type { ReactNode } from "react";
import { formatDate, formatMoney } from "@/lib/format";
import type { InstallmentStatus, LedgerRow } from "@/lib/loans/calc";
import type { LoanView } from "@/lib/loans/repo";

type Params = Record<string, string | string[] | undefined>;

export const loanLabel = (loan: Pick<LoanView, "details">) =>
  loan.details.name ? `${loan.details.lender} · ${loan.details.name}` : loan.details.lender;

export const durationLabel = (months: number) => {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts = [y ? `${y} yr${y === 1 ? "" : "s"}` : "", m ? `${m} mo` : ""].filter(Boolean);
  return `${parts.join(" ")} (${months} months)`;
};

/* ---------------- flash messages ---------------- */

const SAVED: Record<string, string> = {
  "loan-created": "Loan added. Its schedule has been calculated.",
  "loan-updated": "Loan updated. The schedule and balances were recalculated.",
  "loan-deleted": "Loan deleted.",
  "payment-created": "Payment recorded.",
  "payment-updated": "Payment updated.",
  "payment-deleted": "Payment deleted. Its linked expense record was removed.",
};

const EXPENSE: Record<string, { cls: string; text: string }> = {
  "no-category": { cls: "alert-warning", text: "The payment was saved, but no Loan & Interest expense category exists, so it was not added to your expenses. Create one under Categories, then save the payment again." },
  failed: { cls: "alert-warning", text: "The payment was saved, but adding it to your expenses failed. Open the payment and save it again to retry." },
  removed: { cls: "alert-success", text: "The linked expense record was removed because this payment is no longer added to expenses." },
};

export function LoanNotice({ params }: { params: Params }) {
  const saved = typeof params.saved === "string" ? SAVED[params.saved] : undefined;
  const expense = typeof params.expense === "string" ? EXPENSE[params.expense] : undefined;
  if (!saved && !expense) return null;
  return (
    <div className="no-print mb-5 space-y-2" role="status">
      {saved && <p className="alert-success">{saved}</p>}
      {expense && <p className={expense.cls}>{expense.text}</p>}
    </div>
  );
}

/* ---------------- status ---------------- */

const STATUS: Record<InstallmentStatus, { icon: string; text: string; cls: string }> = {
  paid: { icon: "✓", text: "Paid", cls: "bg-emerald-50 text-emerald-800 ring-emerald-600/20" },
  excess: { icon: "✓+", text: "Paid extra", cls: "bg-emerald-50 text-emerald-800 ring-emerald-600/20" },
  partial: { icon: "◐", text: "Partial", cls: "bg-amber-50 text-amber-900 ring-amber-600/25" },
  missed: { icon: "▲", text: "Missed", cls: "bg-red-50 text-red-800 ring-red-600/20" },
  pending: { icon: "●", text: "Due", cls: "bg-blue-50 text-blue-800 ring-blue-600/20" },
  upcoming: { icon: "○", text: "Upcoming", cls: "bg-slate-50 text-slate-600 ring-slate-500/20" },
};

export function InstallmentBadge({ row, today }: { row: Pick<LedgerRow, "status" | "dueDate">; today: string }) {
  // An upcoming installment whose due date has arrived is due now.
  const status = row.status === "upcoming" && row.dueDate <= today ? "pending" : row.status;
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${s.cls}`}>
      <span aria-hidden>{s.icon}</span>{s.text}
    </span>
  );
}

export function LoanStatusBadge({ loan }: { loan: Pick<LoanView, "effectiveStatus" | "live"> }) {
  if (loan.effectiveStatus === "repaid")
    return <Pill cls="bg-emerald-50 text-emerald-800 ring-emerald-600/20" icon="✓">Repaid</Pill>;
  if (loan.effectiveStatus === "closed") return <Pill cls="bg-slate-100 text-slate-700 ring-slate-500/20" icon="■">Closed</Pill>;
  if (loan.live.overdueAmount > 0) return <Pill cls="bg-red-50 text-red-800 ring-red-600/20" icon="▲">Overdue</Pill>;
  return <Pill cls="bg-blue-50 text-blue-800 ring-blue-600/20" icon="●">Active</Pill>;
}

function Pill({ cls, icon, children }: { cls: string; icon: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${cls}`}>
      <span aria-hidden>{icon}</span>{children}
    </span>
  );
}

/** Repayment progress (principal repaid ÷ principal). */
export function Progress({ percent, label }: { percent: number; label?: string }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="flex min-w-28 items-center gap-2">
      <div
        className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"
        role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)}
        aria-label={label ?? "Principal repaid"}
      >
        <div className="h-full rounded-full bg-[#257de0]" style={{ width: `${p}%` }} />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-slate-600">{p.toFixed(0)}%</span>
    </div>
  );
}

/** Principal vs interest split of a total, as one segmented bar with a legend. */
export function SplitBar({ principal, interest, currency }: { principal: number; interest: number; currency: string }) {
  const total = principal + interest;
  const pp = total > 0 ? (principal / total) * 100 : 0;
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded" role="img" aria-label={`Principal ${pp.toFixed(1)}%, interest ${(100 - pp).toFixed(1)}%`}>
        <div className="h-full rounded-l bg-[#257de0]" style={{ width: `${pp}%` }} title={`Principal ${formatMoney(principal, currency)}`} />
        <div className="h-full flex-1 rounded-r bg-[#f47230]" title={`Interest ${formatMoney(interest, currency)}`} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#257de0]" aria-hidden />Principal {formatMoney(principal, currency)} ({pp.toFixed(1)}%)</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#f47230]" aria-hidden />Interest {formatMoney(interest, currency)} ({(100 - pp).toFixed(1)}%)</span>
      </div>
    </div>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-900 tabular-nums">{children}</dd>
    </div>
  );
}

export function MiniTile({ label, value, hint, tone = "neutral" }: { label: string; value: string; hint?: ReactNode; tone?: "neutral" | "negative" | "positive" }) {
  const color = tone === "negative" ? "text-red-700" : tone === "positive" ? "text-emerald-700" : "text-slate-900";
  return (
    <div className="card min-w-0 px-4 py-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-lg font-semibold tabular-nums ${color}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Assumptions({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
      {items.map((a) => <li key={a}>{a}</li>)}
    </ul>
  );
}

/* ---------------- tables ---------------- */

type ScheduleRow = { no: number; dueDate: string; openingBalance: number; payment: number; interest: number; principal: number; closingBalance: number };

/** Month-wise amortization: payment, interest, principal and the balance after each payment. */
export function ScheduleTable({ rows, currency, caption }: { rows: ScheduleRow[]; currency: string; caption: string }) {
  const totals = rows.reduce((t, r) => ({ payment: t.payment + r.payment, interest: t.interest + r.interest, principal: t.principal + r.principal }), { payment: 0, interest: 0, principal: 0 });
  const m = (n: number) => formatMoney(Math.round(n * 100) / 100, currency);
  return (
    <div className="relative overflow-x-auto">
      <table className="table-base">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th className="text-right">#</th>
            <th>Due date</th>
            <th className="text-right">Opening balance</th>
            <th className="text-right">Payment</th>
            <th className="text-right">Interest</th>
            <th className="text-right">Principal</th>
            <th className="text-right">Balance after</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.no}>
              <td className="text-right tabular-nums text-slate-500">{r.no}</td>
              <td className="whitespace-nowrap">{formatDate(r.dueDate)}</td>
              <td className="text-right tabular-nums">{m(r.openingBalance)}</td>
              <td className="text-right tabular-nums font-medium">{m(r.payment)}</td>
              <td className="text-right tabular-nums text-orange-800">{m(r.interest)}</td>
              <td className="text-right tabular-nums text-blue-800">{m(r.principal)}</td>
              <td className="text-right tabular-nums">{m(r.closingBalance)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td colSpan={3}>Total ({rows.length} installments)</td>
            <td className="text-right tabular-nums">{m(totals.payment)}</td>
            <td className="text-right tabular-nums">{m(totals.interest)}</td>
            <td className="text-right tabular-nums">{m(totals.principal)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Installment ledger: scheduled vs actually paid, with status and running balance. */
export function LedgerTable({ loan, today, currency, payHref }: { loan: LoanView; today: string; currency: string; payHref?: (no: number) => string }) {
  const m = (n: number) => formatMoney(n, currency);
  return (
    <div className="relative overflow-x-auto">
      <table className="table-base">
        <caption className="sr-only">Installment ledger for {loanLabel(loan)}</caption>
        <thead>
          <tr>
            <th className="text-right">#</th>
            <th>Due date</th>
            <th className="text-right">Scheduled</th>
            <th className="text-right">Paid</th>
            <th className="text-right">Interest</th>
            <th className="text-right">Principal</th>
            <th className="text-right">Balance after</th>
            <th>Status</th>
            {payHref && <th><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {loan.ledger.map((r) => (
            <tr key={r.no} className={r.projected ? "text-slate-500" : undefined}>
              <td className="text-right tabular-nums">{r.no}</td>
              <td className="whitespace-nowrap">{formatDate(r.dueDate)}</td>
              <td className="text-right tabular-nums">{m(r.scheduled)}</td>
              <td className="text-right tabular-nums font-medium">{r.projected ? "—" : m(r.paid)}</td>
              <td className="text-right tabular-nums">{m(r.interestPaid)}</td>
              <td className="text-right tabular-nums">{m(r.principalPaid)}</td>
              <td className="text-right tabular-nums">{m(r.closingBalance)}</td>
              <td>
                <InstallmentBadge row={r} today={today} />
                {r.shortfall > 0 && <span className="ml-1.5 whitespace-nowrap text-xs text-red-700">short {m(r.shortfall)}</span>}
              </td>
              {payHref && (
                <td className="text-right">
                  {(r.status !== "paid" && r.status !== "excess") && loan.effectiveStatus === "active" && (
                    <Link href={payHref(r.no)} className="text-xs font-medium text-emerald-700 hover:underline">Pay</Link>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-4 py-3 text-xs text-slate-500">Grey rows are projected: they assume each remaining installment is paid in full on time.</p>
    </div>
  );
}

export function LoanPicker({ loans, current, basePath, extra }: { loans: LoanView[]; current: string; basePath: string; extra?: ReactNode }) {
  return (
    <form action={basePath} className="no-print flex flex-wrap items-end gap-2">
      <div>
        <label htmlFor="loan" className="label text-xs">Loan</label>
        <select id="loan" name="loan" defaultValue={current} className="input min-w-56">
          {basePath === "/loans/history" && <option value="">All loans</option>}
          {loans.map((l) => <option key={l.id} value={l.id}>{l.id.replace("loan_", "#")} · {loanLabel(l)}</option>)}
        </select>
      </div>
      {extra}
      <button type="submit" className="btn-secondary">Show</button>
    </form>
  );
}

/** Installments a payment can be recorded against, with the amount still due on each. */
export function installmentOptions(loan: LoanView, currency: string, includeNo?: number) {
  return loan.ledger
    .filter((r) => r.projected || r.shortfall > 0 || r.no === includeNo || r.status === "pending" || r.paid > 0)
    .map((r) => {
      const due = r.projected ? r.scheduled : r.shortfall;
      const state = r.projected ? formatMoney(due, currency)
        : r.shortfall > 0 ? `${formatMoney(r.shortfall, currency)} due`
        : "paid";
      return { no: r.no, dueDate: r.dueDate, due, label: `#${r.no} · ${formatDate(r.dueDate)} · ${state}` };
    });
}
