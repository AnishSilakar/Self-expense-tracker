import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, EmptyState, PageHeader, PageSkeleton, StatTile } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { listLoans } from "@/lib/loans/repo";
import { loanContext } from "./load";
import { LoanStatusBadge, loanLabel, MiniTile, Progress } from "./ui";

export const metadata: Metadata = { title: "Loan Dashboard" };

const HEADER = (
  <PageHeader
    title="Loan Dashboard"
    description="All your loans at a glance: balances, obligations and what is due next."
    actions={<><Link href="/loans/calculator" className="btn-secondary">EMI calculator</Link><Link href="/loans/new" className="btn-primary">+ Add loan</Link></>}
  />
);

export default function LoanDashboardPage() {
  return (
    <>
      {HEADER}
      <Suspense fallback={<PageSkeleton />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  const { currency, today } = await loanContext();
  const loans = await listLoans();
  if (loans.length === 0) {
    return (
      <EmptyState title="No loans yet">
        <p>Add an existing loan to track its EMI, payments and balance, or try the calculator first.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Link href="/loans/new" className="btn-primary">+ Add loan</Link>
          <Link href="/loans/calculator" className="btn-secondary">EMI calculator</Link>
        </div>
      </EmptyState>
    );
  }

  const active = loans.filter((l) => l.effectiveStatus === "active");
  const sum = (list: typeof loans, f: (l: (typeof loans)[number]) => number) => Math.round(list.reduce((s, l) => s + f(l), 0) * 100) / 100;
  const totals = {
    principal: sum(loans, (l) => l.details.principal),
    outstanding: sum(active, (l) => l.live.outstandingPrincipal),
    monthly: sum(active, (l) => l.live.emi),
    paid: sum(loans, (l) => l.live.totalPaid),
    remaining: sum(active, (l) => l.live.remainingPayable),
    overdue: sum(active, (l) => l.live.overdueAmount),
  };

  const overdue = active.filter((l) => l.live.overdueAmount > 0);
  const upcoming = active
    .filter((l) => l.live.nextDue)
    .map((l) => ({ loan: l, due: l.live.nextDue! }))
    .sort((a, b) => a.due.dueDate.localeCompare(b.due.dueDate));
  const in30 = (() => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 30);
    return d.toISOString().slice(0, 10);
  })();

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Total principal borrowed" value={totals.principal} currency={currency} hint={`${loans.length} loan${loans.length === 1 ? "" : "s"} · ${active.length} active`} />
        <StatTile label="Outstanding principal" value={totals.outstanding} currency={currency} hint="Still owed on active loans" />
        <StatTile label="Monthly obligations" value={totals.monthly} currency={currency} hint="Sum of EMIs on active loans" />
        <StatTile label="Remaining payable" value={totals.remaining} currency={currency} hint="Principal + interest still to pay" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <MiniTile label="Total paid so far" value={formatMoney(totals.paid, currency)} />
        <MiniTile
          label="Overdue"
          value={formatMoney(totals.overdue, currency)}
          tone={totals.overdue > 0 ? "negative" : "positive"}
          hint={totals.overdue > 0 ? `▲ ${overdue.length} loan${overdue.length === 1 ? "" : "s"} behind` : "✓ Nothing overdue"}
        />
      </div>

      {overdue.length > 0 && (
        <Card title="Overdue installments" description="Missed or short payments carried forward. Pay them to bring the loan back on schedule.">
          <ul className="divide-y divide-slate-100">
            {overdue.map((l) => {
              const oldest = l.ledger.find((r) => !r.projected && r.shortfall > 0 && r.dueDate < today);
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link href={`/loans/${l.id}`} className="font-medium text-slate-900 hover:underline">{loanLabel(l)}</Link>
                    <p className="text-xs text-red-700">▲ {l.live.overdueInstallments} installment{l.live.overdueInstallments === 1 ? "" : "s"} behind{oldest ? ` since ${formatDate(oldest.dueDate)}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums text-red-700">{formatMoney(l.live.overdueAmount, currency)}</span>
                    <Link href={`/loans/${l.id}?pay=${oldest?.no ?? ""}#pay`} className="btn-secondary">Pay</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Upcoming installments" description="Next installment of each active loan (includes any amount carried over).">
          {upcoming.length === 0 ? (
            <p className="text-sm text-slate-500">No upcoming installments.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {upcoming.map(({ loan, due }) => (
                <li key={loan.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link href={`/loans/${loan.id}`} className="font-medium text-slate-900 hover:underline">{loanLabel(loan)}</Link>
                    <p className="text-xs text-slate-500">
                      #{due.no} · due {formatDate(due.dueDate)}
                      {due.dueDate <= in30 && <span className="ml-1 font-medium text-amber-800">● within 30 days</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums">{formatMoney(due.amount, currency)}</span>
                    <Link href={`/loans/${loan.id}?pay=${due.no}#pay`} className="btn-ghost text-emerald-700">Pay</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Repayment progress" description="Share of the principal repaid." action={<Link href="/loans/list" className="text-sm font-medium text-emerald-700 hover:underline">All loans</Link>}>
          <ul className="space-y-4">
            {loans.map((l) => (
              <li key={l.id}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/loans/${l.id}`} className="min-w-0 truncate text-sm font-medium text-slate-900 hover:underline">{loanLabel(l)}</Link>
                  <LoanStatusBadge loan={l} />
                </div>
                <Progress percent={l.live.progressPercent} label={`${loanLabel(l)}: principal repaid`} />
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {formatMoney(l.live.principalPaid, currency)} of {formatMoney(l.details.principal, currency)} repaid · {formatMoney(l.live.outstandingPrincipal, currency)} left
                  {l.effectiveStatus === "active" && l.live.projectedEndDate ? ` · ends ${formatDate(l.live.projectedEndDate)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
