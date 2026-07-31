import type PgBoss from "pg-boss";
import { logger } from "../lib/logger";

/** Migration stage job names — kept in one place so workers and API routes
 *  never diverge. */
export const JOB_TYPES = {
  CONNECT: "migration:connect",
  FOLDER_DISCOVERY: "migration:folder-discovery",
  ESTIMATE: "migration:estimate",
  COPY: "migration:copy",
  VERIFY: "migration:verify",
  FINALIZE: "migration:finalize",
} as const;

export type JobType = (typeof JOB_TYPES)[keyof typeof JOB_TYPES];

/**
 * Register all migration stage workers with pg-boss.
 * Phase 1: each handler is a no-op stub — real implementations come in Phase 2.
 * Workers automatically resume on server restart because pg-boss tracks job
 * state in PostgreSQL.
 */
export async function registerWorkers(boss: PgBoss): Promise<void> {
  for (const jobType of Object.values(JOB_TYPES)) {
    await boss.work(
      jobType,
      { batchSize: 5 },
      async (jobs) => {
        for (const job of jobs) {
          logger.info(
            { jobType: job.name, jobId: job.id },
            "Worker stub received job (Phase 2 will implement)",
          );
        }
      },
    );
  }
  logger.info({ jobTypes: Object.values(JOB_TYPES) }, "Migration workers registered");
}
