import "server-only";
import { escapeHtml, sendEmail, type EmailResult } from "./email";

/**
 * Emails a user their sign-in email and temporary password, after an admin
 * creates the account or resets its password. The password is temporary: the
 * app asks the user to replace it right after signing in.
 */
export async function sendAccountEmail(input: {
  kind: "created" | "reset";
  name: string;
  email: string;
  password: string;
  adminName: string;
}): Promise<EmailResult> {
  const appUrl = process.env.APP_URL?.replace(/\/$/, "");
  const loginUrl = appUrl ? `${appUrl}/login` : null;
  const intro =
    input.kind === "created"
      ? `${input.adminName} has created an Expense Tracker account for you.`
      : `${input.adminName} has reset your Expense Tracker password.`;
  const subject = input.kind === "created" ? "Your Expense Tracker account" : "Your Expense Tracker password was reset";

  const text = [
    `Hi ${input.name},`,
    "",
    intro,
    "",
    `Email: ${input.email}`,
    `Temporary password: ${input.password}`,
    loginUrl ? `Sign in: ${loginUrl}` : "",
    "",
    "After signing in, go to Profile & Settings and choose your own password. Until you do, the app will remind you.",
    "If you did not expect this email, tell the administrator.",
  ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n");

  const row = (label: string, value: string, mono = false) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#555">${escapeHtml(label)}</td><td style="padding:6px 0;${mono ? "font-family:Consolas,monospace;font-size:16px;letter-spacing:1px" : ""}"><strong>${escapeHtml(value)}</strong></td></tr>`;

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;color:#191919">
    <h2 style="margin:0 0 8px">${escapeHtml(subject)}</h2>
    <p style="margin:0 0 12px">Hi ${escapeHtml(input.name)},</p>
    <p style="margin:0 0 16px">${escapeHtml(intro)}</p>
    <table style="border-collapse:collapse;margin:0 0 16px">
      ${row("Email", input.email)}
      ${row("Temporary password", input.password, true)}
    </table>
    ${loginUrl ? `<p style="margin:0 0 16px"><a href="${escapeHtml(loginUrl)}" style="display:inline-block;background:#059669;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Sign in</a></p>` : ""}
    <p style="margin:0 0 8px">After signing in, go to <strong>Profile &amp; Settings</strong> and choose your own password.</p>
    <p style="margin:0;color:#666;font-size:12px">If you did not expect this email, tell the administrator.</p>
  </div>`;

  return sendEmail({ to: input.email, subject, html, text });
}
