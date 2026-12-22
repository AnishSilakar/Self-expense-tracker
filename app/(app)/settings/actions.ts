"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { sendTestAlert } from "@/lib/alerts";
import { verifyEmailConnection } from "@/lib/email";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, requireUser } from "@/lib/auth/session";
import { updateSettings } from "@/lib/repo/settings";
import { findUserById, updateUser } from "@/lib/repo/users";

export type FormState = { ok?: string; error?: string };

const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
});

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse({ name: formData.get("name"), email: formData.get("email") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await updateUser(user.id, parsed.data);
  } catch (error) {
    return { error: (error as Error).message };
  }
  refresh();
  return { ok: "Profile updated." };
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password."),
    next: z.string().min(10, "Use at least 10 characters.").max(200),
    confirm: z.string(),
  })
  .refine((d) => d.next === d.confirm, { message: "The new passwords don't match.", path: ["confirm"] });

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireUser();
  const parsed = passwordSchema.safeParse({
    current: formData.get("current"),
    next: formData.get("next"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const user = await findUserById(session.id);
  if (!user || !(await verifyPassword(parsed.data.current, user.passwordHash))) {
    return { error: "Your current password is incorrect." };
  }
  const updated = await updateUser(user.id, {
    passwordHash: await hashPassword(parsed.data.next),
    sessionVersion: user.sessionVersion + 1, // signs out every other device
    mustChangePassword: false,
  });
  await createSession(updated); // keep this device signed in
  return { ok: "Password changed. Other devices have been signed out." };
}

const alertSchema = z.object({
  recipient: z.string().trim().toLowerCase().email("Enter a valid email."),
  enabled: z.boolean(),
});

export async function updateAlertsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = alertSchema.safeParse({ recipient: formData.get("recipient"), enabled: formData.get("enabled") === "on" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await updateSettings((s) => ({ ...s, alerts: parsed.data }));
  refresh();
  return { ok: "Alert settings saved." };
}

export async function sendTestEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const to = z.string().trim().toLowerCase().email("Enter a valid email to send the test to.").safeParse(formData.get("testTo"));
  if (!to.success) return { error: to.error.issues[0].message };
  const result = await sendTestAlert(to.data);
  return result.ok ? { ok: result.message } : { error: result.message };
}

export async function verifyEmailAction(): Promise<FormState> {
  await requireUser();
  const result = await verifyEmailConnection();
  return result.ok ? { ok: "SMTP login succeeded. The server accepted the credentials." } : { error: result.error };
}

const prefsSchema = z.object({
  currency: z.string().trim().min(1, "Enter a currency code.").max(8),
  timezone: z.string().refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Unknown timezone."),
});

export async function updatePreferencesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const parsed = prefsSchema.safeParse({ currency: formData.get("currency"), timezone: formData.get("timezone") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await updateSettings((s) => ({ ...s, currency: parsed.data.currency.toUpperCase(), timezone: parsed.data.timezone }));
  refresh();
  return { ok: "Preferences saved." };
}
