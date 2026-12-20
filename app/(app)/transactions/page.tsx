import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Notice } from "@/components/notice";
import { EmptyState, MonthNav, PageHeader, PageSkeleton, Swatch, TypeBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";
import { loadMonth, resolveMonth } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import { monthKey, monthLabel, pad2 } from "@/lib/period";
import { deleteTransactionAction } from "./actions";

export const metadata: Metadata = { title: "Income & Expenses" };

export default function TransactionsPage(props: PageProps<"/transactions">) {
  return (
    <Suspense fallback={<><PageHeader title="Income & Expenses" /><PageSkeleton tiles={3} /></>}>
      <Transactions searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Transactions({ searchParams }: { searchParams: PageProps<"/transactions">["searchParams"] }) {
  await requireUser();
  const { period, params } = await resolveMonth(searchParams);
  const { transactions, categories, settings, summary } = await loadMonth(period);
  const currency = settings.currency;

  const type = params.type === "income" || params.type === "expense" ? params.type : "";
  const category = typeof params.category === "string" ? params.category : "";
  const q = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";

  const rows = transactions.filter(
    (t) =>
      (!type || t.type === type) &&
      (!category || t.categoryId === category) &&
      (!q || t.description.toLowerCase().includes(q) || t.categoryName.toLowerCase().includes(q)),
  );
  const catById = new Map(categories.map((c) => [c.id, c]));
  const filteredIncome = rows.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const filteredExpense = rows.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  const mk = monthKey(period);

  return (
    <>
      <PageHeader
        title="Income & Expenses"
        description={`${monthLabel(period)} · ${transactions.length} record${transactions.length === 1 ? "" : "s"}`}
        actions={
          <>
            <MonthNav period={period} basePath="/transactions" />
            <Link href={`/transactions/new?month=${mk}`} className="btn-primary">+ Add record</Link>
          </>
        }
      />
      <Notice params={params} />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <MiniStat label="Income" value={formatMoney(summary.income, currency)} />
        <MiniStat label="Expenses & savings" value={formatMoney(summary.outflow, currency)} />
        <MiniStat
          label="Remaining balance"
          value={formatMoney(summary.balance, currency)}
          tone={summary.balance < 0 ? "negative" : "positive"}
        />
      </div>

      <section className="card">
        <form className="no-print flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" action="/transactions">
          <input type="hidden" name="month" value={mk} />
          <div className="min-w-40 flex-1">
            <label htmlFor="q" className="label text-xs">Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="Description or category" className="input" />
          </div>
          <div>
            <label htmlFor="type" className="label text-xs">Type</label>
            <select id="type" name="type" defaultValue={type} className="input">
              <option value="">All</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
          </div>
          <div>
            <label htmlFor="category" className="label text-xs">Category</label>
            <select id="category" name="category" defaultValue={category} className="input">
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <button className="btn-secondary" type="submit">Filter</button>
          {(type || category || q) && <Link href={`/transactions?month=${mk}`} className="btn-ghost">Clear</Link>}
        </form>

        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState title={transactions.length ? "No records match these filters" : `No records for ${monthLabel(period)}`}>
              <Link href={`/transactions/new?month=${mk}`} className="font-medium text-emerald-700 hover:underline">Add the first record</Link>
            </EmptyState>
          </div>
        ) : (
          <>
          {/* Phones: one card per record */}
          <ul className="divide-y divide-slate-100 sm:hidden">
            {rows.map((t) => {
              const cat = catById.get(t.categoryId);
              return (
                <li key={t.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{t.description || cat?.name || t.categoryName}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <Swatch color={cat?.color ?? "#8a8a8a"} />
                        <span className="truncate">{cat?.name ?? `${t.categoryName} (deleted)`}</span>
                        <span aria-hidden>·</span>
                        <span className="whitespace-nowrap">{formatDate(t.date)}</span>
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-sm font-semibold tabular-nums ${t.type === "income" ? "text-blue-700" : "text-slate-900"}`}>
                        {t.type === "income" ? "+" : "−"}{formatMoney(t.amount, currency)}
                      </p>
                      <TypeBadge type={t.type} />
                    </div>
                  </div>
                  <div className="no-print mt-2 flex justify-end gap-1">
                    <Link href={`/transactions/${t.year}/${pad2(t.month)}/${t.id}/edit`} className="btn-ghost px-2 py-1 text-xs">Edit</Link>
                    <form action={deleteTransactionAction}>
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="month" value={mk} />
                      <ConfirmButton message="Delete this record? This cannot be undone." className="btn-ghost px-2 py-1 text-xs text-red-700 hover:bg-red-50" pendingLabel="…">
                        Delete
                      </ConfirmButton>
                    </form>
                  </div>
                </li>
              );
            })}
            <li className="flex items-center justify-between bg-slate-50 px-4 py-3 text-sm">
              <span className="text-slate-500">{rows.length} shown</span>
              <span className="text-right tabular-nums">
                <span className="block text-blue-700">+{formatMoney(filteredIncome, currency)}</span>
                <span className="block">−{formatMoney(filteredExpense, currency)}</span>
              </span>
            </li>
          </ul>

          {/* Tablets and up: table */}
          <div className="relative hidden overflow-x-auto sm:block">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Category</th>
                  <th>Reason / description</th>
                  <th className="text-right">Amount</th>
                  <th className="no-print"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => {
                  const cat = catById.get(t.categoryId);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap text-slate-600">{formatDate(t.date)}</td>
                      <td><TypeBadge type={t.type} /></td>
                      <td>
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <Swatch color={cat?.color ?? "#8a8a8a"} />
                          {cat?.name ?? <span className="text-slate-400">{t.categoryName} (deleted)</span>}
                        </span>
                      </td>
                      <td className="max-w-xs truncate text-slate-600" title={t.description}>{t.description || <span className="text-slate-300">—</span>}</td>
                      <td className={`text-right font-medium whitespace-nowrap tabular-nums ${t.type === "income" ? "text-blue-700" : "text-slate-900"}`}>
                        {t.type === "income" ? "+" : "−"}{formatMoney(t.amount, currency)}
                      </td>
                      <td className="no-print">
                        <div className="flex justify-end gap-1">
                          <Link href={`/transactions/${t.year}/${pad2(t.month)}/${t.id}/edit`} className="btn-ghost px-2 py-1 text-xs">Edit</Link>
                          <form action={deleteTransactionAction}>
                            <input type="hidden" name="id" value={t.id} />
                            <input type="hidden" name="month" value={mk} />
                            <ConfirmButton message="Delete this record? This cannot be undone." className="btn-ghost px-2 py-1 text-xs text-red-700 hover:bg-red-50" pendingLabel="…">
                              Delete
                            </ConfirmButton>
                          </form>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 text-sm">
                  <td colSpan={4} className="px-4 py-3 text-slate-500">{rows.length} shown</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                    <span className="block text-blue-700">+{formatMoney(filteredIncome, currency)}</span>
                    <span className="block">−{formatMoney(filteredExpense, currency)}</span>
                  </td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
      </section>
    </>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone?: "positive" | "negative" }) {
  return (
    <div className="card px-5 py-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold tabular-nums ${tone === "negative" ? "text-red-700" : "text-slate-900"}`}>{value}</p>
    </div>
  );
}
