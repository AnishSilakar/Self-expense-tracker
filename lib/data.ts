import "server-only";
import { summarizeMonth, summarizeYear } from "./finance";
import { parseMonthParam, parseYearParam, todayIn, type Period } from "./period";
import { getCategories } from "./repo/categories";
import { getSettings, plannedIncomeFor } from "./repo/settings";
import { getMonthTransactions, getYearTransactions } from "./repo/transactions";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Resolve `?month=` (defaults to the current month in the configured timezone). */
export async function resolveMonth(searchParams: SearchParams) {
  const [params, settings] = await Promise.all([searchParams, getSettings()]);
  const today = todayIn(settings.timezone);
  return { period: parseMonthParam(params.month, today.period), today, params, settings };
}

export async function resolveYear(searchParams: SearchParams) {
  const [params, settings] = await Promise.all([searchParams, getSettings()]);
  const today = todayIn(settings.timezone);
  return { year: parseYearParam(params.year, today.period.year), today, params, settings };
}

export async function loadMonth(period: Period) {
  const [settings, categories, transactions] = await Promise.all([
    getSettings(),
    getCategories(),
    getMonthTransactions(period.year, period.month),
  ]);
  const summary = summarizeMonth(period, transactions, categories, plannedIncomeFor(settings, period));
  return { settings, categories, transactions, summary };
}

export async function loadYear(year: number) {
  const [settings, categories, byMonth] = await Promise.all([getSettings(), getCategories(), getYearTransactions(year)]);
  const summary = summarizeYear(year, byMonth, categories, (p) => plannedIncomeFor(settings, p));
  return { settings, categories, byMonth, summary };
}
