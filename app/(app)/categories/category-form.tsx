"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { CATEGORY_COLORS } from "@/lib/defaults";
import { formatMoney } from "@/lib/format";
import type { CategoryFormState } from "./actions";

type Defaults = { name: string; type: "income" | "expense"; percentage: number; isSavings: boolean; color: string };

export function CategoryForm({ action, defaults, mode, plannedIncome, otherAllocated, currency }: {
  action: (state: CategoryFormState, formData: FormData) => Promise<CategoryFormState>;
  defaults: Defaults;
  mode: "create" | "edit";
  plannedIncome: number;
  /** % already allocated to other expense categories */
  otherAllocated: number;
  currency: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values;
  const [type, setType] = useState<"income" | "expense">((v?.type as Defaults["type"]) ?? defaults.type);
  const [percentage, setPercentage] = useState(v?.percentage ?? String(defaults.percentage));
  const [color, setColor] = useState(v?.color ?? defaults.color);
  const pct = Number(percentage) || 0;
  const available = Math.max(0, 100 - otherAllocated);

  return (
    <form action={formAction} className="space-y-5">
      {state.error && <p role="alert" className="alert-error">{state.error}</p>}

      <div>
        <label htmlFor="name" className="label">Name</label>
        <input id="name" name="name" required maxLength={60} defaultValue={v?.name ?? defaults.name} className="input" />
      </div>

      <fieldset>
        <legend className="label">Type</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["expense", "income"] as const).map((t) => (
            <label key={t} className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2.5 text-sm font-medium ${type === t ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
              {t === "income" ? "Income" : "Expense"}
            </label>
          ))}
        </div>
      </fieldset>

      {type === "expense" && (
        <>
          <div>
            <label htmlFor="percentage" className="label">Budget allocation (% of monthly income)</label>
            <div className="flex items-center gap-3">
              <input
                id="percentage" name="percentage" type="number" min={0} max={100} step="0.1"
                value={percentage} onChange={(e) => setPercentage(e.target.value)} className="input w-32 tabular-nums"
              />
              <span className="text-sm text-slate-600 tabular-nums">= {formatMoney((plannedIncome * pct) / 100, currency)} / month</span>
            </div>
            <p className={`mt-1 text-xs ${pct > available ? "text-red-700" : "text-slate-500"}`}>
              {pct > available ? "▲ " : ""}{available.toFixed(1)}% available (other categories use {otherAllocated.toFixed(1)}%).
            </p>
          </div>
          <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
            <input type="checkbox" name="isSavings" defaultChecked={v ? v.isSavings === "on" : defaults.isSavings} className="mt-0.5 h-4 w-4 accent-emerald-600" />
            <span>
              <span className="block text-sm font-medium text-slate-800">Savings / investment category</span>
              <span className="block text-xs text-slate-500">Money recorded here is reported as savings rather than spending.</span>
            </span>
          </label>
        </>
      )}

      <fieldset>
        <legend className="label">Colour</legend>
        <input type="hidden" name="color" value={color} />
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((c) => (
            <button
              key={c} type="button" onClick={() => setColor(c)} aria-label={`Colour ${c}`} aria-pressed={color === c}
              className={`h-8 w-8 rounded-full ring-offset-2 transition ${color === c ? "ring-2 ring-slate-900" : "hover:ring-2 hover:ring-slate-300"}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </fieldset>

      <div className="flex gap-2 border-t border-slate-100 pt-5">
        <button type="submit" disabled={pending} className="btn-primary">{pending ? "Saving…" : mode === "create" ? "Create category" : "Save changes"}</button>
        <Link href="/categories" className="btn-ghost">Cancel</Link>
      </div>
    </form>
  );
}
