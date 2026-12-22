import "server-only";
import { cache } from "react";
import { defaultSettings } from "../defaults";
import { monthKey, type Period } from "../period";
import { settingsSchema, type Settings } from "../schemas";
import { createJsonIfMissing, readJson, updateJson } from "../storage/json-store";
import { dataScope } from "../storage/scope";

/** users/<id>/settings.json */
const settingsKey = async () => (await dataScope()).key("settings.json");

/** A new user's alerts go to their own email; the original account keeps ALERT_EMAIL_TO. */
async function seed() {
  const { user } = await dataScope();
  const settings = defaultSettings(new Date().toISOString());
  const isOriginalAccount = !!process.env.ADMIN_EMAIL && user.email === process.env.ADMIN_EMAIL.trim().toLowerCase();
  return isOriginalAccount ? settings : { ...settings, alerts: { ...settings.alerts, recipient: user.email } };
}

export const getSettings = cache(async (): Promise<Settings> => {
  const key = await settingsKey();
  const stored = await readJson(key, settingsSchema);
  if (stored) return stored;
  const seeded = await seed();
  await createJsonIfMissing(key, settingsSchema, seeded);
  return (await readJson(key, settingsSchema)) ?? seeded;
});

export function plannedIncomeFor(settings: Settings, period: Period) {
  return settings.monthlyIncome[monthKey(period)] ?? settings.defaultMonthlyIncome;
}

export async function updateSettings(mutate: (current: Settings) => Settings) {
  const initial = await seed();
  return updateJson(
    await settingsKey(),
    settingsSchema,
    () => initial,
    (current) => {
      const next = { ...mutate(current), updatedAt: new Date().toISOString() };
      return { next, result: next };
    },
  );
}
