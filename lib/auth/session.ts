import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { findUserById } from "../repo/users";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, signSession, verifySession } from "./token";

export type SessionUser = { id: string; name: string; email: string; role: "admin" | "user"; mustChangePassword: boolean };

export async function createSession(user: { id: string; sessionVersion: number }) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const token = await signSession({ uid: user.id, sv: user.sessionVersion, exp });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * Data Access Layer entry point. Verifies the signed cookie AND that the user
 * still exists with the same session version (a password change logs out
 * every other session). Deduplicated per request.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const payload = await verifySession(token);
  if (!payload) return null;
  const user = await findUserById(payload.uid);
  if (!user || user.sessionVersion !== payload.sv || user.disabled) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, mustChangePassword: !!user.mustChangePassword };
});

/** Use in every protected page and Server Action. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Use in every admin-only page and Server Action. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard");
  return user;
}
