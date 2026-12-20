import "server-only";
import { cache } from "react";
import { defaultSettings } from "../defaults";
import { monthKey, type Period } from "../period";
import { settingsSchema, type Settings } from "../schemas";
import { createJsonIfMissing, readJson, updateJson } from "../storage/json-store";

const KEY = "settings.json";

export const getSettings = cache(async (): Promise<Settings> => {
  const stored = await readJson(KEY, settingsSchema);
  if (stored) return stored;
  const seeded = defaultSettings(new Date().toISOString());
  await createJsonIfMissing(KEY, settingsSchema, seeded);
  return (await readJson(KEY, settingsSchema)) ?? seeded;
});

export function plannedIncomeFor(settings: Settings, period: Period) {
  return settings.monthlyIncome[monthKey(period)] ?? settings.defaultMonthlyIncome;
}

export async function updateSettings(mutate: (current: Settings) => Settings) {
  return updateJson(
    KEY,
    settingsSchema,
    () => defaultSettings(new Date().toISOString()),
    (current) => {
      const next = { ...mutate(current), updatedAt: new Date().toISOString() };
      return { next, result: next };
    },
  );
}
