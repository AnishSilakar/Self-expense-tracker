"use client";

import { useActionState, useState } from "react";
import { formatMoney } from "@/lib/format";
import { saveAllocationsAction, saveDefaultIncomeAction, saveMonthIncomeAction, type FormState } from "./actions";

function Feedback({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="alert-error">{state.error}</p>;
  if (state.ok) return <p role="status" className="alert-success">{state.ok}</p>;
  return null;
}

export function DefaultIncomeForm({ value, currency }: { value: number; currency: string }) {
  const [state, action, pending] = useActionState(saveDefaultIncomeAction, {});
  return (
    <form action={action} className="space-y-3">
      <label htmlFor="default-income" className="label">Default monthly income ({currency})</label>
      <div className="flex gap-2">
        <input id="default-income" name="amount" type="number" min={0} step="0.01" required defaultValue={value} className="input tabular-nums" />
        <button className="btn-primary shrink-0" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </div>
      <p className="text-xs text-slate-500">Used for every month that doesn&apos;t have its own planned income below.</p>
      <Feedback state={state} />
    </form>
  );
}

export function MonthIncomeForm({ defaultMonth, defaultAmount, currency }: { defaultMonth: string; defaultAmount: number; currency: string }) {
  const [state, action, pending] = useActionState(saveMonthIncomeAction, {});
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="ov-month" className="label">Month</label>
          <input id="ov-month" name="month" type="month" required defaultValue={defaultMonth} className="input" />
        </div>
        <div>
          <label htmlFor="ov-amount" className="label">Planned income ({currency})</label>
          <input id="ov-amount" name="amount" type="number" min={0} step="0.01" required defaultValue={defaultAmount} className="input tabular-nums" />
        </div>
        <button className="btn-secondary" disabled={pending}>{pending ? "Saving…" : "Set for month"}</button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function AllocationForm({ categories, plannedIncome, currency }: {
  categories: { id: string; name: string; color: string; percentage: number; isSavings: boolean }[];
  plannedIncome: number;
  currency: string;
}) {
  const [state, action, pending] = useActionState(saveAllocationsAction, {});
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(categories.map((c) => [c.id, String(c.percentage)])),
  );
  const total = Object.values(values).reduce((s, v) => s + (Number(v) || 0), 0);
  const over = total > 100.0001;

  return (
    <form action={action} className="space-y-4">
      <div className="relative overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>Category</th>
              <th className="w-36 text-right">Percentage</th>
              <th className="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => {
              const pct = Number(values[c.id]) || 0;
              return (
                <tr key={c.id}>
                  <td>
                    <span className="flex items-center gap-2 font-medium">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: c.color }} aria-hidden />
                      {c.name}
                      {c.isSavings && <span className="text-xs font-normal text-emerald-700">savings</span>}
                    </span>
                  </td>
                  <td className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <input
                        name={`pct:${c.id}`} type="number" min={0} max={100} step="0.1" aria-label={`${c.name} percentage`}
                        value={values[c.id]} onChange={(e) => setValues({ ...values, [c.id]: e.target.value })}
                        className="input w-24 text-right tabular-nums"
                      />
                      <span className="text-slate-500">%</span>
                    </div>
                  </td>
                  <td className="text-right tabular-nums">{formatMoney((plannedIncome * pct) / 100, currency)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-semibold">
              <td className="px-4 py-3">Total</td>
              <td className={`px-4 py-3 text-right tabular-nums ${over ? "text-red-700" : ""}`}>{over ? "▲ " : ""}{total.toFixed(1)}%</td>
              <td className="px-4 py-3 text-right tabular-nums">{formatMoney((plannedIncome * total) / 100, currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {over && <p className="alert-error">Allocations exceed 100% by {(total - 100).toFixed(1)}%.</p>}
      {!over && total < 99.9999 && <p className="alert-warning">{(100 - total).toFixed(1)}% ({formatMoney((plannedIncome * (100 - total)) / 100, currency)}) is unallocated.</p>}
      <Feedback state={state} />
      <button className="btn-primary" disabled={pending || over}>{pending ? "Saving…" : "Save allocations"}</button>
    </form>
  );
}
