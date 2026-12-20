import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, PageHeader } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { amortize, INTEREST_METHODS, LEDGER_ASSUMPTIONS, METHOD_ASSUMPTIONS, METHOD_LABELS, validateTerms, type InterestMethod } from "@/lib/loans/calc";
import { isValidCalendarDate } from "@/lib/period";
import { loanContext } from "../load";
import { Assumptions, ScheduleTable, SplitBar } from "../ui";

export const metadata: Metadata = { title: "EMI Calculator" };

export default function CalculatorPage(props: PageProps<"/loans/calculator">) {
  return (
    <>
      <PageHeader title="EMI Calculator" description="Work out the EMI, total interest and full month-wise schedule before you borrow." />
      <Suspense fallback={<div className="skeleton h-96" />}>
        <Calculator searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function Calculator({ searchParams }: { searchParams: PageProps<"/loans/calculator">["searchParams"] }) {
  const [{ currency, today }, params] = await Promise.all([loanContext(), searchParams]);
  const input = {
    principal: str(params.principal),
    rate: str(params.rate),
    duration: str(params.duration),
    unit: str(params.unit) === "months" ? "months" : "years",
    start: str(params.start) || today,
    method: (INTEREST_METHODS as string[]).includes(str(params.method)) ? (str(params.method) as InterestMethod) : "reducing_monthly",
  };
  const submitted = input.principal !== "" || input.rate !== "" || input.duration !== "";

  const errors: string[] = [];
  const principal = Number(input.principal);
  const annualRate = Number(input.rate);
  const duration = Number(input.duration);
  const durationMonths = input.unit === "years" ? duration * 12 : duration;
  if (submitted) {
    if (!(principal > 0) || principal > 1_000_000_000) errors.push("Enter a principal greater than zero.");
    if (input.rate === "" || !(annualRate >= 0) || annualRate > 100) errors.push("Enter an interest rate between 0 and 100%.");
    if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 600) errors.push("Enter a whole-number duration of 1 month to 50 years.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.start) || !isValidCalendarDate(input.start)) errors.push("Enter a valid start date.");
  }
  const terms = submitted && errors.length === 0 ? { principal, annualRate, startDate: input.start, durationMonths, method: input.method, emi: null } : null;
  const problem = terms ? validateTerms(terms) : null;
  if (problem) errors.push(problem);
  const result = terms && !problem ? amortize(terms) : null;
  const comparison = terms && !problem ? INTEREST_METHODS.map((method) => ({ method, a: amortize({ ...terms, method }) })) : [];
  const m = (n: number) => formatMoney(n, currency);
  const reducing = comparison.find((c) => c.method === "reducing_monthly")?.a;

  return (
    <div className="space-y-6">
      <Card>
        <form action="/loans/calculator" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6 xl:items-end">
          <div className="xl:col-span-2">
            <label htmlFor="principal" className="label">Principal ({currency})</label>
            <input id="principal" name="principal" type="number" inputMode="decimal" min="1" step="0.01" required defaultValue={input.principal} placeholder="e.g. 1000000" className="input tabular-nums" />
          </div>
          <div>
            <label htmlFor="rate" className="label">Rate (% / year)</label>
            <input id="rate" name="rate" type="number" inputMode="decimal" min="0" max="100" step="0.01" required defaultValue={input.rate} placeholder="e.g. 12" className="input tabular-nums" />
          </div>
          <div>
            <label htmlFor="duration" className="label">Duration</label>
            <div className="flex gap-2">
              <input id="duration" name="duration" type="number" inputMode="numeric" min="1" step="1" required defaultValue={input.duration} placeholder="5" className="input tabular-nums" />
              <select name="unit" aria-label="Duration unit" defaultValue={input.unit} className="input w-28">
                <option value="years">years</option>
                <option value="months">months</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="start" className="label">Start date</label>
            <input id="start" name="start" type="date" defaultValue={input.start} className="input" />
          </div>
          <div>
            <label htmlFor="method" className="label">Method</label>
            <select id="method" name="method" defaultValue={input.method} className="input">
              {INTEREST_METHODS.map((k) => <option key={k} value={k}>{METHOD_LABELS[k]}</option>)}
            </select>
          </div>
          <div className="flex gap-2 sm:col-span-2 xl:col-span-6">
            <button type="submit" className="btn-primary">Calculate</button>
            {submitted && <Link href="/loans/calculator" className="btn-ghost">Reset</Link>}
          </div>
        </form>
        {errors.length > 0 && (
          <ul role="alert" className="alert-error mt-4 space-y-1">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        )}
      </Card>

      {!result ? (
        !submitted && (
          <Card title="How it works">
            <p className="mb-3 text-sm text-slate-600">Enter a loan above. Results use the reducing-balance method Nepali banks use by default; switch the method to compare.</p>
            <Assumptions items={METHOD_ASSUMPTIONS.reducing_monthly} />
          </Card>
        )
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card p-5"><p className="text-sm text-slate-500">Monthly EMI</p><p className="mt-1.5 text-2xl font-semibold tabular-nums">{m(result.emi)}</p><p className="mt-1 text-xs text-slate-500">{METHOD_LABELS[result.method]}</p></div>
            <div className="card p-5"><p className="text-sm text-slate-500">Total interest</p><p className="mt-1.5 text-2xl font-semibold tabular-nums text-orange-800">{m(result.totalInterest)}</p><p className="mt-1 text-xs text-slate-500">{((result.totalInterest / principal) * 100).toFixed(1)}% of the principal</p></div>
            <div className="card p-5"><p className="text-sm text-slate-500">Total payable</p><p className="mt-1.5 text-2xl font-semibold tabular-nums">{m(result.totalPayable)}</p><p className="mt-1 text-xs text-slate-500">Principal + interest</p></div>
            <div className="card p-5"><p className="text-sm text-slate-500">Installments</p><p className="mt-1.5 text-2xl font-semibold tabular-nums">{result.installments}</p><p className="mt-1 text-xs text-slate-500">{result.rows.length ? `${formatDate(result.rows[0].dueDate)} – ${formatDate(result.rows[result.rows.length - 1].dueDate)}` : ""}</p></div>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card title="Principal vs interest" description="What the total payable is made of.">
              <SplitBar principal={principal} interest={result.totalInterest} currency={currency} />
            </Card>
            <Card title="Method comparison" description="Same principal, rate and term.">
              <div className="relative -m-5 overflow-x-auto">
                <table className="table-base">
                  <thead><tr><th>Method</th><th className="text-right">EMI</th><th className="text-right">Total interest</th><th className="text-right">Total payable</th></tr></thead>
                  <tbody>
                    {comparison.map(({ method, a }) => (
                      <tr key={method} className={method === input.method ? "bg-emerald-50/50" : undefined}>
                        <td className="text-sm">{METHOD_LABELS[method]}{method === input.method && <span className="ml-1 text-xs text-emerald-700">✓ selected</span>}</td>
                        <td className="text-right tabular-nums">{m(a.emi)}</td>
                        <td className="text-right tabular-nums">
                          {m(a.totalInterest)}
                          {reducing && method !== "reducing_monthly" && Math.abs(a.totalInterest - reducing.totalInterest) >= 1 && (
                            <span className="block text-xs text-slate-500">{a.totalInterest > reducing.totalInterest ? "+" : "−"}{m(Math.abs(Math.round((a.totalInterest - reducing.totalInterest) * 100) / 100))} vs monthly reducing</span>
                          )}
                        </td>
                        <td className="text-right tabular-nums">{m(a.totalPayable)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card title="Method and assumptions">
            <Assumptions items={[...METHOD_ASSUMPTIONS[result.method], `Installment 1 falls due one month after the start date (${formatDate(result.rows[0]?.dueDate ?? input.start)}).`, "Amounts are calculated in whole paisa and rounded half-up, as on a bank statement."]} />
            <p className="mt-3 text-xs text-slate-500">When you track a real loan, these also apply: {LEDGER_ASSUMPTIONS.slice(1).join(" ")}</p>
          </Card>

          <Card title="Month-wise amortization schedule" description="Payment, interest, principal and the balance after each installment.">
            <div className="-m-5">
              <ScheduleTable rows={result.rows} currency={currency} caption="Amortization schedule" />
            </div>
          </Card>

          <div className="no-print flex justify-end">
            <Link
              href={`/loans/new?${new URLSearchParams({ principal: input.principal, rate: input.rate, duration: input.duration, unit: input.unit, start: input.start, method: input.method })}`}
              className="btn-primary"
            >
              Save as a loan →
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
