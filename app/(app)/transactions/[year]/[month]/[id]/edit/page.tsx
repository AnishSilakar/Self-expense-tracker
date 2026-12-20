import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Card, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { monthKey } from "@/lib/period";
import { getCategories } from "@/lib/repo/categories";
import { getSettings } from "@/lib/repo/settings";
import { findTransaction } from "@/lib/repo/transactions";
import { deleteTransactionAction, updateTransactionAction } from "../../../../actions";
import { TransactionForm } from "../../../../transaction-form";

export const metadata: Metadata = { title: "Edit record" };

type Props = PageProps<"/transactions/[year]/[month]/[id]/edit">;

export default function EditTransactionPage(props: Props) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Edit record" />
      <Suspense fallback={<div className="skeleton h-96" />}>
        <EditForm params={props.params} />
      </Suspense>
    </div>
  );
}

async function EditForm({ params }: { params: Props["params"] }) {
  await requireUser();
  const { year: y, month: m, id } = await params;
  const year = Number(y);
  const month = Number(m);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) notFound();

  const [tx, categories, settings] = await Promise.all([findTransaction({ year, month }, id), getCategories(), getSettings()]);
  if (!tx) notFound();

  const options = categories.map(({ id, name, type, isSavings }) => ({ id, name, type, isSavings }));
  // Keep the record's category selectable even if it was deleted since.
  if (!options.some((c) => c.id === tx.categoryId)) {
    options.push({ id: tx.categoryId, name: `${tx.categoryName} (deleted)`, type: tx.type, isSavings: false });
  }

  const mk = monthKey({ year, month });
  return (
    <div className="space-y-4">
      <Card>
        <TransactionForm
          action={updateTransactionAction.bind(null, { year, month, id })}
          categories={options}
          currency={settings.currency}
          mode="edit"
          cancelHref={`/transactions?month=${mk}`}
          defaults={{ type: tx.type, amount: String(tx.amount), categoryId: tx.categoryId, date: tx.date, description: tx.description }}
        />
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-slate-500">
        <span>Created {formatDate(tx.createdAt.slice(0, 10))} · last updated {formatDate(tx.updatedAt.slice(0, 10))}</span>
        <form action={deleteTransactionAction}>
          <input type="hidden" name="id" value={tx.id} />
          <input type="hidden" name="month" value={mk} />
          <input type="hidden" name="redirect" value="list" />
          <ConfirmButton message="Delete this record? This cannot be undone.">Delete record</ConfirmButton>
        </form>
      </div>
    </div>
  );
}
