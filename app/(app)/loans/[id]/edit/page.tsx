import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Card, PageHeader } from "@/components/ui";
import { getLoan } from "@/lib/loans/repo";
import { deleteLoanAction, updateLoanAction } from "../../actions";
import { LoanForm } from "../../forms";
import { loanContext } from "../../load";

export const metadata: Metadata = { title: "Edit loan" };

export default function EditLoanPage(props: PageProps<"/loans/[id]/edit">) {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Edit loan" description="Changes recalculate the EMI, schedule and balances." />
      <Suspense fallback={<div className="skeleton h-96" />}>
        <EditLoan params={props.params} />
      </Suspense>
    </div>
  );
}

async function EditLoan({ params }: { params: PageProps<"/loans/[id]/edit">["params"] }) {
  const [{ currency }, { id }] = await Promise.all([loanContext(), params]);
  const loan = await getLoan(id);
  if (!loan) notFound();
  const d = loan.details;
  const years = d.durationMonths % 12 === 0;
  const linked = loan.payments.filter((p) => p.expenseTransactionId).length;

  return (
    <div className="space-y-6">
      <Card>
        <LoanForm
          action={updateLoanAction.bind(null, id)}
          mode="edit"
          currency={currency}
          cancelHref={`/loans/${id}`}
          hasPayments={loan.payments.length > 0}
          defaults={{
            lender: d.lender, name: d.name, principal: String(d.principal), annualRate: String(d.annualRate), startDate: d.startDate,
            duration: String(years ? d.durationMonths / 12 : d.durationMonths), durationUnit: years ? "years" : "months",
            method: d.method, emi: d.emi === null ? "" : String(d.emi), notes: d.notes, status: loan.status,
          }}
        />
      </Card>

      <Card title="Delete this loan" description="Removes the loan file and its full payment history. This cannot be undone.">
        <form action={deleteLoanAction} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          {linked > 0 && (
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" name="removeExpenses" value="1" className="mt-0.5 h-4 w-4 accent-red-600" />
              <span>
                Also delete the {linked} linked expense record{linked === 1 ? "" : "s"}
                <span className="block text-xs text-slate-500">Leave unticked to keep them: the money was really paid, so your monthly reports stay accurate.</span>
              </span>
            </label>
          )}
          <ConfirmButton message={`Delete ${d.lender}${d.name ? ` (${d.name})` : ""} and all its payments?`}>Delete loan</ConfirmButton>
        </form>
      </Card>
    </div>
  );
}
