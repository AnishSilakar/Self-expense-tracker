import "server-only";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../auth/password";
import { usersFileSchema, type User, type UsersFile } from "../schemas";
import { readJson, updateJson } from "../storage/json-store";

const KEY = "users.json";
const empty = (): UsersFile => ({ version: 1, users: [] });

/**
 * Returns all users. On first run (no users.json) the initial account is created
 * from ADMIN_EMAIL / ADMIN_PASSWORD, and its password is stored only as a hash.
 */
export async function getUsers(): Promise<User[]> {
  const file = await readJson(KEY, usersFileSchema);
  if (file && file.users.length > 0) return file.users;
  return seedInitialUser();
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
  return file?.users.find((u) => u.id === id) ?? null;
}

export async function updateUser(
  id: string,
  patch: Partial<Pick<User, "name" | "email" | "passwordHash" | "sessionVersion">>,
) {
  return updateJson(KEY, usersFileSchema, empty, (current) => {
    const index = current.users.findIndex((u) => u.id === id);
    if (index === -1) throw new Error("User not found");
    if (patch.email && current.users.some((u) => u.id !== id && u.email === patch.email)) {
      throw new Error("That email is already in use.");
    }
    const user = { ...current.users[index], ...patch, updatedAt: new Date().toISOString() };
    current.users[index] = user;
    return { next: current, result: user };
  });
}
