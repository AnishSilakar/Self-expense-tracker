import "server-only";
import type { z } from "zod";
import { getStorage, StorageConflictError } from "./driver";

export class DataValidationError extends Error {
  constructor(key: string, detail: string) {
    super(`Stored data in "${key}" is invalid: ${detail}`);
    this.name = "DataValidationError";
  }
}

function parse<S extends z.ZodType>(key: string, schema: S, body: string): z.infer<S> {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new DataValidationError(key, "not valid JSON");
  }
  const result = schema.safeParse(raw);
  if (!result.success) throw new DataValidationError(key, result.error.issues[0]?.message ?? "schema mismatch");
  return result.data;
}

export async function readJson<S extends z.ZodType>(key: string, schema: S): Promise<z.infer<S> | null> {
  const found = await getStorage().read(key);
  return found ? parse(key, schema, found.body) : null;
}

/**
 * Read-modify-write with validation and optimistic concurrency.
 *
 * `mutate` receives the current document (or `initial()` if the file does not exist)
 * and returns the next document plus a result value. The next document is validated
 * against the schema before it is written. On a concurrent write the whole cycle is
 * retried against the fresh copy, so no update is ever lost.
 */
export async function updateJson<S extends z.ZodType, R>(
  key: string,
  schema: S,
  initial: () => z.infer<S>,
  mutate: (current: z.infer<S>) => { next: z.infer<S>; result: R } | Promise<{ next: z.infer<S>; result: R }>,
): Promise<R> {
  const storage = getStorage();
  for (let attempt = 0; attempt < 5; attempt++) {
    const found = await storage.read(key);
    const current = found ? parse(key, schema, found.body) : initial();
    const { next, result } = await mutate(structuredClone(current));
    const validated = schema.safeParse(next);
    if (!validated.success) {
      throw new DataValidationError(key, validated.error.issues[0]?.message ?? "schema mismatch");
    }
    try {
      await storage.write(key, JSON.stringify(validated.data, null, 2), found?.etag ?? null);
      return result;
    } catch (error) {
      if (!(error instanceof StorageConflictError)) throw error;
      await new Promise((r) => setTimeout(r, 50 * (attempt + 1) + Math.random() * 50));
    }
  }
  throw new Error(`Could not save "${key}" after several attempts. Please try again.`);
}

/** Write a document only if it does not exist yet (used for seeding). */
export async function createJsonIfMissing<S extends z.ZodType>(key: string, schema: S, value: z.infer<S>) {
  const storage = getStorage();
  if (await storage.read(key)) return;
  try {
    await storage.write(key, JSON.stringify(schema.parse(value), null, 2), null);
  } catch (error) {
    if (!(error instanceof StorageConflictError)) throw error; // someone else seeded it first
  }
}
