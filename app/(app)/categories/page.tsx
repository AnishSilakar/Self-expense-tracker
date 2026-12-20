import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Notice } from "@/components/notice";
import { PageHeader, PageSkeleton, Swatch } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { formatMoney, formatPercent } from "@/lib/format";
import { getCategories } from "@/lib/repo/categories";
import { getSettings } from "@/lib/repo/settings";
import type { Category } from "@/lib/schemas";
import { deleteCategoryAction } from "./actions";

export const metadata: Metadata = { title: "Categories" };

export default function CategoriesPage(props: PageProps<"/categories">) {
  return (
    <>
      <PageHeader
        title="Categories"
        description="Income sources and expense budgets. Allocations are a share of the planned monthly income."
        actions={<Link href="/categories/new" className="btn-primary">+ New category</Link>}
      />
      <Suspense fallback={<PageSkeleton tiles={0} />}>
        <CategoryList searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function CategoryList({ searchParams }: { searchParams: PageProps<"/categories">["searchParams"] }) {
  await requireUser();
  const [params, categories, settings] = await Promise.all([searchParams, getCategories(), getSettings()]);
  const income = settings.defaultMonthlyIncome;
  const expense = categories.filter((c) => c.type === "expense");
  const allocated = expense.reduce((s, c) => s + c.percentage, 0);

  return (
    <div className="space-y-6">
      <Notice params={params} />
      {typeof params.error === "string" && <p className="alert-error">{params.error}</p>}
      {Math.abs(allocated - 100) > 0.001 && (
        <p className="alert-warning">
          Expense allocations total {formatPercent(allocated, 1)}.{" "}
          {allocated < 100 ? `${formatPercent(100 - allocated, 1)} of income is unallocated.` : ""}{" "}
          <Link href="/budget" className="font-medium underline">Rebalance</Link>
        </p>
      )}
      <Table
        title="Expense categories"
        rows={expense}
        currency={settings.currency}
        income={income}
        footer={
          <tr className="bg-slate-50 font-semibold">
            <td className="px-4 py-3">Total</td>
            <td className="px-4 py-3 text-right tabular-nums">{formatPercent(allocated, 1)}</td>
            <td className="px-4 py-3 text-right tabular-nums">{formatMoney((income * allocated) / 100, settings.currency)}</td>
            <td colSpan={2} />
          </tr>
        }
      />
      <Table title="Income categories" rows={categories.filter((c) => c.type === "income")} currency={settings.currency} income={income} />
    </div>
  );
}

function Table({ title, rows, currency, income, footer }: { title: string; rows: Category[]; currency: string; income: number; footer?: React.ReactNode }) {
  const isExpense = rows[0]?.type !== "income";
  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-slate-100 px-5 py-4 text-sm font-semibold">{title}</h2>
      <div className="relative overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>Name</th>
              {isExpense && <th className="text-right">Allocation</th>}
              {isExpense && <th className="text-right">Monthly budget</th>}
              {isExpense && <th>Kind</th>}
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td><span className="flex items-center gap-2 font-medium"><Swatch color={c.color} />{c.name}</span></td>
                {isExpense && <td className="text-right tabular-nums">{formatPercent(c.percentage, c.percentage % 1 ? 1 : 0)}</td>}
                {isExpense && <td className="text-right tabular-nums">{formatMoney((income * c.percentage) / 100, currency)}</td>}
                {isExpense && <td className="text-slate-600">{c.isSavings ? "Savings / investment" : "Spending"}</td>}
                <td>
                  <div className="flex justify-end gap-1">
                    <Link href={`/categories/${c.id}/edit`} className="btn-ghost px-2 py-1 text-xs">Edit</Link>
                    <form action={deleteCategoryAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <ConfirmButton
                        message={`Delete "${c.name}"? Existing records keep their amounts and show the old name as "(deleted)".`}
                        className="btn-ghost px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                        pendingLabel="…"
                      >
                        Delete
                      </ConfirmButton>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          {footer && <tfoot>{footer}</tfoot>}
        </table>
      </div>
    </section>
  );
}
