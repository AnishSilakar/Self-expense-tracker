import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Card, PageHeader } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { findLoanCategory, getLoan } from "@/lib/loans/repo";
import { deletePaymentAction, updatePaymentAction } from "../../../actions";
import { PaymentForm } from "../../../forms";
import { loanContext } from "../../../load";
import { installmentOptions, loanLabel } from "../../../ui";

export const metadata: Metadata = { title: "Edit payment" };

export default function EditPaymentPage(props: PageProps<"/loans/[id]/payments/[paymentId]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit payment" description="Balances and the linked expense are updated when you save." />
      <Suspense fallback={<div className="skeleton h-80" />}>
        <EditPayment params={props.params} />
      </Suspense>
    </div>
  );
}

async function EditPayment({ params }: { params: PageProps<"/loans/[id]/payments/[paymentId]">["params"] }) {
  const [{ currency }, { id, paymentId }] = await Promise.all([loanContext(), params]);
  const [loan, category] = await Promise.all([getLoan(id), findLoanCategory()]);
  const payment = loan?.payments.find((p) => p.id === paymentId);
  if (!loan || !payment) notFound();
  const options = installmentOptions(loan, currency, payment.installmentNo);

  return (
    <div className="space-y-6">
      <Card title={loanLabel(loan)} description={`Payment of ${formatMoney(payment.amount, currency)} on ${formatDate(payment.date)}`}>
        <PaymentForm
          action={updatePaymentAction.bind(null, id, paymentId)}
          options={options}
          mode="edit"
          currency={currency}
          categoryName={category?.name ?? null}
          cancelHref={`/loans/${id}#payments`}
          defaults={{ installmentNo: String(payment.installmentNo), date: payment.date, amount: String(payment.amount), note: payment.note, syncToExpenses: payment.syncToExpenses }}
        />
      </Card>
      <Card title="Delete this payment">
        <form action={deletePaymentAction}>
          <input type="hidden" name="loanId" value={id} />
          <input type="hidden" name="paymentId" value={paymentId} />
          <input type="hidden" name="redirect" value="loan" />
          <ConfirmButton message={`Delete this payment?${payment.expenseTransactionId ? " Its linked expense record is removed too." : ""}`}>Delete payment</ConfirmButton>
        </form>
      </Card>
    </div>
  );
}
