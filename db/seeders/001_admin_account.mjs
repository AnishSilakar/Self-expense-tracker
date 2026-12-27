/**
 * Creates the first admin account from ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME,
 * if no account exists yet. Only the password hash is stored.
 */
export const description = "Admin account from ADMIN_EMAIL / ADMIN_PASSWORD";

export async function run({ docs, hashPassword, randomUUID, log }) {
  const existing = await docs.get("users.json");
  if (existing?.users?.length) return log(`skipped: ${existing.users.length} account(s) already exist`);

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD to seed the admin account.");
  if (password.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters.");

  const now = new Date().toISOString();
  const user = {
    id: randomUUID(),
    name: process.env.ADMIN_NAME?.trim() || "Admin",
    email,
    passwordHash: await hashPassword(password),
    sessionVersion: 0,
    role: "admin",
    createdAt: now,
    updatedAt: now,
  };
  const created = await docs.create("users.json", { version: 1, users: [user] });
  log(created ? `created admin ${email}` : "skipped: users.json was created meanwhile");
}
