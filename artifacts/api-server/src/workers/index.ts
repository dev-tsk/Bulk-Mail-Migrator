import type PgBoss from "pg-boss";
import { logger } from "../lib/logger";
import { getSettings } from "../lib/settings";
import { JOB_TYPES, type JobType, type MigrationJobPayload } from "./job-types";
import {
  handleConnect,
  handleFolderDiscovery,
  handleEstimate,
  handleCopy,
  handleVerify,
  handleFinalize,
} from "./migration-worker";

export { JOB_TYPES, type JobType, type MigrationJobPayload };

type StageHandler = (payload: MigrationJobPayload) => Promise<void>;

const handlers: Record<string, StageHandler> = {
  [JOB_TYPES.CONNECT]: handleConnect,
  [JOB_TYPES.FOLDER_DISCOVERY]: handleFolderDiscovery,
  [JOB_TYPES.ESTIMATE]: handleEstimate,
  [JOB_TYPES.COPY]: handleCopy,
  [JOB_TYPES.VERIFY]: handleVerify,
  [JOB_TYPES.FINALIZE]: handleFinalize,
};

/**
 * Register concurrent workers for each migration pipeline stage.
 *
 * Each stage gets `concurrencyLimit` independent worker registrations so
 * pg-boss distributes jobs across them.  batchSize: 1 ensures a single job
 * failure only retries that one job (not the entire batch).
 */
export async function registerWorkers(boss: PgBoss): Promise<void> {
  const concurrency = getSettings().concurrencyLimit;

  for (const [jobType, handler] of Object.entries(handlers)) {
    for (let i = 0; i < concurrency; i++) {
      await boss.work(
        jobType,
        { batchSize: 1 },
        async ([job]: PgBoss.Job<MigrationJobPayload>[]) => {
          if (!job) return;
          await handler(job.data);
        },
      );
    }
    logger.debug({ jobType, concurrency }, "Workers registered");
  }

  logger.info(
    { stages: Object.keys(handlers), concurrency },
    "Migration workers registered",
  );
}
