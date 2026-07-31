import PgBoss from "pg-boss";
import { logger } from "./logger";

if (!process.env["DATABASE_URL"]) {
  throw new Error("DATABASE_URL must be set before initialising pg-boss");
}

/**
 * Singleton pg-boss instance shared across the entire api-server process.
 * Call `boss.start()` once at boot (see src/index.ts) before using any
 * job-related APIs.  Workers are registered in src/workers/index.ts.
 */
const boss = new PgBoss({
  connectionString: process.env["DATABASE_URL"],
  max: 5,
  archiveFailedAfterSeconds: 60 * 60 * 24 * 7, // keep failed jobs 7 days
  deleteAfterSeconds: 60 * 60 * 24 * 30, // delete completed jobs after 30 days
});

boss.on("error", (err: unknown) => {
  logger.error({ err }, "pg-boss error");
});

export default boss;
