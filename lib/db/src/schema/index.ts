import {
  pgTable,
  text,
  uuid,
  timestamp,
  integer,
  bigint,
  boolean,
  real,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// ---------------------------------------------------------------------------
// Shared timestamp helpers
// ---------------------------------------------------------------------------

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .defaultNow()
    .notNull(),
};

// ---------------------------------------------------------------------------
// source_accounts
// ---------------------------------------------------------------------------

export const sourceAccountStatus = [
  "active",
  "disabled",
  "error",
] as const;
export type SourceAccountStatus = (typeof sourceAccountStatus)[number];

export const sourceAccountsTable = pgTable("source_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  host: text("host").notNull(),
  port: integer("port").notNull().default(993),
  username: text("username").notNull(),
  /** AES-256-GCM encrypted: iv:authTag:ciphertext (hex) */
  encryptedPassword: text("encrypted_password").notNull(),
  groupName: text("group_name"),
  tags: text("tags").array().notNull().default([]),
  status: text("status").notNull().default("active" satisfies SourceAccountStatus),
  notes: text("notes"),
  lastError: text("last_error"),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertSourceAccountSchema = createInsertSchema(sourceAccountsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertSourceAccount = z.infer<typeof insertSourceAccountSchema>;
export type SourceAccount = typeof sourceAccountsTable.$inferSelect;

// ---------------------------------------------------------------------------
// destination_account  (single row — enforced in application logic)
// ---------------------------------------------------------------------------

export const destinationAccountStatus = [
  "untested",
  "active",
  "error",
] as const;
export type DestinationAccountStatus = (typeof destinationAccountStatus)[number];

export const destinationAccountTable = pgTable("destination_account", {
  id: uuid("id").primaryKey().defaultRandom(),
  host: text("host").notNull(),
  port: integer("port").notNull().default(993),
  username: text("username").notNull(),
  /** AES-256-GCM encrypted */
  encryptedPassword: text("encrypted_password").notNull(),
  status: text("status").notNull().default("untested" satisfies DestinationAccountStatus),
  lastTestedAt: timestamp("last_tested_at", { withTimezone: true, mode: "date" }),
  lastError: text("last_error"),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertDestinationAccountSchema = createInsertSchema(destinationAccountTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertDestinationAccount = z.infer<typeof insertDestinationAccountSchema>;
export type DestinationAccount = typeof destinationAccountTable.$inferSelect;

// ---------------------------------------------------------------------------
// migration_runs
// ---------------------------------------------------------------------------

export const migrationRunStatus = [
  "pending",
  "running",
  "paused",
  "completed",
  "completed_with_errors",
  "failed",
  "cancelled",
] as const;
export type MigrationRunStatus = (typeof migrationRunStatus)[number];

export const migrationRunsTable = pgTable("migration_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  status: text("status").notNull().default("pending" satisfies MigrationRunStatus),
  dateFilterFrom: timestamp("date_filter_from", { withTimezone: true, mode: "date" }),
  dateFilterTo: timestamp("date_filter_to", { withTimezone: true, mode: "date" }),
  totalAccounts: integer("total_accounts").notNull().default(0),
  completedAccounts: integer("completed_accounts").notNull().default(0),
  failedAccounts: integer("failed_accounts").notNull().default(0),
  totalMessages: bigint("total_messages", { mode: "number" }).notNull().default(0),
  copiedMessages: bigint("copied_messages", { mode: "number" }).notNull().default(0),
  totalBytes: bigint("total_bytes", { mode: "number" }).notNull().default(0),
  copiedBytes: bigint("copied_bytes", { mode: "number" }).notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertMigrationRunSchema = createInsertSchema(migrationRunsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMigrationRun = z.infer<typeof insertMigrationRunSchema>;
export type MigrationRun = typeof migrationRunsTable.$inferSelect;

// ---------------------------------------------------------------------------
// migration_jobs  (one per source account per migration run)
// ---------------------------------------------------------------------------

export const migrationJobStage = [
  "connect",
  "folder_discovery",
  "estimate",
  "copy",
  "verify",
  "finalize",
] as const;
export type MigrationJobStage = (typeof migrationJobStage)[number];

export const migrationJobStatus = [
  "pending",
  "running",
  "paused",
  "completed",
  "failed",
  "cancelled",
] as const;
export type MigrationJobStatus = (typeof migrationJobStatus)[number];

export const migrationJobsTable = pgTable("migration_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  migrationRunId: uuid("migration_run_id").notNull(),
  sourceAccountId: uuid("source_account_id").notNull(),
  stage: text("stage").notNull().default("connect" satisfies MigrationJobStage),
  status: text("status").notNull().default("pending" satisfies MigrationJobStatus),
  totalFolders: integer("total_folders").notNull().default(0),
  completedFolders: integer("completed_folders").notNull().default(0),
  totalMessages: bigint("total_messages", { mode: "number" }).notNull().default(0),
  copiedMessages: bigint("copied_messages", { mode: "number" }).notNull().default(0),
  totalBytes: bigint("total_bytes", { mode: "number" }).notNull().default(0),
  copiedBytes: bigint("copied_bytes", { mode: "number" }).notNull().default(0),
  currentFolder: text("current_folder"),
  workerId: text("worker_id"),
  pgBossJobId: text("pg_boss_job_id"),
  lastError: text("last_error"),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertMigrationJobSchema = createInsertSchema(migrationJobsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMigrationJob = z.infer<typeof insertMigrationJobSchema>;
export type MigrationJob = typeof migrationJobsTable.$inferSelect;

// ---------------------------------------------------------------------------
// folder_mappings
// ---------------------------------------------------------------------------

export const folderMappingType = ["manual", "wildcard", "template"] as const;
export type FolderMappingType = (typeof folderMappingType)[number];

export const folderMappingsTable = pgTable("folder_mappings", {
  id: uuid("id").primaryKey().defaultRandom(),
  migrationRunId: uuid("migration_run_id").notNull(),
  /** null = applies to all accounts in the run */
  sourceAccountId: uuid("source_account_id"),
  /** e.g. "INBOX", "Projects/*", "*" */
  sourcePattern: text("source_pattern").notNull(),
  /** e.g. "Archive/{account}/INBOX", "Archive/{account}/{folder}" */
  destinationPattern: text("destination_pattern").notNull(),
  mappingType: text("mapping_type").notNull().default("manual" satisfies FolderMappingType),
  /** Higher priority rules are evaluated first */
  priority: integer("priority").notNull().default(0),
  status: text("status").notNull().default("active"),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertFolderMappingSchema = createInsertSchema(folderMappingsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertFolderMapping = z.infer<typeof insertFolderMappingSchema>;
export type FolderMapping = typeof folderMappingsTable.$inferSelect;

// ---------------------------------------------------------------------------
// message_checkpoints
// ---------------------------------------------------------------------------

export const messageCheckpointStatus = [
  "pending",
  "copied",
  "skipped",
  "failed",
] as const;
export type MessageCheckpointStatus = (typeof messageCheckpointStatus)[number];

export const messageCheckpointsTable = pgTable("message_checkpoints", {
  id: uuid("id").primaryKey().defaultRandom(),
  migrationJobId: uuid("migration_job_id").notNull(),
  sourceAccountId: uuid("source_account_id").notNull(),
  sourceFolder: text("source_folder").notNull(),
  /** IMAP UID of the message on the source server */
  uid: integer("uid").notNull(),
  /** IMAP UIDVALIDITY of the source mailbox — must match or checkpoint is stale */
  uidValidity: integer("uid_validity").notNull(),
  /** Value of the RFC 822 Message-ID header (may be null for malformed messages) */
  rfc822MessageId: text("rfc822_message_id"),
  /** SHA-256 hash of the raw RFC 822 bytes for integrity verification */
  sha256Hash: text("sha256_hash"),
  internalDate: timestamp("internal_date", { withTimezone: true, mode: "date" }),
  sizeBytes: integer("size_bytes"),
  destinationFolder: text("destination_folder").notNull(),
  copiedAt: timestamp("copied_at", { withTimezone: true, mode: "date" }),
  status: text("status").notNull().default("pending" satisfies MessageCheckpointStatus),
  errorMessage: text("error_message"),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertMessageCheckpointSchema = createInsertSchema(messageCheckpointsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMessageCheckpoint = z.infer<typeof insertMessageCheckpointSchema>;
export type MessageCheckpoint = typeof messageCheckpointsTable.$inferSelect;

// ---------------------------------------------------------------------------
// migration_statistics
// ---------------------------------------------------------------------------

export const migrationStatisticsStatus = [
  "estimating",
  "copying",
  "completed",
  "failed",
] as const;
export type MigrationStatisticsStatus = (typeof migrationStatisticsStatus)[number];

export const migrationStatisticsTable = pgTable("migration_statistics", {
  id: uuid("id").primaryKey().defaultRandom(),
  migrationRunId: uuid("migration_run_id").notNull(),
  /** null for aggregate run-level statistics */
  sourceAccountId: uuid("source_account_id"),
  folderPath: text("folder_path"),
  estimatedCount: integer("estimated_count").notNull().default(0),
  estimatedBytes: bigint("estimated_bytes", { mode: "number" }).notNull().default(0),
  copiedCount: integer("copied_count").notNull().default(0),
  copiedBytes: bigint("copied_bytes", { mode: "number" }).notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  emailsPerSecond: real("emails_per_second"),
  bytesPerSecond: real("bytes_per_second"),
  status: text("status").notNull().default("estimating" satisfies MigrationStatisticsStatus),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertMigrationStatisticsSchema = createInsertSchema(migrationStatisticsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMigrationStatistics = z.infer<typeof insertMigrationStatisticsSchema>;
export type MigrationStatistics = typeof migrationStatisticsTable.$inferSelect;

// ---------------------------------------------------------------------------
// verification_results
// ---------------------------------------------------------------------------

export const verificationStatus = [
  "pending",
  "in_progress",
  "verified",
  "failed_verification",
  "error",
] as const;
export type VerificationStatus = (typeof verificationStatus)[number];

export const verificationResultsTable = pgTable("verification_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  migrationRunId: uuid("migration_run_id").notNull(),
  migrationJobId: uuid("migration_job_id").notNull(),
  sourceFolder: text("source_folder").notNull(),
  destinationFolder: text("destination_folder").notNull(),
  serverCount: integer("server_count").notNull().default(0),
  copiedCount: integer("copied_count").notNull().default(0),
  missingCount: integer("missing_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  sampleVerified: boolean("sample_verified").notNull().default(false),
  sampleSize: integer("sample_size").notNull().default(0),
  samplePassed: integer("sample_passed").notNull().default(0),
  status: text("status").notNull().default("pending" satisfies VerificationStatus),
  /** JSON-serialised details about failures */
  failureDetails: text("failure_details"),
  verifiedAt: timestamp("verified_at", { withTimezone: true, mode: "date" }),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertVerificationResultSchema = createInsertSchema(verificationResultsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertVerificationResult = z.infer<typeof insertVerificationResultSchema>;
export type VerificationResult = typeof verificationResultsTable.$inferSelect;

// ---------------------------------------------------------------------------
// audit_logs
// ---------------------------------------------------------------------------

export const auditLogStatus = ["success", "failure", "warning", "info"] as const;
export type AuditLogStatus = (typeof auditLogStatus)[number];

export const auditLogsTable = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  migrationRunId: uuid("migration_run_id").notNull(),
  migrationJobId: uuid("migration_job_id"),
  sourceAccountId: uuid("source_account_id").notNull(),
  /** e.g. MESSAGE_COPIED, MESSAGE_FAILED, STAGE_STARTED, STAGE_COMPLETED */
  operation: text("operation").notNull(),
  sourceFolder: text("source_folder"),
  destinationFolder: text("destination_folder"),
  /** RFC 822 Message-ID header value */
  messageId: text("message_id"),
  uid: integer("uid"),
  sha256Hash: text("sha256_hash"),
  sizeBytes: integer("size_bytes"),
  status: text("status").notNull().default("info" satisfies AuditLogStatus),
  /** JSON-serialised extra details */
  details: text("details"),
  errorMessage: text("error_message"),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertAuditLogSchema = createInsertSchema(auditLogsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertAuditLog = z.infer<typeof insertAuditLogSchema>;
export type AuditLog = typeof auditLogsTable.$inferSelect;

// ---------------------------------------------------------------------------
// errors
// ---------------------------------------------------------------------------

export const errorCategory = [
  "authentication",
  "timeout",
  "network",
  "folder_missing",
  "append_failed",
  "quota",
  "permission",
  "corrupt_email",
  "unknown",
] as const;
export type ErrorCategory = (typeof errorCategory)[number];

export const errorsTable = pgTable("errors", {
  id: uuid("id").primaryKey().defaultRandom(),
  migrationRunId: uuid("migration_run_id"),
  migrationJobId: uuid("migration_job_id"),
  sourceAccountId: uuid("source_account_id"),
  category: text("category").notNull().default("unknown" satisfies ErrorCategory),
  /** Name of the operation that failed */
  operation: text("operation").notNull(),
  message: text("message").notNull(),
  stack: text("stack"),
  isFatal: boolean("is_fatal").notNull().default(false),
  resolved: boolean("resolved").notNull().default(false),
  status: text("status").notNull().default("open"),
  retryCount: integer("retry_count").notNull().default(0),
  ...timestamps,
});

export const insertErrorSchema = createInsertSchema(errorsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertError = z.infer<typeof insertErrorSchema>;
export type AppError = typeof errorsTable.$inferSelect;
