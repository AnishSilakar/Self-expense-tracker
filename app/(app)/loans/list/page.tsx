import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { METHOD_LABELS } from "@/lib/loans/calc";
import { listLoans } from "@/lib/loans/repo";
import { loanContext } from "../load";
import { LoanNotice, LoanStatusBadge, Progress } from "../ui";

export const metadata: Metadata = { title: "Existing Loans" };

export default function LoansListPage(props: PageProps<"/loans/list">) {
  return (
    <>
      <PageHeader
        title="Existing Loans"
        description="Every loan, its terms and where it stands today."
        actions={<Link href="/loans/new" className="btn-primary">+ Add loan</Link>}
      />
      <Suspense fallback={<PageSkeleton tiles={0} />}>
        <LoansList searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function LoansList({ searchParams }: { searchParams: PageProps<"/loans/list">["searchParams"] }) {
  const { currency } = await loanContext();
  const [params, loans] = await Promise.all([searchParams, listLoans()]);
  const m = (n: number) => formatMoney(n, currency);

  return (
    <>
      <LoanNotice params={params} />
      {loans.length === 0 ? (
        <EmptyState title="No loans yet"><Link href="/loans/new" className="text-emerald-700 underline">Add your first loan</Link>.</EmptyState>
      ) : (
        <>
          {/* Phones: cards */}
          <ul className="space-y-3 sm:hidden">
            {loans.map((l) => (
              <li key={l.id} className="card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/loans/${l.id}`} className="font-medium text-slate-900 hover:underline">{l.details.lender}</Link>
                    <p className="truncate text-xs text-slate-500">{l.id} {l.details.name && `· ${l.details.name}`}</p>
                  </div>
                  <LoanStatusBadge loan={l} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div><dt className="text-xs text-slate-500">Principal</dt><dd className="tabular-nums">{m(l.details.principal)}</dd></div>
                  <div><dt className="text-xs text-slate-500">EMI</dt><dd className="tabular-nums">{m(l.live.emi)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Outstanding</dt><dd className="tabular-nums">{m(l.live.outstandingPrincipal)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Rate</dt><dd className="tabular-nums">{l.details.annualRate}% · {l.details.durationMonths} mo</dd></div>
                </dl>
                <div className="mt-3"><Progress percent={l.live.progressPercent} /></div>
                <div className="mt-3 flex gap-2">
                  <Link href={`/loans/${l.id}`} className="btn-secondary flex-1 justify-center">View</Link>
                  {l.effectiveStatus === "active" && <Link href={`/loans/${l.id}?pay=${l.live.nextDue?.no ?? ""}#pay`} className="btn-primary flex-1 justify-center">Pay</Link>}
                </div>
              </li>
            ))}
          </ul>

          {/* Tablet and up: table */}
          <section className="card relative hidden overflow-x-auto sm:block">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Loan</th>
                  <th className="text-right">Principal</th>
                  <th className="text-right">Rate</th>
                  <th>Term</th>
                  <th className="text-right">EMI</th>
                  <th className="text-right">Outstanding</th>
                  <th className="text-right">Remaining payable</th>
                  <th>Progress</th>
                  <th>Status</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {loans.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Link href={`/loans/${l.id}`} className="font-medium text-slate-900 hover:underline">{l.details.lender}</Link>
                      <p className="text-xs text-slate-500">{l.id}{l.details.name && ` · ${l.details.name}`}</p>
                    </td>
                    <td className="text-right tabular-nums">{m(l.details.principal)}</td>
                    <td className="text-right tabular-nums" title={METHOD_LABELS[l.details.method]}>{l.details.annualRate}%</td>
                    <td className="whitespace-nowrap text-xs text-slate-600">{l.details.durationMonths} mo<br />from {formatDate(l.details.startDate)}</td>
                    <td className="text-right tabular-nums">{m(l.live.emi)}</td>
                    <td className="text-right tabular-nums">{m(l.live.outstandingPrincipal)}</td>
                    <td className="text-right tabular-nums">{m(l.effectiveStatus === "active" ? l.live.remainingPayable : 0)}</td>
                    <td><Progress percent={l.live.progressPercent} /></td>
                    <td><LoanStatusBadge loan={l} /></td>
                    <td className="whitespace-nowrap text-right text-sm">
                      {l.effectiveStatus === "active" && <Link href={`/loans/${l.id}?pay=${l.live.nextDue?.no ?? ""}#pay`} className="font-medium text-emerald-700 hover:underline">Pay</Link>}
                      <Link href={`/loans/${l.id}/edit`} className="ml-3 text-slate-600 hover:underline">Edit</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
