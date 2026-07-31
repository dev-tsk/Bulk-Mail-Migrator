/** pg-boss queue names for each migration pipeline stage. */
export const JOB_TYPES = {
  CONNECT: "migration:connect",
  FOLDER_DISCOVERY: "migration:folder-discovery",
  ESTIMATE: "migration:estimate",
  COPY: "migration:copy",
  VERIFY: "migration:verify",
  FINALIZE: "migration:finalize",
} as const;

export type JobType = (typeof JOB_TYPES)[keyof typeof JOB_TYPES];

/** Standard pg-boss send options: 5 retries with exponential backoff starting at 30 s. */
export const JOB_OPTIONS = {
  retryLimit: 5,
  retryDelay: 30,
  retryBackoff: true,
} as const;

export interface MigrationJobPayload {
  migrationJobId: string;
  migrationRunId: string;
  sourceAccountId: string;
}
