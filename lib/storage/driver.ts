import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  BlobPreconditionFailedError,
  del,
  get,
  list,
  put,
} from "@vercel/blob";

/**
 * A minimal key/value document store for JSON files.
 *
 * Keys are relative paths such as `settings.json` or `transactions/2026/01.json`.
 * Every read returns an opaque `etag`; passing it back to `write` makes the write
 * conditional, so two concurrent updates can never silently overwrite each other.
 */
export interface StorageDriver {
  readonly name: "blob" | "filesystem";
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
/* Vercel Blob (production)                                            */
/* ------------------------------------------------------------------ */

class BlobDriver implements StorageDriver {
  readonly name = "blob" as const;
  constructor(
    private readonly prefix: string,
    /** Omitted when the store is connected via BLOB_STORE_ID: the SDK then uses Vercel's OIDC token. */
    private readonly token?: string,
  ) {}

  private pathname(key: string) {
    assertSafeKey(key);
    return `${this.prefix}${key}`;
  }

  async read(key: string) {
    // useCache: false bypasses the CDN so we always see the latest write.
    const result = await get(this.pathname(key), {
      access: "private",
      useCache: false,
      token: this.token,
    });
    if (!result || result.statusCode !== 200) return null;
    const body = await new Response(result.stream).text();
    return { body, etag: result.blob.etag };
  }

  async write(key: string, body: string, etag: string | null) {
    try {
      await put(this.pathname(key), body, {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        cacheControlMaxAge: 60,
        token: this.token,
        // Existing file: only overwrite the exact version we read.
        // New file: refuse to overwrite if someone else created it first.
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
      });
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError) {
        throw new StorageConflictError(key);
      }
      // A create (allowOverwrite: false) fails if another request created the file
      // first. The SDK has no dedicated error for that, so confirm by re-reading.
      if (!etag && (await this.read(key).catch(() => null))) {
        throw new StorageConflictError(key);
      }
      throw error;
    }
  }

  async list(prefix: string) {
    const keys: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({
        prefix: `${this.prefix}${prefix}`,
        cursor,
        limit: 1000,
        token: this.token,
      });
      for (const blob of page.blobs) keys.push(blob.pathname.slice(this.prefix.length));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return keys;
  }

  async remove(key: string) {
    await del(this.pathname(key), { token: this.token });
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

class FileSystemDriver implements StorageDriver {
  readonly name = "filesystem" as const;
  constructor(private readonly root: string) {}

  private file(key: string) {
    assertSafeKey(key);
    return path.join(this.root, ...key.split("/"));
  }

  async read(key: string) {
    try {
      const body = await fs.readFile(this.file(key), "utf8");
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
      await fs.rename(tmp, file);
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
    await fs.rm(this.file(key), { force: true });
  }
}

/* ------------------------------------------------------------------ */

let driver: StorageDriver | undefined;

/**
 * The store's read-write token. Vercel names it BLOB_READ_WRITE_TOKEN by default,
 * but a custom prefix chosen when connecting the store renames it
 * (e.g. STORAGE_READ_WRITE_TOKEN), so also accept any variable whose value is a
 * Blob read-write token.
 */
export function findBlobToken(): string | undefined {
  if (process.env.BLOB_READ_WRITE_TOKEN) return process.env.BLOB_READ_WRITE_TOKEN;
  return Object.entries(process.env).find(
    ([key, value]) => key.endsWith("_READ_WRITE_TOKEN") && value?.startsWith("vercel_blob_rw_"),
  )?.[1];
}

/** Connecting a store sets a read-write token, or a store id used with OIDC. */
export function hasBlobStore() {
  return !!(findBlobToken() || process.env.BLOB_STORE_ID);
}

export function getStorage(): StorageDriver {
  if (driver) return driver;

  const token = findBlobToken();
  const forced = process.env.STORAGE_DRIVER;

  if (forced === "blob" || (forced !== "filesystem" && hasBlobStore())) {
    if (!hasBlobStore()) throw new Error("STORAGE_DRIVER=blob requires BLOB_READ_WRITE_TOKEN or BLOB_STORE_ID.");
    const prefix = (process.env.BLOB_PATH_PREFIX ?? "expense-tracker/data/").replace(/^\/+/, "");
    driver = new BlobDriver(prefix.endsWith("/") ? prefix : `${prefix}/`, token);
    return driver;
  }

  if (process.env.VERCEL) {
    // Vercel's filesystem is read-only/ephemeral: refuse to silently lose data.
    throw new Error(
      "Persistent storage is not configured. Connect a private Vercel Blob store to this project.",
    );
  }

  driver = new FileSystemDriver(path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_DIR ?? "data"));
  return driver;
}
