import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { databaseUrl, MysqlDriver } from "./mysql-driver";

/**
 * A minimal key/value document store for JSON files.
 *
 * Keys are relative paths such as `settings.json` or `transactions/2026.json`.
 * Every read returns an opaque `etag`; passing it back to `write` makes the write
 * conditional, so two concurrent updates can never silently overwrite each other.
 */
export interface StorageDriver {
  readonly name: "mysql" | "filesystem";
  read(key: string): Promise<{ body: string; etag: string } | null>;
  /**
   * @param etag  the etag from the last read, or `null` when the caller expects the
   *              file not to exist yet. Throws `StorageConflictError` on mismatch.
   */
  write(key: string, body: string, etag: string | null): Promise<void>;
  list(prefix: string): Promise<string[]>;
  remove(key: string): Promise<void>;
}

export class StorageConflictError extends Error {
  constructor(key: string) {
    super(`Concurrent modification detected for "${key}"`);
    this.name = "StorageConflictError";
  }
}

function assertSafeKey(key: string) {
  if (!/^[a-z0-9][a-z0-9/_.-]*\.json$/i.test(key) || key.includes("..")) {
    throw new Error(`Invalid storage key: ${key}`);
  }
}

/* ------------------------------------------------------------------ */
/* Local filesystem (development only)                                 */
/* ------------------------------------------------------------------ */

const fileLocks = new Map<string, Promise<unknown>>();

async function withFileLock<T>(file: string, fn: () => Promise<T>): Promise<T> {
  const previous = fileLocks.get(file) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  fileLocks.set(file, run);
  try {
    return await run;
  } finally {
    if (fileLocks.get(file) === run) fileLocks.delete(file);
  }
}

const hash = (body: string) => createHash("sha256").update(body).digest("hex");

/**
 * On Windows, reading a file while another request renames over it (or the
 * reverse) fails briefly with EPERM/EBUSY/EACCES. Retry those for a moment.
 */
async function retryTransient<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 5 || !(code === "EPERM" || code === "EBUSY" || code === "EACCES")) throw error;
      await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
    }
  }
}

class FileSystemDriver implements StorageDriver {
  readonly name = "filesystem" as const;
  constructor(private readonly root: string) {}

  private file(key: string) {
    assertSafeKey(key);
    return path.join(this.root, ...key.split("/"));
  }

  async read(key: string) {
    try {
      const body = await retryTransient(() => fs.readFile(this.file(key), "utf8"));
      return { body, etag: hash(body) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async write(key: string, body: string, etag: string | null) {
    const file = this.file(key);
    await withFileLock(file, async () => {
      const current = await this.read(key);
      if ((current?.etag ?? null) !== etag) throw new StorageConflictError(key);
      await fs.mkdir(path.dirname(file), { recursive: true });
      // Write to a temp file and rename, so a crash never leaves half a JSON file.
      const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
      await fs.writeFile(tmp, body, "utf8");
      await retryTransient(() => fs.rename(tmp, file));
    });
  }

  async list(prefix: string) {
    const keys: string[] = [];
    const walk = async (dir: string, rel: string) => {
      let entries: import("node:fs").Dirent[];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
      for (const entry of entries) {
        const childRel = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) await walk(path.join(dir, entry.name), childRel);
        else if (entry.name.endsWith(".json")) keys.push(childRel);
      }
    };
    await walk(this.root, "");
    return keys.filter((key) => key.startsWith(prefix)).sort();
  }

  async remove(key: string) {
    const file = this.file(key);
    await fs.rm(file, { force: true });
    // Tidy up folders left empty (e.g. transactions/2025/ after migration, or a deleted user's folder).
    let dir = path.dirname(file);
    while (dir.startsWith(this.root) && dir !== this.root && (await fs.readdir(dir).catch(() => ["keep"])).length === 0) {
      await fs.rmdir(dir).catch(() => undefined);
      dir = path.dirname(dir);
    }
  }
}

/* ------------------------------------------------------------------ */

let driver: StorageDriver | undefined;

/**
 * Production (and any deployment with DATABASE_URL): the MySQL-compatible
 * database, TiDB Cloud. Local development without DATABASE_URL: ./data.
 */
export function getStorage(): StorageDriver {
  if (driver) return driver;

  const forced = process.env.STORAGE_DRIVER;
  const dbUrl = databaseUrl();
  if (forced === "mysql" || (forced !== "filesystem" && dbUrl)) {
    if (!dbUrl) throw new Error("STORAGE_DRIVER=mysql requires DATABASE_URL.");
    driver = new MysqlDriver(dbUrl);
    return driver;
  }

  if (process.env.VERCEL) {
    // Vercel's filesystem is read-only/ephemeral: refuse to silently lose data.
    throw new Error("Persistent storage is not configured. Set DATABASE_URL to your TiDB Cloud (MySQL) connection string.");
  }

  driver = new FileSystemDriver(path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_DIR ?? "data"));
  return driver;
}
