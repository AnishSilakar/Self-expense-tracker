"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDummyHash, verifyPassword } from "@/lib/auth/password";
import { clearFailures, isRateLimited, recordFailure } from "@/lib/auth/rate-limit";
import { createSession, destroySession } from "@/lib/auth/session";
import { findUserByEmail, getUsers } from "@/lib/repo/users";

export type LoginState = { error?: string; email?: string };

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password.").max(200),
  next: z.string().optional(),
});

function safeNext(value: string | undefined) {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/dashboard";
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") || undefined,
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const key = `${ip}:${parsed.data.email}`;
  if (isRateLimited(key)) {
    return { error: "Too many failed attempts. Try again in 15 minutes.", email };
  }

  try {
    if ((await getUsers()).length === 0) {
      return { error: "No account exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in the environment, then redeploy.", email };
    }

    const user = await findUserByEmail(parsed.data.email);
    // Always run one hash comparison so response time doesn't reveal whether the email exists.
    const valid = await verifyPassword(parsed.data.password, user?.passwordHash ?? (await getDummyHash()));
    if (!user || !valid) {
      recordFailure(key);
      return { error: "Incorrect email or password.", email };
    }

    if (user.disabled) {
      return { error: "This account has been disabled. Ask the administrator to re-enable it.", email };
    }
    clearFailures(key);
    await createSession(user);
  } catch (error) {
    console.error("[login] failed:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return { error: `Sign-in failed because of a server configuration problem: ${message.slice(0, 200)}`, email };
  }
  redirect(safeNext(parsed.data.next));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
