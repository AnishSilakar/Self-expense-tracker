import "server-only";
import { getStorage, hasBlobStore } from "./storage/driver";
import { databaseUrl } from "./storage/mysql-driver";

/**
 * Detects deployment misconfiguration so the login page can explain it instead of
 * crashing with a generic error. Messages name settings, never their values.
 */
export async function getConfigProblems(): Promise<string[]> {
  const problems: string[] = [];

  const secret = process.env.SESSION_SECRET;
  if (!secret) problems.push("SESSION_SECRET is not set.");
  else if (secret.length < 32) problems.push("SESSION_SECRET must be at least 32 characters long.");

  if (process.env.VERCEL && !hasBlobStore() && !databaseUrl()) {
    // Variable names only (never values), to show what this deployment can see.
    const related = Object.keys(process.env).filter((k) => /BLOB|STORE|READ_WRITE/i.test(k)).sort();
    problems.push(
      `No storage is configured. To use TiDB Cloud, set DATABASE_URL to its MySQL connection string ` +
        `(mysql://USER:PASSWORD@HOST:4000/DATABASE) for the ${process.env.VERCEL_ENV ?? "production"} environment, then redeploy. ` +
        `(Alternatively connect a private Vercel Blob store. Blob-related variables found: ${related.length ? related.join(", ") : "none"}.)`,
    );
  } else {
    try {
      await getStorage().read("users.json");
    } catch (error) {
      console.error("[config-check] storage read failed:", error);
      const message = error instanceof Error ? error.message : String(error);
      problems.push(
        /public/i.test(message)
          ? "The connected Blob store is Public. This app stores financial data privately: create a store with Private access, connect it, and redeploy."
          : error instanceof Error && error.name === "ImportError"
            ? error.message
            : databaseUrl()
            ? `The database (DATABASE_URL) is not reachable: ${message.slice(0, 200)}. Check the host, port 4000, user, password and database name, and that the database exists.`
            : `Storage is not reachable: ${message.slice(0, 200)}`,
      );
    }
  }

  // Missing ADMIN_* only matters before the first account exists; the login action reports that.
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length < 8) {
    problems.push("ADMIN_PASSWORD must be at least 8 characters.");
  }

  return problems;
}
