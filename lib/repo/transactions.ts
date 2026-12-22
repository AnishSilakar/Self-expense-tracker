import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { getStorage } from "../storage/driver";
import { readJson, updateJson } from "../storage/json-store";
import {
  monthFileSchema,
  yearFileSchema,
  type MonthBucket,
  type Transaction,
  type YearFile,
} from "../schemas";
import { pad2, periodFromDate, type Period } from "../period";
import { dataScope } from "../storage/scope";

/**
 * Storage layout: one file per year, grouped year → month → day, each day
 * holding any number of entries:
 *
 *   users/<userId>/transactions/2026.json
 *   { "version": 2, "year": 2026,
 *     "months": { "12": { "days": { "01": [ ... ], "05": [ ..., ... ] },
 *                         "negativeBalanceAlert": null } } }
 */
/** Path inside the signed-in user's data folder. */
const yearFileKey = (year: number) => `transactions/${year}.json`;
const scoped = async (path: string) => (await dataScope()).key(path);
const LEGACY_MONTH_KEY = /^transactions\/(\d{4})\/(\d{2})\.json$/;
const YEAR_KEY = /^transactions\/(\d{4})\.json$/;

const emptyYear = (year: number) => (): YearFile => ({
  version: 2,
  year,
  months: {},
  updatedAt: new Date().toISOString(),
});

const emptyBucket = (): MonthBucket => ({ days: {}, negativeBalanceAlert: null });

/** Newest first; same-day entries by creation time. */
const sortTx = (list: Transaction[]) =>
  list.sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));

const flattenMonth = (bucket: MonthBucket | undefined) =>
  bucket ? sortTx(Object.values(bucket.days).flat()) : [];

/* ---------------- mutations on an in-memory year file ---------------- */

function bucketFor(file: YearFile, month: number) {
  return (file.months[pad2(month)] ??= emptyBucket());
}

function addEntry(file: YearFile, tx: Transaction) {
  const day = tx.date.slice(8, 10);
  const days = bucketFor(file, tx.month).days;
  (days[day] ??= []).push(tx);
  days[day].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Removes an entry wherever it is in the year; returns it, or null. */
function removeEntry(file: YearFile, id: string): Transaction | null {
  for (const bucket of Object.values(file.months)) {
    for (const [day, entries] of Object.entries(bucket.days)) {
      const index = entries.findIndex((t) => t.id === id);
      if (index === -1) continue;
      const [removed] = entries.splice(index, 1);
      if (entries.length === 0) delete bucket.days[day];
      return removed;
    }
  }
  return null;
}

function touch(file: YearFile): YearFile {
  // Keep keys in calendar order so the file is easy to read.
  const months = Object.fromEntries(
    Object.entries(file.months)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([mm, b]) => [mm, { ...b, days: Object.fromEntries(Object.entries(b.days).sort(([x], [y]) => x.localeCompare(y))) }]),
  );
  return { ...file, months, updatedAt: new Date().toISOString() };
}

async function updateYear<R>(year: number, mutate: (file: YearFile) => R) {
  return updateJson(await scoped(yearFileKey(year)), yearFileSchema, emptyYear(year), (file) => {
    const result = mutate(file);
    return { next: touch(file), result };
  });
}

/* ---------------- migration from the old monthly files ---------------- */

/** "<user prefix><year>" already migrated on this server instance */
const migrated = new Set<string>();

/**
 * Moves any legacy transactions/YYYY/MM.json files for a year into
 * transactions/YYYY.json, then deletes them. Runs at most once per year per
 * server instance; safe to repeat (entries are de-duplicated by id).
 */
async function migrateLegacyYear(year: number) {
  const { prefix } = await dataScope();
  const done = `${prefix}${year}`;
  if (migrated.has(done)) return;
  const storage = getStorage();
  const legacyKeys = (await storage.list(`${prefix}transactions/${year}/`)).filter((k) => LEGACY_MONTH_KEY.test(k.slice(prefix.length)));
  if (legacyKeys.length) {
    const legacy = await Promise.all(legacyKeys.map((k) => readJson(k, monthFileSchema)));
    await updateYear(year, (file) => {
      const known = new Set(Object.values(file.months).flatMap((b) => Object.values(b.days).flat().map((t) => t.id)));
      for (const month of legacy) {
        if (!month) continue;
        const bucket = bucketFor(file, month.month);
        bucket.negativeBalanceAlert ??= month.negativeBalanceAlert;
        for (const tx of month.transactions) {
          if (!known.has(tx.id)) addEntry(file, tx);
        }
      }
    });
    await Promise.all(legacyKeys.map((k) => storage.remove(k)));
  }
  migrated.add(done);
}

/* ---------------- reads ---------------- */

const readYear = cache(async (year: number): Promise<YearFile | null> => {
  await migrateLegacyYear(year);
  return readJson(await scoped(yearFileKey(year)), yearFileSchema);
});

export const getMonthTransactions = cache(async (year: number, month: number): Promise<Transaction[]> => {
  const file = await readYear(year);
  return flattenMonth(file?.months[pad2(month)]);
});

/** Uncached read of a month (used after a write, e.g. by the alert check). */
export async function getMonthFile(period: Period) {
  await migrateLegacyYear(period.year);
  const file = await readJson(await scoped(yearFileKey(period.year)), yearFileSchema);
  const bucket = file?.months[pad2(period.month)];
  if (!bucket) return null;
  return { transactions: flattenMonth(bucket), negativeBalanceAlert: bucket.negativeBalanceAlert };
}

/** Every month that has at least one entry, newest first. */
export const listMonths = cache(async (): Promise<Period[]> => {
  const { prefix } = await dataScope();
  const keys = (await getStorage().list(`${prefix}transactions/`)).map((k) => k.slice(prefix.length));
  const years = new Set<number>();
  for (const key of keys) {
    const m = key.match(YEAR_KEY) ?? key.match(LEGACY_MONTH_KEY);
    if (m) years.add(Number(m[1]));
  }
  const files = await Promise.all([...years].map((y) => readYear(y)));
  return files
    .flatMap((file) =>
      file
        ? Object.entries(file.months)
            .filter(([, b]) => Object.values(b.days).some((d) => d.length > 0))
            .map(([mm]) => ({ year: file.year, month: Number(mm) }))
        : [],
    )
    .sort((a, b) => b.year - a.year || b.month - a.month);
});

/** month number → that month's entries, for every month with entries. */
export const getYearTransactions = cache(async (year: number) => {
  const file = await readYear(year);
  const byMonth = new Map<number, Transaction[]>();
  for (const [mm, bucket] of Object.entries(file?.months ?? {})) {
    const list = flattenMonth(bucket);
    if (list.length) byMonth.set(Number(mm), list);
  }
  return byMonth;
});

export async function findTransaction(period: Period, id: string) {
  const list = await getMonthTransactions(period.year, period.month);
  return list.find((t) => t.id === id) ?? null;
}

/* ---------------- writes ---------------- */

export type TransactionInput = Pick<Transaction, "type" | "amount" | "categoryId" | "categoryName" | "description" | "date">;

function build(input: TransactionInput, base?: Transaction): Transaction {
  const now = new Date().toISOString();
  const { year, month } = periodFromDate(input.date);
  return {
    id: base?.id ?? randomUUID(),
    ...input,
    year,
    month,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
}

export async function createTransaction(input: TransactionInput) {
  const tx = build(input);
  await migrateLegacyYear(tx.year);
  await updateYear(tx.year, (file) => addEntry(file, tx));
  return tx;
}

/**
 * Updates an entry. Moving it to another month or day of the same year is one
 * atomic write. Moving it to another year writes the new year's file first and
 * only then removes it from the old one, so a failure part-way never loses it.
 */
export async function updateTransaction(original: Period, id: string, input: TransactionInput) {
  await migrateLegacyYear(original.year);
  const existing = await findTransaction(original, id);
  if (!existing) throw new Error("Transaction not found. It may have been deleted.");
  const tx = build(input, existing);
  const moved = tx.year !== original.year || tx.month !== original.month;

  if (tx.year === original.year) {
    await updateYear(tx.year, (file) => {
      if (!removeEntry(file, id)) throw new Error("Transaction not found. It may have been deleted.");
      addEntry(file, tx);
    });
  } else {
    await migrateLegacyYear(tx.year);
    await updateYear(tx.year, (file) => {
      removeEntry(file, id); // idempotent if a previous attempt got this far
      addEntry(file, tx);
    });
    await deleteTransaction(original, id);
  }
  return { tx, moved };
}

export async function deleteTransaction(period: Period, id: string) {
  await migrateLegacyYear(period.year);
  return updateYear(period.year, (file) => removeEntry(file, id) !== null);
}

/* ---------------- entries owned by other modules (loan payments) ---------------- */

export type LinkedTransactionInput = TransactionInput & { id: string; source: NonNullable<Transaction["source"]> };

/**
 * Creates or replaces an entry with a fixed id, in one atomic write of its year
 * file. Because the id is fixed, repeating the call can never create a
 * duplicate. If the entry moved to another year, it is removed from the old one.
 */
export async function upsertLinkedTransaction(input: LinkedTransactionInput, previousDate?: string | null) {
  const { year, month } = periodFromDate(input.date);
  await migrateLegacyYear(year);
  const now = new Date().toISOString();
  await updateYear(year, (file) => {
    const existing = removeEntry(file, input.id);
    addEntry(file, { ...input, year, month, createdAt: existing?.createdAt ?? now, updatedAt: now });
  });
  const previousYear = previousDate ? periodFromDate(previousDate).year : null;
  if (previousYear && previousYear !== year) await removeLinkedTransaction(input.id, previousDate!);
}

/** Removes an entry by id from the year of `date`. Returns whether it existed. */
export async function removeLinkedTransaction(id: string, date: string) {
  const { year } = periodFromDate(date);
  await migrateLegacyYear(year);
  return updateYear(year, (file) => removeEntry(file, id) !== null);
}

export async function setNegativeBalanceAlert(
  period: Period,
  decide: (current: MonthBucket["negativeBalanceAlert"]) => MonthBucket["negativeBalanceAlert"],
) {
  await migrateLegacyYear(period.year);
  return updateYear(period.year, (file) => {
    const bucket = bucketFor(file, period.month);
    const previous = bucket.negativeBalanceAlert;
    bucket.negativeBalanceAlert = decide(previous);
    return { previous, next: bucket.negativeBalanceAlert };
  });
}
