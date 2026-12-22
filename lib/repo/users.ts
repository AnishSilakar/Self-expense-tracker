import "server-only";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../auth/password";
import { usersFileSchema, type User, type UsersFile } from "../schemas";
import { getStorage } from "../storage/driver";
import { readJson, updateJson } from "../storage/json-store";

const KEY = "users.json";
const empty = (): UsersFile => ({ version: 1, users: [] });

export type Role = "admin" | "user";

/**
 * Files from the single-user version have no roles: the first (original)
 * account is the admin there. Roles are stored explicitly on the next write.
 */
function withRoles(users: User[]): (User & { role: Role })[] {
  const hasAdmin = users.some((u) => u.role === "admin");
  return users.map((u, i) => ({ ...u, role: u.role ?? (!hasAdmin && i === 0 ? "admin" : "user") }));
}

/**
 * Returns all users. On first run (no users.json) the initial admin account is
 * created from ADMIN_EMAIL / ADMIN_PASSWORD, and its password is stored only as a hash.
 */
export async function getUsers() {
  const file = await readJson(KEY, usersFileSchema);
  if (file && file.users.length > 0) return withRoles(file.users);
  return withRoles(await seedInitialUser());
}

async function seedInitialUser(): Promise<User[]> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return [];
  if (password.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters.");

  const passwordHash = await hashPassword(password);
  return updateJson(KEY, usersFileSchema, empty, (current) => {
    if (current.users.length > 0) return { next: current, result: current.users };
    const now = new Date().toISOString();
    const user: User = {
      id: randomUUID(),
      name: process.env.ADMIN_NAME?.trim() || "Anish Silakar",
      email,
      passwordHash,
      sessionVersion: 0,
      role: "admin",
      createdAt: now,
      updatedAt: now,
    };
    return { next: { ...current, users: [user] }, result: [user] };
  });
}

export async function findUserByEmail(email: string) {
  const users = await getUsers();
  return users.find((u) => u.email === email.trim().toLowerCase()) ?? null;
}

export async function findUserById(id: string) {
  const file = await readJson(KEY, usersFileSchema);
  return withRoles(file?.users ?? []).find((u) => u.id === id) ?? null;
}

/** Mutates users.json with roles made explicit, and checks that an active admin remains. */
function updateUsers<R>(mutate: (users: (User & { role: Role })[]) => R) {
  return updateJson(KEY, usersFileSchema, empty, (current) => {
    const users = withRoles(current.users);
    const result = mutate(users);
    if (!users.some((u) => u.role === "admin" && !u.disabled)) {
      throw new Error("At least one active admin account must remain.");
    }
    return { next: { ...current, users }, result };
  });
}

function assertEmailFree(users: User[], email: string, exceptId?: string) {
  if (users.some((u) => u.id !== exceptId && u.email === email)) throw new Error("That email is already in use.");
}

export async function updateUser(
  id: string,
  patch: Partial<Pick<User, "name" | "email" | "passwordHash" | "sessionVersion" | "role" | "disabled" | "mustChangePassword">>,
) {
  return updateUsers((users) => {
    const index = users.findIndex((u) => u.id === id);
    if (index === -1) throw new Error("User not found");
    if (patch.email) assertEmailFree(users, patch.email, id);
    const user = { ...users[index], ...patch, updatedAt: new Date().toISOString() };
    users[index] = user as User & { role: Role };
    return user;
  });
}

/* ---------------- admin: user management ---------------- */

export async function createUser(input: { name: string; email: string; password: string; role: Role }) {
  const passwordHash = await hashPassword(input.password);
  return updateUsers((users) => {
    assertEmailFree(users, input.email);
    const now = new Date().toISOString();
    const user = {
      id: randomUUID(),
      name: input.name,
      email: input.email,
      passwordHash,
      sessionVersion: 0,
      role: input.role,
      disabled: false,
      mustChangePassword: true,
      createdAt: now,
      updatedAt: now,
    };
    users.push(user);
    return user;
  });
}

/** Sets a new temporary password and signs the user out everywhere. */
export async function resetUserPassword(id: string, password: string) {
  const passwordHash = await hashPassword(password);
  return updateUsers((users) => {
    const user = users.find((u) => u.id === id);
    if (!user) throw new Error("User not found");
    Object.assign(user, { passwordHash, sessionVersion: user.sessionVersion + 1, mustChangePassword: true, updatedAt: new Date().toISOString() });
    return user;
  });
}

/** Deletes the account and every file in its data folder. */
export async function deleteUser(id: string) {
  const removed = await updateUsers((users) => {
    const index = users.findIndex((u) => u.id === id);
    if (index === -1) throw new Error("User not found");
    return users.splice(index, 1)[0];
  });
  const storage = getStorage();
  const prefix = `users/${removed.id.toLowerCase()}/`;
  const keys = await storage.list(prefix);
  for (const key of keys) await storage.remove(key);
  return { user: removed, files: keys.length };
}
