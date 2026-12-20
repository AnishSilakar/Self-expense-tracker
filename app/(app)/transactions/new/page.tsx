import type { Metadata } from "next";
import { Suspense } from "react";
import { Notice } from "@/components/notice";
import { Card, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { resolveMonth } from "@/lib/data";
import { monthKey, pad2 } from "@/lib/period";
import { getCategories } from "@/lib/repo/categories";
import { createTransactionAction } from "../actions";
import { TransactionForm } from "../transaction-form";

export const metadata: Metadata = { title: "Add record" };

export default function NewTransactionPage(props: PageProps<"/transactions/new">) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add income or expense" description="Record money coming in or going out." />
      <Card>
        <Suspense fallback={<div className="skeleton h-96" />}>
          <NewForm searchParams={props.searchParams} />
        </Suspense>
      </Card>
    </div>
  );
}

async function NewForm({ searchParams }: { searchParams: PageProps<"/transactions/new">["searchParams"] }) {
  await requireUser();
  const [{ period, today, params, settings }, categories] = await Promise.all([resolveMonth(searchParams), getCategories()]);
  const inCurrentMonth = monthKey(period) === monthKey(today.period);
  const type = params.type === "income" ? "income" : "expense";

  return (
    <>
      <Notice params={params} />
      <TransactionForm
        action={createTransactionAction}
        categories={categories.map(({ id, name, type, isSavings }) => ({ id, name, type, isSavings }))}
        currency={settings.currency}
        mode="create"
        cancelHref={`/transactions?month=${monthKey(period)}`}
        defaults={{
          type,
          amount: "",
          categoryId: typeof params.category === "string" ? params.category : "",
          date: inCurrentMonth ? today.date : `${period.year}-${pad2(period.month)}-01`,
          description: "",
        }}
      />
    </>
  );
}
