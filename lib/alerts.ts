import "server-only";
import { escapeHtml, sendEmail } from "./email";
import { summarizeMonth } from "./finance";
import { formatMoney } from "./format";
import { monthKey, monthLabel, type Period } from "./period";
import { getCategories } from "./repo/categories";
import { getSettings, plannedIncomeFor } from "./repo/settings";
import { getMonthFile, setNegativeBalanceAlert } from "./repo/transactions";

export type AlertOutcome =
  | { status: "ok" }
  | { status: "sent"; balance: number }
  | { status: "already-sent"; balance: number }
  | { status: "disabled"; balance: number }
  | { status: "failed"; balance: number; error: string };

/**
 * Checks a month's available balance after a change. When it first drops below
 * zero, one alert email is sent; the "sent" marker is stored in the month file
 * and cleared once the balance recovers, so each new overdraft alerts again
 * without spamming on every edit while it stays negative.
 */
export async function checkNegativeBalance(period: Period): Promise<AlertOutcome> {
  const [file, categories, settings] = await Promise.all([getMonthFile(period), getCategories(), getSettings()]);
  const summary = summarizeMonth(period, file?.transactions ?? [], categories, plannedIncomeFor(settings, period));
  const { balance } = summary;

  if (balance >= 0) {
    if (file?.negativeBalanceAlert) await setNegativeBalanceAlert(period, () => null);
    return { status: "ok" };
  }
  if (!settings.alerts.enabled) return { status: "disabled", balance };

  // Claim the alert atomically first, so concurrent requests can't both send it.
  const claim = await setNegativeBalanceAlert(period, (current) =>
    current ?? { sentAt: new Date().toISOString(), balance },
  );
  if (claim.previous) return { status: "already-sent", balance };

  const result = await sendEmail(buildAlertEmail(settings.alerts.recipient, period, summary, settings.currency));
  if (!result.ok) {
    // Release the claim so the next change retries the alert.
    await setNegativeBalanceAlert(period, () => null);
    console.error(`[alerts] negative balance email for ${monthKey(period)} failed: ${result.error}`);
    return { status: "failed", balance, error: result.error };
  }
  return { status: "sent", balance };
}

function buildAlertEmail(
  to: string,
  period: Period,
  s: ReturnType<typeof summarizeMonth>,
  currency: string,
) {
  const label = monthLabel(period);
  const m = (n: number) => formatMoney(n, currency);
  const over = s.budgetRows.filter((r) => r.budget > 0 && r.actual > r.budget);
  const appUrl = process.env.APP_URL?.replace(/\/$/, "");

  const rows: [string, string][] = [
    ["Income", m(s.income)],
    ["Expenses", m(s.expenses)],
    ["Savings & investment", m(s.savings)],
    ["Available balance", m(s.balance)],
  ];

  const text = [
    `Your available balance for ${label} is negative: ${m(s.balance)}.`,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    over.length ? `\nOver budget: ${over.map((r) => `${r.name} (${m(r.actual)} of ${m(r.budget)})`).join(", ")}` : "",
    appUrl ? `\nReview it: ${appUrl}/dashboard?month=${monthKey(period)}` : "",
  ].join("\n");

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;color:#191919">
    <h2 style="margin:0 0 8px">Negative balance alert</h2>
    <p style="margin:0 0 16px">Your available balance for <strong>${escapeHtml(label)}</strong> is
      <strong style="color:#b42318">${escapeHtml(m(s.balance))}</strong>.</p>
    <table style="border-collapse:collapse;width:100%">
      ${rows.map(([k, v]) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e7e7e7">${escapeHtml(k)}</td><td style="padding:6px 0;border-bottom:1px solid #e7e7e7;text-align:right">${escapeHtml(v)}</td></tr>`).join("")}
    </table>
    ${over.length ? `<p style="margin:16px 0 0"><strong>Over budget:</strong> ${over.map((r) => escapeHtml(`${r.name} (${m(r.actual)} of ${m(r.budget)})`)).join(", ")}</p>` : ""}
    ${appUrl ? `<p style="margin:16px 0 0"><a href="${escapeHtml(`${appUrl}/dashboard?month=${monthKey(period)}`)}">Open the dashboard</a></p>` : ""}
  </div>`;

  return { to, subject: `Negative balance alert: ${label} (${m(s.balance)})`, html, text };
}

export async function sendTestAlert(to?: string): Promise<{ ok: boolean; message: string }> {
  const settings = await getSettings();
  const recipient = to || settings.alerts.recipient;
  const sentAt = new Date().toLocaleString("en-GB", { timeZone: settings.timezone });
  const result = await sendEmail({
    to: recipient,
    subject: "Expense Tracker: test email",
    text: `This is a test email from Expense Tracker, sent ${sentAt}.\n\nEmail delivery is working. Negative balance alerts are sent to ${settings.alerts.recipient}.`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#191919">
      <h2 style="margin:0 0 8px">Email delivery is working ✓</h2>
      <p style="margin:0 0 8px">This is a test email from Expense Tracker, sent ${escapeHtml(sentAt)}.</p>
      <p style="margin:0;color:#666">Negative balance alerts are sent to <strong>${escapeHtml(settings.alerts.recipient)}</strong>.</p>
    </div>`,
  });
  return result.ok
    ? { ok: true, message: `Test email sent to ${recipient}. Check the inbox (and spam folder).` }
    : { ok: false, message: `Could not send: ${result.error}` };
}
