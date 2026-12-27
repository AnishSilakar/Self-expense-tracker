#!/usr/bin/env node
/**
 * Database migrations and seeders for the MySQL / TiDB Cloud storage.
 *
 *   npm run db:migrate            apply pending migrations (db/migrations/*.sql)
 *   npm run db:status             list applied and pending migrations
 *   npm run db:seed               run seeders (db/seeders/*.mjs); safe to repeat
 *   npm run db:setup              migrate, then seed
 *
 * Options:
 *   --env <file>      load variables from a file (default: .env.local, if present)
 *   --if-configured   exit quietly when DATABASE_URL is not set (used by `npm run build`)
 *
 * DATABASE_URL: mysql://USER:PASSWORD@HOST:4000/DATABASE
 */
import { createHash, randomBytes, randomUUID, scrypt as scryptCb } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mysql from "mysql2/promise";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith("--")) ?? "help";
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

/* ---------------- environment ---------------- */

const envFile = option("env") ?? (existsSync(path.join(root, ".env.local")) ? ".env.local" : null);
if (envFile) {
  const file = path.resolve(root, envFile);
  if (!existsSync(file)) fail(`Env file not found: ${envFile}`);
  // Variables already set (e.g. by Vercel) win over the file.
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

const url = process.env.DATABASE_URL || process.env.TIDB_DATABASE_URL;
if (!url) {
  if (flag("if-configured")) {
    console.log("[db] DATABASE_URL is not set: skipping migrations.");
    process.exit(0);
  }
  fail("DATABASE_URL is not set. Pass --env <file> or set it in .env.local.");
}

function fail(message) {
  console.error(`[db] ${message}`);
  process.exit(1);
}

/* ---------------- connection (same TLS rules as lib/storage/mysql-driver.ts) ---------------- */

function connect() {
  const u = new URL(url);
  const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  const ssl = u.searchParams.get("ssl") ?? u.searchParams.get("sslaccept");
  const useTls = ssl !== "false" && ssl !== "0" && (!local || ssl === "true");
  const database = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!database) fail("DATABASE_URL must name a database, e.g. …:4000/expense_tracker");
  if (["sys", "mysql", "information_schema", "performance_schema"].includes(database.toLowerCase())) {
    fail(`"${database}" is a system schema. Create a database for the app (CREATE DATABASE expense_tracker) and use it in DATABASE_URL.`);
  }
  return mysql.createConnection({
    host: u.hostname,
    port: Number(u.port || 4000),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database,
    ssl: useTls ? { minVersion: "TLSv1.2", rejectUnauthorized: true } : undefined,
    multipleStatements: true,
    charset: "utf8mb4",
    flags: ["FOUND_ROWS"],
  });
}

/* ---------------- migrations ---------------- */

const MIGRATIONS = path.join(root, "db", "migrations");

function migrationFiles() {
  return readdirSync(MIGRATIONS).filter((f) => /^\d+_[\w-]+\.sql$/.test(f)).sort();
}

async function ensureMigrationsTable(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name       VARCHAR(255) NOT NULL PRIMARY KEY,
    checksum   CHAR(64)     NOT NULL,
    applied_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) DEFAULT CHARSET = utf8mb4`);
}

async function applied(db) {
  const [rows] = await db.query("SELECT name, checksum, applied_at FROM schema_migrations ORDER BY name");
  return new Map(rows.map((r) => [r.name, r]));
}

const sha = (text) => createHash("sha256").update(text).digest("hex");

async function migrate(db) {
  await ensureMigrationsTable(db);
  const done = await applied(db);
  let count = 0;
  for (const name of migrationFiles()) {
    const sql = readFileSync(path.join(MIGRATIONS, name), "utf8");
    const previous = done.get(name);
    if (previous) {
      if (previous.checksum !== sha(sql)) console.warn(`[db] warning: ${name} changed after it was applied; add a new migration instead.`);
      continue;
    }
    console.log(`[db] applying ${name}`);
    // MySQL/TiDB commit DDL implicitly, so each migration is written to be re-runnable (IF NOT EXISTS).
    await db.query(sql);
    await db.query("INSERT IGNORE INTO schema_migrations (name, checksum) VALUES (?, ?)", [name, sha(sql)]);
    count++;
  }
  console.log(count ? `[db] ${count} migration(s) applied.` : "[db] database is up to date.");
}

async function status(db) {
  await ensureMigrationsTable(db);
  const done = await applied(db);
  for (const name of migrationFiles()) {
    const row = done.get(name);
    console.log(`${row ? "applied" : "pending"}  ${name}${row ? `  (${new Date(row.applied_at).toISOString()})` : ""}`);
  }
}

/* ---------------- seeders ---------------- */

const SEEDERS = path.join(root, "db", "seeders");

/** Reads and writes app documents in the same format as the app. */
function documents(db) {
  return {
    async get(key) {
      const [rows] = await db.execute("SELECT body FROM app_documents WHERE doc_key = ?", [key]);
      return rows[0] ? JSON.parse(rows[0].body) : null;
    },
    /** Creates the document if it does not exist; returns whether it was created. */
    async create(key, value) {
      const body = JSON.stringify(value, null, 2);
      const [result] = await db.execute("INSERT IGNORE INTO app_documents (doc_key, body, etag) VALUES (?, ?, ?)", [key, body, sha(body)]);
      return result.affectedRows === 1;
    },
  };
}

/** Same format as lib/auth/password.ts: scrypt$N$r$p$saltB64$hashB64 */
function hashPassword(password) {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(["scrypt", 16384, 8, 1, salt.toString("base64"), key.toString("base64")].join("$")),
    ),
  );
}

/** Loads a dependency-free TypeScript module from the app (e.g. lib/defaults.ts), so seeders use the app's own defaults. */
async function lib(file) {
  const require = createRequire(import.meta.url);
  const ts = require("typescript");
  const source = readFileSync(path.join(root, file), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

async function seed(db) {
  const [tables] = await db.query("SHOW TABLES LIKE 'app_documents'");
  if (!tables.length) fail("Run the migrations first: npm run db:migrate");
  const docs = documents(db);
  for (const name of readdirSync(SEEDERS).filter((f) => /^\d+_[\w-]+\.mjs$/.test(f)).sort()) {
    const seeder = await import(pathToFileURL(path.join(SEEDERS, name)).href);
    console.log(`[db] seeding ${name}: ${seeder.description ?? ""}`);
    await seeder.run({ docs, hashPassword, randomUUID, lib, log: (msg) => console.log(`       ${msg}`) });
  }
  console.log("[db] seeding done.");
}

/* ---------------- main ---------------- */

const commands = { migrate, status, seed, setup: async (db) => { await migrate(db); await seed(db); } };
if (!commands[command]) {
  console.log("Usage: node scripts/db.mjs <migrate|status|seed|setup> [--env <file>] [--if-configured]");
  process.exit(command === "help" ? 0 : 1);
}

const db = await connect().catch((e) => fail(`Could not connect to the database: ${e.message}`));
try {
  await commands[command](db);
} catch (error) {
  fail(error.message);
} finally {
  await db.end().catch(() => {});
}
