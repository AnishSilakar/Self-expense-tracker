import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

export type EmailResult = { ok: true; id?: string } | { ok: false; error: string };
export type EmailMessage = { to: string; subject: string; html: string; text: string };

/** Which provider is configured: SMTP (e.g. Gmail) takes priority over Resend. */
export function emailProvider(): "smtp" | "resend" | null {
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return "smtp";
  if (process.env.RESEND_API_KEY) return "resend";
  return null;
}

/** Human-readable description of the configured sender (no secrets). */
export function emailProviderLabel() {
  const provider = emailProvider();
  if (provider === "smtp") return `SMTP (${smtpConfig().host}) as ${fromAddress()}`;
  if (provider === "resend") return `Resend as ${fromAddress()}`;
  return null;
}

function smtpConfig() {
  const port = Number(process.env.SMTP_PORT || 465);
  return {
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    // Port 465 uses implicit TLS; 587 upgrades with STARTTLS.
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
  };
}

function fromAddress() {
  const configured = process.env.EMAIL_FROM || process.env.ALERT_EMAIL_FROM;
  if (configured) return configured;
  if (emailProvider() === "smtp") return `Expense Tracker <${process.env.SMTP_USER}>`;
  return "Expense Tracker <onboarding@resend.dev>";
}

let transporter: Transporter | undefined;
function getTransporter() {
  transporter ??= nodemailer.createTransport({
    ...smtpConfig(),
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporter;
}

export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  const provider = emailProvider();
  if (provider === "smtp") return sendViaSmtp(message);
  if (provider === "resend") return sendViaResend(message);
  return { ok: false, error: "No email provider is configured. Set SMTP_USER and SMTP_PASS (or RESEND_API_KEY)." };
}

async function sendViaSmtp(message: EmailMessage): Promise<EmailResult> {
  try {
    const info = await getTransporter().sendMail({ from: fromAddress(), ...message });
    if (info.rejected?.length) return { ok: false, error: `Recipient rejected: ${info.rejected.join(", ")}` };
    return { ok: true, id: info.messageId };
  } catch (error) {
    return { ok: false, error: describeSmtpError(error) };
  }
}

/** Checks SMTP login without sending anything. */
export async function verifyEmailConnection(): Promise<EmailResult> {
  const provider = emailProvider();
  if (provider !== "smtp") {
    return provider === "resend"
      ? { ok: true }
      : { ok: false, error: "No email provider is configured." };
  }
  try {
    await getTransporter().verify();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describeSmtpError(error) };
  }
}

function describeSmtpError(error: unknown) {
  const e = error as { code?: string; responseCode?: number; message?: string };
  if (e.code === "EAUTH" || e.responseCode === 535) {
    return "SMTP login failed. For Gmail, SMTP_PASS must be a 16-character App Password (Google Account → Security → 2-Step Verification → App passwords), not your normal password.";
  }
  if (e.code === "ETIMEDOUT" || e.code === "ECONNECTION" || e.code === "ESOCKET") {
    return `Could not connect to the SMTP server (${e.code}). Check SMTP_HOST / SMTP_PORT.`;
  }
  return e.message ?? "Unknown SMTP error";
}

async function sendViaResend(message: EmailMessage): Promise<EmailResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromAddress(), to: [message.to], subject: message.subject, html: message.html, text: message.text }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) return { ok: false, error: data.message ?? `Resend responded with ${res.status}` };
    return { ok: true, id: data.id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown email error" };
  }
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
