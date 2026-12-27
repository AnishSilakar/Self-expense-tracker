import "server-only";
import { createHash } from "node:crypto";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import { StorageConflictError, type StorageDriver } from "./driver";

/**
 * MySQL-compatible storage (TiDB Cloud Serverless, PlanetScale, MySQL 8).
 *
 * The app keeps JSON as its data format: each document (users.json,
 * users/<id>/transactions/2026.json, users/<id>/loans/loan_001.json, …) is one
 * row of a single table, keyed by its path. Optimistic concurrency uses a
 * SHA-256 etag column: an update only succeeds `WHERE etag = <the etag read>`,
 * and a create only succeeds if the key does not exist yet.
 */
const TABLE = "app_documents";

const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS ${TABLE} (
  doc_key   VARCHAR(512) NOT NULL,
  body      LONGTEXT     NOT NULL,
  etag      CHAR(64)     NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (doc_key)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_bin`;

const etagOf = (body: string) => createHash("sha256").update(body).digest("hex");

/** Pool shared across hot reloads and requests on one server instance. */
const globalPool = globalThis as unknown as { __expenseTrackerPool?: Pool };

export function databaseUrl() {
  return process.env.DATABASE_URL || process.env.TIDB_DATABASE_URL || undefined;
}

function createPool(url: string): Pool {
  const parsed = new URL(url);
  const local = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
  const ssl = parsed.searchParams.get("ssl") ?? parsed.searchParams.get("sslaccept");
  // TiDB Cloud Serverless only accepts TLS connections; its certificate is
  // publicly trusted, so Node's default CA bundle verifies it.
  const useTls = ssl !== "false" && ssl !== "0" && (!local || ssl === "true");
  return mysql.createPool({
    host: parsed.hostname,
    port: Number(parsed.port || 4000),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")) || undefined,
    ssl: useTls ? { minVersion: "TLSv1.2", rejectUnauthorized: true } : undefined,
    // Serverless functions: keep the pool small; idle connections are closed.
    connectionLimit: 5,
    maxIdle: 2,
    idleTimeout: 60_000,
    enableKeepAlive: true,
    charset: "utf8mb4",
    // affectedRows counts matched rows, so an UPDATE whose etag matched but whose
    // body is unchanged still reports 1 (TiDB and MySQL both support this flag).
    flags: ["FOUND_ROWS"],
  });
}

/** The one-time copy from Vercel Blob failed; the message says what to do. */
export class ImportError extends Error {
  name = "ImportError";
}

export class MysqlDriver implements StorageDriver {
  readonly name = "mysql" as const;
  private ready: Promise<void> | null = null;

  constructor(private readonly url: string, private readonly importFrom?: () => StorageDriver | null) {}

  private get pool() {
    return (globalPool.__expenseTrackerPool ??= createPool(this.url));
  }

  /** Creates the table on first use, and imports existing data once (see importExisting). */
  private init() {
    this.ready ??= (async () => {
      await this.pool.query(CREATE_TABLE);
      await this.importExisting();
    })().catch((error) => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  /**
   * When switching to the database from Vercel Blob, copy every existing
   * document across, so no data is left behind. users.json is copied last and
   * marks the import as complete: until it is in the database, every new
   * server instance repeats the (idempotent, create-only) import before it
   * serves a request, so no request can see a half-imported store, and none
   * can mistake it for a fresh install and create a new admin account.
   */
  private async importExisting() {
    const source = this.importFrom?.();
    if (!source) return;
    const [done] = await this.pool.execute<RowDataPacket[]>(`SELECT 1 FROM ${TABLE} WHERE doc_key = 'users.json'`);
    if (done.length > 0) return;
    try {
      await this.copyFrom(source);
    } catch (error) {
      console.error("[storage] import from Blob failed", error);
      const detail = error instanceof Error ? error.message : String(error);
      // Refuse to start empty: that would create a fresh admin account and strand the old data.
      throw new ImportError(
        `Could not copy your existing data from the Vercel Blob store into the database (${detail.slice(0, 160)}). ` +
          `If the Blob store shows "Limits Exceeded", wait until its usage resets and redeploy, ` +
          `or disconnect the Blob store from this project to start with an empty database instead.`,
      );
    }
  }

  private async copyFrom(source: StorageDriver) {
    const keys = (await source.list("")).sort((a, b) => Number(a === "users.json") - Number(b === "users.json"));
    let copied = 0;
    for (const key of keys) {
      const found = await source.read(key);
      if (!found) continue;
      const [result] = await this.pool.execute<mysql.ResultSetHeader>(
        `INSERT IGNORE INTO ${TABLE} (doc_key, body, etag) VALUES (?, ?, ?)`,
        [key, found.body, etagOf(found.body)],
      );
      copied += result.affectedRows;
    }
    if (copied) console.info(`[storage] imported ${copied} of ${keys.length} document(s) from ${source.name} into the database`);
  }

  async read(key: string) {
    await this.init();
    const [rows] = await this.pool.execute<RowDataPacket[]>(`SELECT body, etag FROM ${TABLE} WHERE doc_key = ?`, [key]);
    const row = rows[0];
    return row ? { body: String(row.body), etag: String(row.etag) } : null;
  }

  async write(key: string, body: string, etag: string | null) {
    await this.init();
    const next = etagOf(body);
    if (etag === null) {
      // Create only: fails if another request created the document first.
      const [result] = await this.pool.execute<mysql.ResultSetHeader>(
        `INSERT IGNORE INTO ${TABLE} (doc_key, body, etag) VALUES (?, ?, ?)`,
        [key, body, next],
      );
      if (result.affectedRows !== 1) throw new StorageConflictError(key);
      return;
    }
    const [result] = await this.pool.execute<mysql.ResultSetHeader>(
      `UPDATE ${TABLE} SET body = ?, etag = ? WHERE doc_key = ? AND etag = ?`,
      [body, next, key, etag],
    );
    // 0 rows matched: the document changed (or was deleted) since it was read.
    if (result.affectedRows !== 1) throw new StorageConflictError(key);
  }

  async list(prefix: string) {
    await this.init();
    const escaped = prefix.replace(/[\\%_]/g, (c) => `\\${c}`);
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      `SELECT doc_key FROM ${TABLE} WHERE doc_key LIKE ? ORDER BY doc_key`,
      [`${escaped}%`],
    );
    return rows.map((r) => String(r.doc_key));
  }

  async remove(key: string) {
    await this.init();
    await this.pool.execute(`DELETE FROM ${TABLE} WHERE doc_key = ?`, [key]);
  }

  /** For the login page's configuration check. */
  async ping() {
    await this.init();
  }
}
