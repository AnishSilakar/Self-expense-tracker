import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { parseYearParam } from "@/lib/period";
import { getCategories } from "@/lib/repo/categories";
import { getMonthTransactions, getYearTransactions } from "@/lib/repo/transactions";
import { MONTH_KEY, type Transaction } from "@/lib/schemas";

/** CSV export of a month (`?month=YYYY-MM`) or a whole year (`?year=YYYY`). */
export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const month = request.nextUrl.searchParams.get("month");
  const yearParam = request.nextUrl.searchParams.get("year");
  let rows: Transaction[];
  let name: string;

  if (month && MONTH_KEY.test(month)) {
    const [y, m] = month.split("-").map(Number);
    rows = [...(await getMonthTransactions(y, m))].reverse();
    name = `transactions-${month}`;
  } else if (yearParam) {
    const year = parseYearParam(yearParam, NaN);
    if (Number.isNaN(year)) return Response.json({ error: "Invalid year" }, { status: 400 });
    const byMonth = await getYearTransactions(year);
    rows = [...byMonth.entries()].sort(([a], [b]) => a - b).flatMap(([, list]) => [...list].reverse());
    name = `transactions-${year}`;
  } else {
    return Response.json({ error: "Pass ?month=YYYY-MM or ?year=YYYY" }, { status: 400 });
  }

  const categories = new Map((await getCategories()).map((c) => [c.id, c.name]));
  const header = ["Date", "Year", "Month", "Type", "Category", "Amount", "Description", "Id"];
  const lines = [
    header,
    ...rows.map((t) => [t.date, t.year, t.month, t.type, categories.get(t.categoryId) ?? t.categoryName, t.amount.toFixed(2), t.description, t.id]),
  ].map((cols) => cols.map(csvCell).join(","));

  return new Response(`\uFEFF${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

function csvCell(value: unknown) {
  let s = String(value ?? "");
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s) && typeof value === "string") s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
