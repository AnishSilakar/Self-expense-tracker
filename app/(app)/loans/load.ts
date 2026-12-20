import "server-only";
import { requireUser } from "@/lib/auth/session";
import { todayIn } from "@/lib/period";
import { getSettings } from "@/lib/repo/settings";

/** Signed-in check plus the currency and today's date in the configured timezone. */
export async function loanContext() {
  await requireUser();
  const settings = await getSettings();
  return { currency: settings.currency, today: todayIn(settings.timezone).date };
}
