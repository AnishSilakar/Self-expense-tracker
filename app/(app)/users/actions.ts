"use server";

import { randomInt } from "node:crypto";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { createUser, deleteUser, findUserById, resetUserPassword, updateUser } from "@/lib/repo/users";

export type UserFormState = {
  ok?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  /** shown once, right after it is generated */
  tempPassword?: string;
};

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
function generatePassword(length = 14) {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

const name = z.string().trim().min(1, "Enter a name.").max(80, "Keep it under 80 characters.");
const email = z.string().trim().toLowerCase().email("Enter a valid email.").max(200);
const role = z.enum(["admin", "user"], { message: "Choose a role." });
const optionalPassword = z
  .string()
  .max(200)
  .refine((v) => v === "" || v.length >= 10, "Use at least 10 characters, or leave blank to generate one.");

function fieldErrors(issues: z.core.$ZodIssue[]) {
  const out: Record<string, string> = {};
  for (const issue of issues) out[String(issue.path[0])] ??= issue.message;
  return out;
}

const message = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");

export async function createUserAction(_prev: UserFormState, formData: FormData): Promise<UserFormState> {
  await requireAdmin();
  const values = Object.fromEntries(["name", "email", "role"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = z.object({ name, email, role, password: optionalPassword }).safeParse({ ...values, password: String(formData.get("password") ?? "") });
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error.issues), values };

  const password = parsed.data.password || generatePassword();
  try {
    await createUser({ name: parsed.data.name, email: parsed.data.email, role: parsed.data.role, password });
  } catch (error) {
    return { error: message(error), values };
  }
  refresh();
  return {
    ok: `Account created for ${parsed.data.email}. They will be asked to choose their own password after signing in.`,
    tempPassword: password,
  };
}

export async function updateUserAction(id: string, _prev: UserFormState, formData: FormData): Promise<UserFormState> {
  const admin = await requireAdmin();
  const values = Object.fromEntries(["name", "email", "role"].map((k) => [k, String(formData.get(k) ?? "")]));
  const disabled = formData.get("disabled") === "1";
  const parsed = z.object({ name, email, role }).safeParse(values);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error.issues), values };

  const target = await findUserById(id);
  if (!target) return { error: "User not found." };
  if (id === admin.id && (parsed.data.role !== "admin" || disabled)) {
    return { error: "You can't remove your own admin role or disable your own account.", values };
  }
  try {
    await updateUser(id, {
      ...parsed.data,
      disabled,
      // Disabling signs the user out everywhere.
      ...(disabled && !target.disabled ? { sessionVersion: target.sessionVersion + 1 } : {}),
    });
  } catch (error) {
    return { error: message(error), values };
  }
  refresh();
  return { ok: "Account updated." };
}

export async function resetPasswordAction(id: string, _prev: UserFormState, formData: FormData): Promise<UserFormState> {
  const admin = await requireAdmin();
  if (id === admin.id) return { error: "Change your own password under Profile & Settings." };
  const parsed = optionalPassword.safeParse(String(formData.get("password") ?? ""));
  if (!parsed.success) return { fieldErrors: { password: parsed.error.issues[0].message } };
  const password = parsed.data || generatePassword();
  try {
    await resetUserPassword(id, password);
  } catch (error) {
    return { error: message(error) };
  }
  return { ok: "Password reset. The user has been signed out and must choose a new password after signing in.", tempPassword: password };
}

export async function deleteUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id || id === admin.id) throw new Error("You can't delete your own account.");
  await deleteUser(id);
  redirect("/users?saved=deleted");
}
