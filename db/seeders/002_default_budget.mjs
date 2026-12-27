/**
 * Gives every account the default budget setup if it has none yet:
 * settings (NPR 80,000 income, alerts) and the default categories
 * (Daily 55%, Clothes & Entertainment 5%, Loan & Interest 10%,
 * Travel & Festival Savings 15%, Future Savings/Investment 15%, Salary, Other Income).
 * Uses the same defaults as the app (lib/defaults.ts). Never overwrites.
 */
export const description = "Default settings and categories for every account";

export async function run({ docs, lib, log }) {
  const { defaultSettings, defaultCategories } = await lib("lib/defaults.ts");
  const users = (await docs.get("users.json"))?.users ?? [];
  if (!users.length) return log("skipped: no accounts yet");
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

  for (const user of users) {
    const prefix = `users/${user.id.toLowerCase()}/`;
    const now = new Date().toISOString();
    const settings = defaultSettings(now);
    // As in the app: the original account keeps ALERT_EMAIL_TO; others get their own email.
    if (user.email !== adminEmail) settings.alerts.recipient = user.email;
    const s = await docs.create(`${prefix}settings.json`, settings);
    const c = await docs.create(`${prefix}categories.json`, defaultCategories(now));
    log(`${user.email}: settings ${s ? "created" : "kept"}, categories ${c ? "created" : "kept"}`);
  }
}
