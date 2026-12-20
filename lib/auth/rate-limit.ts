import "server-only";

/**
 * Best-effort, per-instance login throttle (5 failures / 15 min per key).
 * Serverless instances don't share memory, so this slows down brute force
 * rather than guaranteeing a global limit; the scrypt cost does the rest.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const failures = new Map<string, { count: number; first: number }>();

export function isRateLimited(key: string) {
  const entry = failures.get(key);
  if (!entry) return false;
  if (Date.now() - entry.first > WINDOW_MS) {
    failures.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

export function recordFailure(key: string) {
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || now - entry.first > WINDOW_MS) failures.set(key, { count: 1, first: now });
  else entry.count += 1;
  if (failures.size > 10_000) failures.clear();
}

export function clearFailures(key: string) {
  failures.delete(key);
}
