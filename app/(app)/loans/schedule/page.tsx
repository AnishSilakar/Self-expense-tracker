import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { listLoans } from "@/lib/loans/repo";
import { loanContext } from "../load";
import { Assumptions, LedgerTable, LoanPicker, loanLabel, MiniTile, ScheduleTable } from "../ui";

export const metadata: Metadata = { title: "Amortization Schedule" };

export default function SchedulePage(props: PageProps<"/loans/schedule">) {
  return (
    <>
      <PageHeader title="Amortization Schedule" description="Month-wise breakdown of every installment for a loan." />
      <Suspense fallback={<PageSkeleton tiles={3} />}>
        <Schedule searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Schedule({ searchParams }: { searchParams: PageProps<"/loans/schedule">["searchParams"] }) {
  const { currency, today } = await loanContext();
  const [params, loans] = await Promise.all([searchParams, listLoans()]);
  if (loans.length === 0) {
    return (
      <EmptyState title="No loans yet">
        <Link href="/loans/new" className="text-emerald-700 underline">Add a loan</Link> or use the <Link href="/loans/calculator" className="text-emerald-700 underline">EMI calculator</Link> to see a schedule.
      </EmptyState>
    );
  }
  const loan = loans.find((l) => l.id === params.loan) ?? loans.find((l) => l.effectiveStatus === "active") ?? loans[0];
  const view = params.view === "original" ? "original" : "current";
  const schedule = loan.schedule as { no: number; dueDate: string; openingBalance: number; payment: number; interest: number; principal: number; closingBalance: number }[];
  const m = (n: number) => formatMoney(n, currency);

  return (
    <div className="space-y-6">
      <Card>
        <LoanPicker
          loans={loans}
          current={loan.id}
          basePath="/loans/schedule"
          extra={
            <div>
              <label htmlFor="view" className="label text-xs">Schedule</label>
              <select id="view" name="view" defaultValue={view} className="input">
                <option value="current">Current (with actual payments)</option>
                <option value="original">Original (as borrowed)</option>
              </select>
            </div>
          }
        />
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <MiniTile label="EMI" value={m(loan.live.emi)} hint={loan.calculation.methodLabel} />
        {view === "original" ? (
          <>
            <MiniTile label="Total interest (original)" value={m(loan.calculation.totalInterest)} />
            <MiniTile label="Total payable (original)" value={m(loan.calculation.totalPayable)} hint={`${loan.calculation.installments} installments`} />
          </>
        ) : (
          <>
            <MiniTile label="Outstanding principal" value={m(loan.live.outstandingPrincipal)} />
            <MiniTile label="Remaining payable" value={m(loan.live.remainingPayable)} hint={`${loan.ledger.filter((r) => r.projected).length} installments left`} />
          </>
        )}
      </div>

      <Card
        title={`${loanLabel(loan)} · ${view === "original" ? "original schedule" : "current schedule"}`}
        description={view === "original" ? "Every installment paid in full on its due date." : "Actual payments so far, then the projected remainder."}
        action={<Link href={`/loans/${loan.id}`} className="text-sm font-medium text-emerald-700 hover:underline">Open loan</Link>}
      >
        <div className="-m-5">
          {view === "original"
            ? <ScheduleTable rows={schedule} currency={currency} caption={`Original schedule for ${loanLabel(loan)}`} />
            : <LedgerTable loan={loan} today={today} currency={currency} payHref={(no) => `/loans/${loan.id}?pay=${no}#pay`} />}
        </div>
      </Card>

      <Card title="Method and assumptions">
        <Assumptions items={loan.calculation.assumptions} />
      </Card>
    </div>
  );
}
