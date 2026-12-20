export function formatMoney(amount: number, currency = "NPR", opts: { signed?: boolean } = {}) {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: abs % 1 === 0 ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(abs);
  const sign = amount < 0 ? "−" : opts.signed && amount > 0 ? "+" : "";
  return `${sign}${currency} ${formatted}`;
}

export function formatCompact(amount: number) {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : "";
  if (abs >= 10_000_000) return `${sign}${trim(abs / 10_000_000)}Cr`;
  if (abs >= 100_000) return `${sign}${trim(abs / 100_000)}L`;
  if (abs >= 1_000) return `${sign}${trim(abs / 1_000)}K`;
  return `${sign}${Math.round(abs)}`;
}

const trim = (n: number) => (n >= 100 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ""));

export function formatPercent(value: number, digits = 0) {
  return `${value.toFixed(digits)}%`;
}

export function formatDate(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
