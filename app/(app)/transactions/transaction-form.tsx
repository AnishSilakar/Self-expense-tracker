"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { MONTH_NAMES } from "@/lib/period";
import type { Category } from "@/lib/schemas";
import type { TransactionFormState } from "./actions";

type Defaults = { type: "income" | "expense"; amount: string; categoryId: string; date: string; description: string };

export function TransactionForm({ action, categories, defaults, currency, mode, cancelHref }: {
  action: (state: TransactionFormState, formData: FormData) => Promise<TransactionFormState>;
  categories: Pick<Category, "id" | "name" | "type" | "isSavings">[];
  defaults: Defaults;
  currency: string;
  mode: "create" | "edit";
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const values = { ...defaults, ...(state.values as Partial<Defaults> | undefined) };
  const [type, setType] = useState<"income" | "expense">(values.type);
  const [date, setDate] = useState(values.date);
  const options = categories.filter((c) => c.type === type);
  const fe = state.fieldErrors ?? {};

  const [y, m] = date.split("-").map(Number);
  const periodText = y && m ? `${MONTH_NAMES[m - 1]} ${y}` : "—";

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.error && <p role="alert" className="alert-error">{state.error}</p>}

      <fieldset>
        <legend className="label">Type</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["expense", "income"] as const).map((t) => (
            <label
              key={t}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition has-focus-visible:ring-2 has-focus-visible:ring-emerald-500/30 ${
                type === t
                  ? t === "income" ? "border-blue-300 bg-blue-50 text-blue-800" : "border-orange-300 bg-orange-50 text-orange-900"
                  : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
              {t === "income" ? "Income" : "Expense"}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="amount" className="label">Amount ({currency})</label>
          <input
            id="amount" name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required
            defaultValue={values.amount} className="input tabular-nums" aria-invalid={!!fe.amount}
            aria-describedby={fe.amount ? "amount-error" : undefined}
          />
          {fe.amount && <p id="amount-error" className="mt-1 text-xs text-red-700">{fe.amount}</p>}
        </div>
        <div>
          <label htmlFor="categoryId" className="label">Category</label>
          <select
            id="categoryId" name="categoryId" required key={type}
            defaultValue={options.some((c) => c.id === values.categoryId) ? values.categoryId : options[0]?.id}
            className="input" aria-invalid={!!fe.categoryId}
          >
            {options.map((c) => (
              <option key={c.id} value={c.id}>{c.name}{c.isSavings ? " (savings)" : ""}</option>
            ))}
          </select>
          {options.length === 0 && (
            <p className="mt-1 text-xs text-amber-800">No {type} categories yet. <Link href="/categories/new" className="underline">Create one</Link>.</p>
          )}
          {fe.categoryId && <p className="mt-1 text-xs text-red-700">{fe.categoryId}</p>}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="date" className="label">Date</label>
          <input id="date" name="date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="input" aria-invalid={!!fe.date} />
          {fe.date && <p className="mt-1 text-xs text-red-700">{fe.date}</p>}
        </div>
        <div>
          <span className="label">Year &amp; month</span>
          <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {periodText} <span className="text-xs text-slate-400">(from the date)</span>
          </p>
        </div>
      </div>

      <div>
        <label htmlFor="description" className="label">Reason / description</label>
        <textarea
          id="description" name="description" rows={3} maxLength={500} defaultValue={values.description}
          placeholder={type === "income" ? "e.g. December salary" : "e.g. Groceries at Bhatbhateni"}
          className="input" aria-invalid={!!fe.description}
        />
        {fe.description && <p className="mt-1 text-xs text-red-700">{fe.description}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5">
        <button type="submit" disabled={pending || options.length === 0} className="btn-primary">
          {pending ? "Saving…" : mode === "create" ? "Add record" : "Save changes"}
        </button>
        {mode === "create" && (
          <button type="submit" name="addAnother" value="1" disabled={pending || options.length === 0} className="btn-secondary">
            Save &amp; add another
          </button>
        )}
        <Link href={cancelHref} className="btn-ghost">Cancel</Link>
      </div>
    </form>
  );
}
