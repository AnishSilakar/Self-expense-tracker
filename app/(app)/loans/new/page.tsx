import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, PageHeader } from "@/components/ui";
import { INTEREST_METHODS, type InterestMethod } from "@/lib/loans/calc";
import { createLoanAction } from "../actions";
import { LoanForm } from "../forms";
import { loanContext } from "../load";

export const metadata: Metadata = { title: "Add New Loan" };

export default function NewLoanPage(props: PageProps<"/loans/new">) {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Add New Loan" description="Enter the loan's terms. The EMI and full schedule are calculated for you." />
      <Card>
        <Suspense fallback={<div className="skeleton h-96" />}>
          <NewLoan searchParams={props.searchParams} />
        </Suspense>
      </Card>
    </div>
  );
}

const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 40) : "");

async function NewLoan({ searchParams }: { searchParams: PageProps<"/loans/new">["searchParams"] }) {
  const [{ currency, today }, q] = await Promise.all([loanContext(), searchParams]);
  // Prefilled from the EMI calculator's "Save as a loan".
  const method = (INTEREST_METHODS as string[]).includes(str(q.method)) ? (str(q.method) as InterestMethod) : "reducing_monthly";
  return (
    <LoanForm
      action={createLoanAction}
      mode="create"
      currency={currency}
      cancelHref="/loans/list"
      defaults={{
        lender: "", name: "", principal: str(q.principal), annualRate: str(q.rate),
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(str(q.start)) ? str(q.start) : today,
        duration: str(q.duration) || "5", durationUnit: str(q.unit) === "months" ? "months" : "years",
        method, emi: "", notes: "", status: "active",
      }}
    />
  );
}
