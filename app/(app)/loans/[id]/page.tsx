import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Card, PageHeader, PageSkeleton } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { findLoanCategory, getLoan } from "@/lib/loans/repo";
import { addPaymentAction, deletePaymentAction } from "../actions";
import { PaymentForm } from "../forms";
import { loanContext } from "../load";
import {
  Assumptions, durationLabel, Fact, installmentOptions, LedgerTable, LoanNotice, LoanStatusBadge, loanLabel, MiniTile, Progress, SplitBar,
} from "../ui";

export const metadata: Metadata = { title: "Loan details" };

export default function LoanPage(props: PageProps<"/loans/[id]">) {
  return (
    <Suspense fallback={<><PageHeader title="Loan" /><PageSkeleton /></>}>
      <LoanDetail params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LoanDetail({ params, searchParams }: { params: PageProps<"/loans/[id]">["params"]; searchParams: PageProps<"/loans/[id]">["searchParams"] }) {
  const [{ currency, today }, { id }, query] = await Promise.all([loanContext(), params, searchParams]);
  const [loan, category] = await Promise.all([getLoan(id), findLoanCategory()]);
  if (!loan) notFound();

  const s = loan.live;
  const m = (n: number) => formatMoney(n, currency);
  const options = installmentOptions(loan, currency);
  const requested = Number(query.pay);
  const defaultNo = options.find((o) => o.no === requested)?.no ?? s.nextDue?.no ?? options.find((o) => o.due > 0)?.no ?? options[0]?.no;
  const defaultDue = options.find((o) => o.no === defaultNo)?.due ?? 0;
  const payments = [...loan.payments].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  return (
    <>
      <PageHeader
        title={loanLabel(loan)}
        description={<span className="inline-flex flex-wrap items-center gap-2">{loan.id} <LoanStatusBadge loan={loan} /></span>}
        actions={
          <>
            <Link href={`/loans/schedule?loan=${loan.id}`} className="btn-secondary">Amortization</Link>
            <Link href={`/loans/${loan.id}/edit`} className="btn-secondary">Edit loan</Link>
          </>
        }
      />
      <LoanNotice params={query} />

      {s.neverRepays && (
        <p className="alert-error mb-5">▲ At this EMI the loan is never repaid: each payment does not cover the month&apos;s interest. Edit the loan to correct the EMI.</p>
      )}
      {s.unappliedAmount > 0 && (
        <p className="alert-warning mb-5">● {m(s.unappliedAmount)} was paid beyond what the loan required. It is not applied to the loan; check with the bank for a refund or correct the payment.</p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MiniTile label="Outstanding principal" value={m(s.outstandingPrincipal)} />
        <MiniTile label="Remaining interest" value={m(s.remainingInterest)} hint="If paid on schedule from here" />
        <MiniTile label="Remaining payable" value={m(s.remainingPayable)} />
        <MiniTile
          label="Overdue"
          value={m(s.overdueAmount)}
          tone={s.overdueAmount > 0 ? "negative" : "positive"}
          hint={s.overdueAmount > 0 ? `▲ ${s.overdueInstallments} installment${s.overdueInstallments === 1 ? "" : "s"} behind` : "✓ Up to date"}
        />
        <MiniTile label="Total paid" value={m(s.totalPaid)} hint={`${m(s.principalPaid)} principal · ${m(s.interestPaid)} interest`} />
        <MiniTile label="Monthly EMI" value={m(s.emi)} hint={loan.calculation.emiSource === "bank" ? "As set by the bank" : "Calculated"} />
        <MiniTile label="Next due" value={s.nextDue ? m(s.nextDue.amount) : "—"} hint={s.nextDue ? `#${s.nextDue.no} on ${formatDate(s.nextDue.dueDate)}` : "Nothing due"} />
        <MiniTile
          label="Installments"
          value={`${s.paidInstallments} paid`}
          hint={`${s.partialInstallments} partial · ${s.missedInstallments} missed · ends ${s.projectedEndDate ? formatDate(s.projectedEndDate) : "—"}`}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card title="Loan details" className="xl:col-span-2">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Fact label="Bank / lender">{loan.details.lender}</Fact>
            <Fact label="Principal">{m(loan.details.principal)}</Fact>
            <Fact label="Interest rate">{loan.details.annualRate}% per year</Fact>
            <Fact label="Start date">{formatDate(loan.details.startDate)}</Fact>
            <Fact label="Duration">{durationLabel(loan.details.durationMonths)}</Fact>
            <Fact label="Method">{loan.calculation.methodLabel}</Fact>
            <Fact label="Original total interest">{m(loan.calculation.totalInterest)}</Fact>
            <Fact label="Original total payable">{m(loan.calculation.totalPayable)}</Fact>
            <Fact label="Calculated EMI">{m(loan.calculation.emiSource === "bank" ? s.emi : loan.calculation.emi)}</Fact>
          </dl>
          {loan.details.notes && <p className="mt-4 whitespace-pre-line text-sm text-slate-600">{loan.details.notes}</p>}
          <div className="mt-5">
            <p className="mb-1 text-xs text-slate-500">Principal repaid</p>
            <Progress percent={s.progressPercent} />
          </div>
          <div className="mt-5">
            <p className="mb-2 text-xs text-slate-500">Original cost of the loan</p>
            <SplitBar principal={loan.details.principal} interest={loan.calculation.totalInterest} currency={currency} />
          </div>
        </Card>

        <Card title="Record a payment" description={loan.effectiveStatus === "active" ? "Full, partial or extra payments are all accepted." : "This loan is closed."}>
          <div id="pay" className="scroll-mt-20">
            {loan.effectiveStatus === "active" && options.length > 0 ? (
              <PaymentForm
                key={`${defaultNo}-${loan.payments.length}`}
                action={addPaymentAction.bind(null, loan.id, `/loans/${loan.id}`)}
                options={options}
                mode="create"
                currency={currency}
                categoryName={category?.name ?? null}
                defaults={{ installmentNo: String(defaultNo ?? ""), date: today, amount: defaultDue > 0 ? String(defaultDue) : "", note: "", syncToExpenses: !!category }}
              />
            ) : (
              <p className="text-sm text-slate-500">
                {loan.effectiveStatus === "repaid" ? "✓ Fully repaid. No more payments are due." : "Reopen the loan (Edit loan → Status) to record payments."}
              </p>
            )}
          </div>
        </Card>
      </div>

      <div id="payments" className="mt-6 scroll-mt-20">
        <Card title="Payment history" description={`${loan.payments.length} payment${loan.payments.length === 1 ? "" : "s"} · interest is paid first, then principal`}>
          {payments.length === 0 ? (
            <p className="text-sm text-slate-500">No payments recorded yet.</p>
          ) : (
            <div className="relative -m-5 overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="text-right">Installment</th>
                    <th className="text-right">Amount</th>
                    <th className="text-right">Interest</th>
                    <th className="text-right">Principal</th>
                    <th>Expense</th>
                    <th>Note</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap">{formatDate(p.date)}</td>
                      <td className="text-right tabular-nums">#{p.installmentNo}</td>
                      <td className="text-right tabular-nums font-medium">{m(p.amount)}</td>
                      <td className="text-right tabular-nums">{m(p.interestPart)}</td>
                      <td className="text-right tabular-nums">
                        {m(p.principalPart)}
                        {p.unappliedPart > 0 && <span className="block text-xs text-amber-800">+{m(p.unappliedPart)} unapplied</span>}
                      </td>
                      <td className="whitespace-nowrap text-xs">{p.expenseTransactionId ? <span className="text-emerald-700">✓ Recorded</span> : <span className="text-slate-400">Not added</span>}</td>
                      <td className="max-w-48 truncate text-xs text-slate-500">{p.note}</td>
                      <td className="whitespace-nowrap text-right">
                        <Link href={`/loans/${loan.id}/payments/${p.id}`} className="text-sm text-slate-600 hover:underline">Edit</Link>
                        <form action={deletePaymentAction} className="ml-3 inline">
                          <input type="hidden" name="loanId" value={loan.id} />
                          <input type="hidden" name="paymentId" value={p.id} />
                          <input type="hidden" name="redirect" value="loan" />
                          <ConfirmButton message={`Delete the ${m(p.amount)} payment of ${formatDate(p.date)}?${p.expenseTransactionId ? " Its linked expense record is removed too." : ""}`} className="text-sm text-red-700 hover:underline">Delete</ConfirmButton>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="mt-6">
        <Card title="Installment ledger" description="Scheduled amount vs what was actually paid, month by month.">
          <div className="-m-5">
            <LedgerTable loan={loan} today={today} currency={currency} payHref={(no) => `/loans/${loan.id}?pay=${no}#pay`} />
          </div>
        </Card>
      </div>

      <div className="mt-6">
        <Card title="How this is calculated">
          <Assumptions items={loan.calculation.assumptions} />
        </Card>
      </div>
    </>
  );
}
