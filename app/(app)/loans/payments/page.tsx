import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, MonthNav, PageHeader, PageSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { resolveMonth } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { findLoanCategory, listLoans } from "@/lib/loans/repo";
import { monthKey, monthLabel } from "@/lib/period";
import { addPaymentAction } from "../actions";
import { QuickPayForm } from "../forms";
import { InstallmentBadge, LoanNotice, loanLabel, MiniTile } from "../ui";

export const metadata: Metadata = { title: "Monthly Payments" };

export default function MonthlyPaymentsPage(props: PageProps<"/loans/payments">) {
  return (
    <Suspense fallback={<><PageHeader title="Monthly Payments" /><PageSkeleton tiles={3} /></>}>
      <MonthlyPayments searchParams={props.searchParams} />
    </Suspense>
  );
}

async function MonthlyPayments({ searchParams }: { searchParams: PageProps<"/loans/payments">["searchParams"] }) {
  await requireUser();
  const [{ period, today, params, settings }, loans, category] = await Promise.all([resolveMonth(searchParams), listLoans(), findLoanCategory()]);
  const currency = settings.currency;
  const m = (n: number) => formatMoney(n, currency);
  const mk = monthKey(period);
  const back = `/loans/payments?month=${mk}`;

  // Installments falling due this month, scheduled vs actually paid.
  const due = loans.flatMap((loan) =>
    loan.ledger.filter((r) => r.dueDate.startsWith(mk)).map((row) => ({ loan, row })),
  );
  // Payments actually made this month (by payment date), whichever installment they were for.
  const made = loans.flatMap((loan) => loan.payments.filter((p) => p.date.startsWith(mk)).map((p) => ({ loan, p })))
    .sort((a, b) => a.p.date.localeCompare(b.p.date));

  const scheduled = due.reduce((s, d) => s + d.row.scheduled, 0);
  const paidAgainst = due.reduce((s, d) => s + d.row.paid, 0);
  const paidInMonth = made.reduce((s, d) => s + d.p.amount, 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;

  return (
    <>
      <PageHeader
        title="Monthly Payments"
        description={`${monthLabel(period)} · scheduled installments vs actual payments`}
        actions={<MonthNav period={period} basePath="/loans/payments" />}
      />
      <LoanNotice params={params} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <MiniTile label="Scheduled this month" value={m(r2(scheduled))} hint={`${due.length} installment${due.length === 1 ? "" : "s"} (incl. carried-over amounts)`} />
        <MiniTile label="Paid against them" value={m(r2(paidAgainst))} tone={paidAgainst + 0.005 >= scheduled ? "positive" : "neutral"} hint={paidAgainst + 0.005 >= scheduled && scheduled > 0 ? "✓ Fully paid" : scheduled > 0 ? `${m(r2(Math.max(0, scheduled - paidAgainst)))} still to pay` : undefined} />
        <MiniTile label="Paid during this month" value={m(r2(paidInMonth))} hint="By payment date, any installment" />
      </div>

      <section className="card mb-6">
        <header className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Installments due in {monthLabel(period)}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Record a full, partial or extra payment. {category ? <>Each payment is also added to your expenses under <strong>{category.name}</strong>.</> : "No Loan & Interest category exists, so payments are not added to expenses."}
          </p>
        </header>
        {due.length === 0 ? (
          <div className="p-5"><EmptyState title="No installments due this month">{loans.length === 0 && <Link href="/loans/new" className="text-emerald-700 underline">Add a loan</Link>}</EmptyState></div>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Loan</th>
                  <th>Due</th>
                  <th className="text-right">Scheduled</th>
                  <th className="text-right">Paid</th>
                  <th>Status</th>
                  <th className="text-right">Record payment</th>
                </tr>
              </thead>
              <tbody>
                {due.map(({ loan, row }) => {
                  const remaining = row.projected ? row.scheduled : row.shortfall;
                  const canPay = loan.effectiveStatus === "active" && remaining > 0;
                  return (
                    <tr key={`${loan.id}-${row.no}`}>
                      <td>
                        <Link href={`/loans/${loan.id}`} className="font-medium text-slate-900 hover:underline">{loanLabel(loan)}</Link>
                        <p className="text-xs text-slate-500">Installment #{row.no}</p>
                      </td>
                      <td className="whitespace-nowrap">{formatDate(row.dueDate)}</td>
                      <td className="text-right tabular-nums">{m(row.scheduled)}</td>
                      <td className="text-right tabular-nums font-medium">{row.projected ? m(0) : m(row.paid)}</td>
                      <td>
                        <InstallmentBadge row={row} today={today.date} />
                        {row.shortfall > 0 && <span className="ml-1.5 whitespace-nowrap text-xs text-red-700">short {m(row.shortfall)}</span>}
                      </td>
                      <td className="min-w-72">
                        {canPay ? (
                          <QuickPayForm
                            key={`${row.no}-${loan.payments.length}`}
                            action={addPaymentAction.bind(null, loan.id, back)}
                            installmentNo={row.no}
                            amount={remaining}
                            date={today.date.startsWith(mk) ? today.date : row.dueDate}
                            sync={!!category}
                            label={`${loanLabel(loan)} installment ${row.no}`}
                          />
                        ) : (
                          <p className="text-right text-xs text-slate-400">{loan.effectiveStatus !== "active" ? "Loan closed" : "Nothing left to pay"}</p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <header className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Payments made in {monthLabel(period)}</h2>
        </header>
        {made.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No loan payments recorded with a date in this month.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Loan</th>
                  <th className="text-right">Installment</th>
                  <th className="text-right">Amount</th>
                  <th className="text-right">Interest</th>
                  <th className="text-right">Principal</th>
                  <th>Expense</th>
                </tr>
              </thead>
              <tbody>
                {made.map(({ loan, p }) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap">{formatDate(p.date)}</td>
                    <td><Link href={`/loans/${loan.id}/payments/${p.id}`} className="hover:underline">{loanLabel(loan)}</Link></td>
                    <td className="text-right tabular-nums">#{p.installmentNo}</td>
                    <td className="text-right tabular-nums font-medium">{m(p.amount)}</td>
                    <td className="text-right tabular-nums">{m(p.interestPart)}</td>
                    <td className="text-right tabular-nums">{m(p.principalPart)}</td>
                    <td className="whitespace-nowrap text-xs">{p.expenseTransactionId ? <span className="text-emerald-700">✓ Recorded</span> : <span className="text-slate-400">Not added</span>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={3}>Total</td>
                  <td className="text-right tabular-nums">{m(r2(paidInMonth))}</td>
                  <td className="text-right tabular-nums">{m(r2(made.reduce((s, d) => s + d.p.interestPart, 0)))}</td>
                  <td className="text-right tabular-nums">{m(r2(made.reduce((s, d) => s + d.p.principalPart, 0)))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
