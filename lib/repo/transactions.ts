import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { getStorage } from "../storage/driver";
import { readJson, updateJson } from "../storage/json-store";
import { monthFileSchema, type MonthFile, type Transaction } from "../schemas";
import { pad2, periodFromDate, type Period } from "../period";

export const monthFileKey = ({ year, month }: Period) => `transactions/${year}/${pad2(month)}.json`;

const emptyMonth = ({ year, month }: Period) => (): MonthFile => ({
  version: 1,
  year,
  month,
  transactions: [],
  negativeBalanceAlert: null,
  updatedAt: new Date().toISOString(),
});

const sortTx = (list: Transaction[]) =>
  list.sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));

export const getMonthTransactions = cache(async (year: number, month: number): Promise<Transaction[]> => {
  const file = await readJson(monthFileKey({ year, month }), monthFileSchema);
  return file ? sortTx(file.transactions) : [];
});

export async function getMonthFile(period: Period) {
  return readJson(monthFileKey(period), monthFileSchema);
}

/** Every month that has a data file, newest first. */
export const listMonths = cache(async (): Promise<Period[]> => {
  const keys = await getStorage().list("transactions/");
  return keys
    .map((key) => key.match(/^transactions\/(\d{4})\/(\d{2})\.json$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ year: Number(m[1]), month: Number(m[2]) }))
    .sort((a, b) => b.year - a.year || b.month - a.month);
});

export const getYearTransactions = cache(async (year: number) => {
  const months = (await listMonths()).filter((p) => p.year === year);
  const files = await Promise.all(months.map((p) => getMonthTransactions(p.year, p.month)));
  const byMonth = new Map<number, Transaction[]>();
  months.forEach((p, i) => byMonth.set(p.month, files[i]));
  return byMonth;
});

export async function findTransaction(period: Period, id: string) {
  const list = await getMonthTransactions(period.year, period.month);
  return list.find((t) => t.id === id) ?? null;
}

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

function touch(file: MonthFile): MonthFile {
  return { ...file, transactions: sortTx(file.transactions), updatedAt: new Date().toISOString() };
}

export async function createTransaction(input: TransactionInput) {
  const tx = build(input);
  await updateJson(monthFileKey(tx), monthFileSchema, emptyMonth(tx), (file) => {
    file.transactions.push(tx);
    return { next: touch(file), result: null };
  });
  return tx;
}

/**
 * Updates a record. If the date moves it to another month, the record is written
 * to the new month's file first and only then removed from the old one, so a
 * failure part-way can never lose it.
 */
export async function updateTransaction(original: Period, id: string, input: TransactionInput) {
  const existing = await findTransaction(original, id);
  if (!existing) throw new Error("Transaction not found. It may have been deleted.");
  const tx = build(input, existing);
  const moved = tx.year !== original.year || tx.month !== original.month;

  await updateJson(monthFileKey(tx), monthFileSchema, emptyMonth(tx), (file) => {
    const index = file.transactions.findIndex((t) => t.id === id);
    if (index === -1) {
      if (!moved) throw new Error("Transaction not found. It may have been deleted.");
      file.transactions.push(tx);
    } else {
      file.transactions[index] = tx;
    }
    return { next: touch(file), result: null };
  });

  if (moved) await deleteTransaction(original, id);
  return { tx, moved };
}

export async function deleteTransaction(period: Period, id: string) {
  return updateJson(monthFileKey(period), monthFileSchema, emptyMonth(period), (file) => {
    const before = file.transactions.length;
    file.transactions = file.transactions.filter((t) => t.id !== id);
    return { next: touch(file), result: before !== file.transactions.length };
  });
}

export async function setNegativeBalanceAlert(
  period: Period,
  decide: (current: MonthFile["negativeBalanceAlert"], file: MonthFile) => MonthFile["negativeBalanceAlert"],
) {
  return updateJson(monthFileKey(period), monthFileSchema, emptyMonth(period), (file) => {
    const previous = file.negativeBalanceAlert;
    const nextValue = decide(previous, file);
    return { next: { ...file, negativeBalanceAlert: nextValue }, result: { previous, next: nextValue } };
  });
}
