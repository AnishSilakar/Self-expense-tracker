import "server-only";
import { getStorage, hasBlobStore } from "./storage/driver";

/**
 * Detects deployment misconfiguration so the login page can explain it instead of
 * crashing with a generic error. Messages name settings, never their values.
 */
export async function getConfigProblems(): Promise<string[]> {
  const problems: string[] = [];

  const secret = process.env.SESSION_SECRET;
  if (!secret) problems.push("SESSION_SECRET is not set.");
  else if (secret.length < 32) problems.push("SESSION_SECRET must be at least 32 characters long.");

  if (process.env.VERCEL && !hasBlobStore()) {
    // Variable names only (never values), to show what this deployment can see.
    const related = Object.keys(process.env).filter((k) => /BLOB|STORE|READ_WRITE/i.test(k)).sort();
    problems.push(
      `No Vercel Blob store is connected: no Blob read-write token or BLOB_STORE_ID is visible to this deployment ` +
        `(environment: ${process.env.VERCEL_ENV ?? "unknown"}; Blob-related variables found: ${related.length ? related.join(", ") : "none"}). ` +
        `Create a Blob store with Private access, connect it to this project for the ${process.env.VERCEL_ENV ?? "production"} environment, then redeploy.`,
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
