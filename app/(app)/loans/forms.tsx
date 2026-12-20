"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { formatDate, formatMoney } from "@/lib/format";
import { amortize, INTEREST_METHODS, METHOD_LABELS, validateTerms, type InterestMethod } from "@/lib/loans/calc";
import type { FormState } from "./actions";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

function Err({ id, msg }: { id: string; msg?: string }) {
  return msg ? <p id={`${id}-error`} className="mt-1 text-xs text-red-700">{msg}</p> : null;
}

export type LoanDefaults = {
  lender: string; name: string; principal: string; annualRate: string; startDate: string;
  duration: string; durationUnit: "months" | "years"; method: InterestMethod; emi: string; notes: string;
  status: "active" | "closed";
};

export function LoanForm({ action, defaults, mode, cancelHref, currency, hasPayments = false }: {
  action: Action; defaults: LoanDefaults; mode: "create" | "edit"; cancelHref: string; currency: string; hasPayments?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const initial = { ...defaults, ...(state.values as Partial<LoanDefaults> | undefined) };
  const [v, setV] = useState(initial);
  const set = (k: keyof LoanDefaults) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const fe = state.fieldErrors ?? {};

  const preview = useMemo(() => {
    const principal = Number(v.principal);
    const annualRate = Number(v.annualRate);
    const duration = Number(v.duration);
    const durationMonths = v.durationUnit === "years" ? duration * 12 : duration;
    if (!(principal > 0) || !(annualRate >= 0) || annualRate > 100 || !Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 600 || !/^\d{4}-\d{2}-\d{2}$/.test(v.startDate)) return null;
    const emi = v.emi && Number(v.emi) > 0 ? Number(v.emi) : null;
    const terms = { principal, annualRate, startDate: v.startDate, durationMonths, method: v.method, emi };
    const problem = validateTerms(terms);
    if (problem) return { problem };
    const a = amortize(terms);
    return { a, calculatedEmi: amortize({ ...terms, emi: null }).emi, durationMonths };
  }, [v]);

  const field = (id: keyof LoanDefaults, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} name={id} value={v[id]} onChange={set(id)} className="input" aria-invalid={!!fe[id]} aria-describedby={fe[id] ? `${id}-error` : undefined} {...props} />
      {hint && !fe[id] && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      <Err id={id} msg={fe[id]} />
    </div>
  );

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.error && <p role="alert" className="alert-error">{state.error}</p>}

      <div className="grid gap-5 sm:grid-cols-2">
        {field("lender", "Bank / lender", { required: true, maxLength: 80, placeholder: "e.g. Nabil Bank" })}
        {field("name", "Loan name (optional)", { maxLength: 80, placeholder: "e.g. Home loan" })}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {field("principal", `Principal (${currency})`, { type: "number", inputMode: "decimal", min: "1", step: "0.01", required: true, className: "input tabular-nums" })}
        {field("annualRate", "Interest rate (% per year)", { type: "number", inputMode: "decimal", min: "0", max: "100", step: "0.01", required: true, className: "input tabular-nums" })}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {field("startDate", "Start / disbursement date", { type: "date", required: true }, "The first installment falls due one month later.")}
        <div>
          <label htmlFor="duration" className="label">Duration</label>
          <div className="flex gap-2">
            <input id="duration" name="duration" type="number" inputMode="numeric" min="1" step="1" required value={v.duration} onChange={set("duration")} className="input tabular-nums" aria-invalid={!!fe.duration} />
            <select name="durationUnit" aria-label="Duration unit" value={v.durationUnit} onChange={set("durationUnit")} className="input w-32">
              <option value="months">months</option>
              <option value="years">years</option>
            </select>
          </div>
          <Err id="duration" msg={fe.duration} />
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="method" className="label">Interest method</label>
          <select id="method" name="method" value={v.method} onChange={set("method")} className="input">
            {INTEREST_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABELS[m]}</option>)}
          </select>
          <p className="mt-1 text-xs text-slate-500">Most Nepali bank loans use a reducing balance.</p>
        </div>
        {field(
          "emi", `Bank's monthly EMI (${currency}, optional)`,
          { type: "number", inputMode: "decimal", min: "0", step: "0.01", className: "input tabular-nums", placeholder: preview && "a" in preview ? String(preview.calculatedEmi) : "Calculated" },
          "Leave blank to use the calculated EMI. Enter your bank's figure if it differs.",
        )}
      </div>
      {mode === "edit" && (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="status" className="label">Status</label>
            <select id="status" name="status" value={v.status} onChange={set("status")} className="input">
              <option value="active">Active</option>
              <option value="closed">Closed</option>
            </select>
            <p className="mt-1 text-xs text-slate-500">A loan closes by itself when it is fully repaid.</p>
          </div>
        </div>
      )}
      <div>
        <label htmlFor="notes" className="label">Notes (optional)</label>
        <textarea id="notes" name="notes" rows={2} maxLength={500} value={v.notes} onChange={set("notes")} className="input" placeholder="Account number, branch, collateral…" />
        <Err id="notes" msg={fe.notes} />
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4" aria-live="polite">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Preview</p>
        {!preview ? (
          <p className="mt-1 text-sm text-slate-500">Enter the principal, rate, duration and start date to see the EMI.</p>
        ) : "problem" in preview ? (
          <p className="mt-1 text-sm text-red-700">▲ {preview.problem}</p>
        ) : (
          <dl className="mt-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Monthly EMI</dt><dd className="font-semibold tabular-nums">{formatMoney(preview.a.emi, currency)}</dd></div>
            <div><dt className="text-xs text-slate-500">Total interest</dt><dd className="font-semibold tabular-nums">{formatMoney(preview.a.totalInterest, currency)}</dd></div>
            <div><dt className="text-xs text-slate-500">Total payable</dt><dd className="font-semibold tabular-nums">{formatMoney(preview.a.totalPayable, currency)}</dd></div>
            <div><dt className="text-xs text-slate-500">Installments</dt><dd className="font-semibold tabular-nums">{preview.a.installments}{preview.a.rows.length ? ` · ends ${formatDate(preview.a.rows[preview.a.rows.length - 1].dueDate)}` : ""}</dd></div>
          </dl>
        )}
      </div>

      {mode === "edit" && hasPayments && (
        <p className="alert-warning">Changing the terms recalculates every installment, balance and the allocation of all recorded payments. Recorded payments themselves are kept.</p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? "Saving…" : mode === "create" ? "Add loan" : "Save changes"}
        </button>
        <Link href={cancelHref} className="btn-ghost">Cancel</Link>
      </div>
    </form>
  );
}

/* ---------------- payment form ---------------- */

export type InstallmentOption = { no: number; dueDate: string; due: number; label: string };
export type PaymentDefaults = { installmentNo: string; date: string; amount: string; note: string; syncToExpenses: boolean };

export function PaymentForm({ action, options, defaults, mode, cancelHref, currency, categoryName }: {
  action: Action; options: InstallmentOption[]; defaults: PaymentDefaults; mode: "create" | "edit";
  cancelHref?: string; currency: string; categoryName: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const sv = state.values as Partial<Record<keyof PaymentDefaults, string>> | undefined;
  const [installmentNo, setInstallmentNo] = useState(sv?.installmentNo ?? defaults.installmentNo);
  const [amount, setAmount] = useState(sv?.amount ?? defaults.amount);
  const fe = state.fieldErrors ?? {};
  const selected = options.find((o) => String(o.no) === installmentNo);
  const amt = Number(amount);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error && <p role="alert" className="alert-error">{state.error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="installmentNo" className="label">Installment</label>
          <select
            id="installmentNo" name="installmentNo" value={installmentNo} className="input"
            onChange={(e) => {
              setInstallmentNo(e.target.value);
              const o = options.find((x) => String(x.no) === e.target.value);
              if (mode === "create" && o) setAmount(o.due > 0 ? String(o.due) : "");
            }}
          >
            {options.map((o) => <option key={o.no} value={o.no}>{o.label}</option>)}
          </select>
          <Err id="installmentNo" msg={fe.installmentNo} />
        </div>
        <div>
          <label htmlFor="date" className="label">Date paid</label>
          <input id="date" name="date" type="date" required defaultValue={sv?.date ?? defaults.date} className="input" aria-invalid={!!fe.date} />
          <Err id="date" msg={fe.date} />
        </div>
        <div>
          <label htmlFor="amount" className="label">Amount paid ({currency})</label>
          <input id="amount" name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="input tabular-nums" aria-invalid={!!fe.amount} />
          <Err id="amount" msg={fe.amount} />
        </div>
      </div>
      {selected && amt > 0 && selected.due > 0 && (
        <p className="text-xs text-slate-600">
          Scheduled for installment #{selected.no}: {formatMoney(selected.due, currency)}.{" "}
          {Math.abs(amt - selected.due) < 0.005 ? "✓ Full payment."
            : amt < selected.due ? `◐ Partial: ${formatMoney(selected.due - amt, currency)} will be carried to the next installment as overdue.`
            : `✓+ Extra ${formatMoney(amt - selected.due, currency)} reduces the principal (early repayment).`}
        </p>
      )}
      <div>
        <label htmlFor="note" className="label">Note (optional)</label>
        <input id="note" name="note" maxLength={300} defaultValue={sv?.note ?? defaults.note} className="input" placeholder="e.g. Paid via mobile banking" />
        <Err id="note" msg={fe.note} />
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" name="syncToExpenses" value="1" defaultChecked={sv ? sv.syncToExpenses === "1" : defaults.syncToExpenses} className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600" />
        <span>
          Add to my expenses as <strong>{categoryName ?? "Loan & Interest"}</strong>
          <span className="block text-xs text-slate-500">Recorded once, on the payment date. Editing or deleting this payment updates that expense too.</span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? "Saving…" : mode === "create" ? "Record payment" : "Save changes"}
        </button>
        {cancelHref && <Link href={cancelHref} className="btn-ghost">Cancel</Link>}
      </div>
    </form>
  );
}

/** One-line payment form for the monthly payments sheet. */
export function QuickPayForm({ action, installmentNo, amount, date, sync, label }: {
  action: Action; installmentNo: number; amount: number; date: string; sync: boolean; label: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const fe = state.fieldErrors ?? {};
  const error = fe.amount ?? fe.date ?? fe.installmentNo ?? state.error;
  return (
    <form action={formAction} className="flex flex-wrap items-center justify-end gap-1.5">
      <input type="hidden" name="installmentNo" value={installmentNo} />
      <input type="hidden" name="note" value="" />
      {sync && <input type="hidden" name="syncToExpenses" value="1" />}
      <input name="date" type="date" defaultValue={date} required aria-label={`Date paid for ${label}`} className="input w-36 py-1 text-xs" />
      <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required defaultValue={amount > 0 ? amount : ""} aria-label={`Amount paid for ${label}`} className="input w-28 py-1 text-right text-xs tabular-nums" />
      <button type="submit" disabled={pending} className="btn-primary px-3 py-1 text-xs">{pending ? "…" : "Record"}</button>
      {error && <p role="alert" className="w-full text-right text-xs text-red-700">{error}</p>}
    </form>
  );
}
