import "server-only";
import { cache } from "react";
import { getCurrentUser, type SessionUser } from "../auth/session";
import { getUsers } from "../repo/users";
import { getStorage, StorageConflictError } from "./driver";

/**
 * Per-user data. Every user's settings, categories, transactions and loans
 * live under their own folder:
 *
 *   users/<userId>/settings.json
 *   users/<userId>/categories.json
 *   users/<userId>/transactions/2026.json
 *   users/<userId>/loans/loan_001.json
 *
 * The folder is chosen from the signed-in session on the server, never from
 * request input, so one user can never read or write another user's data.
 * users.json (accounts) stays shared at the root.
 */
export const userDataPrefix = (userId: string) => {
  if (!/^[a-z0-9-]+$/i.test(userId)) throw new Error("Invalid user id.");
  return `users/${userId.toLowerCase()}/`;
};

export type DataScope = { prefix: string; user: SessionUser; key: (path: string) => string };

/** The signed-in user's data folder. Throws when nobody is signed in. */
export const dataScope = cache(async (): Promise<DataScope> => {
  const user = await getCurrentUser();
  if (!user) throw new Error("Not signed in.");
  await migrateSingleUserData();
  const prefix = userDataPrefix(user.id);
  return { prefix, user, key: (path: string) => `${prefix}${path}` };
});

/* ---------------- one-time migration from the single-user layout ---------------- */

const LEGACY_PREFIXES = ["settings.json", "categories.json", "transactions/", "loans/"];
let migration: Promise<void> | null = null;

/**
 * Before multi-user support, data lived at the store's root. It belongs to the
 * original account (the first user in users.json), so it is moved into that
 * user's folder: every file is copied first (create-only, never overwriting),
 * then the originals are deleted. Safe to run concurrently or repeatedly.
 */
function migrateSingleUserData() {
  migration ??= runMigration().catch((error) => {
    migration = null; // retry on the next request
    throw error;
  });
  return migration;
}

async function runMigration() {
  const storage = getStorage();
  const keys = (await Promise.all(LEGACY_PREFIXES.map((p) => storage.list(p))))
    .flat()
    .filter((k) => LEGACY_PREFIXES.some((p) => (p.endsWith("/") ? k.startsWith(p) : k === p)));
  if (keys.length === 0) return;

  const owner = (await getUsers())[0];
  if (!owner) return;
  const prefix = userDataPrefix(owner.id);

  for (const key of keys) {
    const found = await storage.read(key);
    if (!found) continue;
    try {
      await storage.write(`${prefix}${key}`, found.body, null);
    } catch (error) {
      // Already copied (by another request or an earlier attempt): keep that copy.
      if (!(error instanceof StorageConflictError)) throw error;
    }
  }
  for (const key of keys) await storage.remove(key);
  console.info(`[storage] moved ${keys.length} single-user file(s) into ${prefix}`);
}
