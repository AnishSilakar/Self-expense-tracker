import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { listLoans } from "@/lib/loans/repo";
import { loanContext } from "../load";
import { LoanPicker, loanLabel, MiniTile } from "../ui";

export const metadata: Metadata = { title: "Payment History" };

export default function HistoryPage(props: PageProps<"/loans/history">) {
  return (
    <>
      <PageHeader title="Payment History" description="Every loan payment recorded, newest first." />
      <Suspense fallback={<PageSkeleton tiles={3} />}>
        <History searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function History({ searchParams }: { searchParams: PageProps<"/loans/history">["searchParams"] }) {
  const { currency } = await loanContext();
  const [params, loans] = await Promise.all([searchParams, listLoans()]);
  const selected = loans.find((l) => l.id === params.loan);
  const rows = (selected ? [selected] : loans)
    .flatMap((loan) => loan.payments.map((p) => ({ loan, p })))
    .sort((a, b) => b.p.date.localeCompare(a.p.date) || b.p.createdAt.localeCompare(a.p.createdAt));
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const total = r2(rows.reduce((s, r) => s + r.p.amount, 0));
  const interest = r2(rows.reduce((s, r) => s + r.p.interestPart, 0));
  const principal = r2(rows.reduce((s, r) => s + r.p.principalPart, 0));
  const m = (n: number) => formatMoney(n, currency);

  if (loans.length === 0) return <EmptyState title="No loans yet"><Link href="/loans/new" className="text-emerald-700 underline">Add a loan</Link> to start recording payments.</EmptyState>;

  return (
    <div className="space-y-6">
      <Card><LoanPicker loans={loans} current={selected?.id ?? ""} basePath="/loans/history" /></Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <MiniTile label="Total paid" value={m(total)} hint={`${rows.length} payment${rows.length === 1 ? "" : "s"}`} />
        <MiniTile label="Towards interest" value={m(interest)} />
        <MiniTile label="Towards principal" value={m(principal)} />
      </div>

      <section className="card">
        {rows.length === 0 ? (
          <div className="p-5"><EmptyState title="No payments recorded yet" /></div>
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
                  <th>Note</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ loan, p }) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap">{formatDate(p.date)}</td>
                    <td><Link href={`/loans/${loan.id}`} className="hover:underline">{loanLabel(loan)}</Link></td>
                    <td className="text-right tabular-nums">#{p.installmentNo}</td>
                    <td className="text-right tabular-nums font-medium">{m(p.amount)}</td>
                    <td className="text-right tabular-nums">{m(p.interestPart)}</td>
                    <td className="text-right tabular-nums">
                      {m(p.principalPart)}
                      {p.unappliedPart > 0 && <span className="block text-xs text-amber-800">+{m(p.unappliedPart)} unapplied</span>}
                    </td>
                    <td className="whitespace-nowrap text-xs">{p.expenseTransactionId ? <span className="text-emerald-700">✓ Recorded</span> : <span className="text-slate-400">Not added</span>}</td>
                    <td className="max-w-48 truncate text-xs text-slate-500">{p.note}</td>
                    <td className="text-right"><Link href={`/loans/${loan.id}/payments/${p.id}`} className="text-sm text-slate-600 hover:underline">Edit</Link></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={3}>Total</td>
                  <td className="text-right tabular-nums">{m(total)}</td>
                  <td className="text-right tabular-nums">{m(interest)}</td>
                  <td className="text-right tabular-nums">{m(principal)}</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
