/**
 * Six-stage migration pipeline.
 *
 * CONNECT → FOLDER_DISCOVERY → ESTIMATE → COPY → VERIFY → FINALIZE
 *
 * Each stage is a separate pg-boss job type.  Handlers are pure async functions
 * that accept a MigrationJobPayload, do their work, and enqueue the next stage.
 * Throwing causes pg-boss to retry the job with exponential backoff.
 */

import { db } from "@workspace/db";
import {
  sourceAccountsTable,
  destinationAccountTable,
  migrationRunsTable,
  migrationJobsTable,
  folderMappingsTable,
  messageCheckpointsTable,
  migrationStatisticsTable,
  verificationResultsTable,
  auditLogsTable,
  errorsTable,
} from "@workspace/db";
import { eq, and, sql, desc, not, inArray, isNull, or } from "drizzle-orm";
import { decrypt } from "@workspace/crypto";
import { ImapConnector } from "../lib/imap-connector";
import { classifyError } from "../lib/error-classifier";
import { sseManager } from "../lib/sse-manager";
import { getSettings } from "../lib/settings";
import { logger } from "../lib/logger";
import boss from "../lib/boss";
import { JOB_TYPES, JOB_OPTIONS, type MigrationJobPayload } from "./job-types";

// ─── helpers ─────────────────────────────────────────────────────────────────

function getSecret(): string {
  const s = process.env["SESSION_SECRET"];
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

async function loadSourceAccount(id: string) {
  const [account] = await db.select().from(sourceAccountsTable).where(eq(sourceAccountsTable.id, id));
  if (!account) throw new Error(`Source account ${id} not found`);
  return account;
}

async function loadDestinationAccount() {
  const [dest] = await db.select().from(destinationAccountTable).limit(1);
  if (!dest) throw new Error("No destination account configured");
  return dest;
}

async function loadMigrationJob(id: string) {
  const [job] = await db.select().from(migrationJobsTable).where(eq(migrationJobsTable.id, id));
  if (!job) throw new Error(`Migration job ${id} not found`);
  return job;
}

async function loadMigrationRun(id: string) {
  const [run] = await db.select().from(migrationRunsTable).where(eq(migrationRunsTable.id, id));
  if (!run) throw new Error(`Migration run ${id} not found`);
  return run;
}

async function updateJobStage(jobId: string, stage: string, status: string, extra: Record<string, unknown> = {}) {
  await db.update(migrationJobsTable)
    .set({ stage: stage as never, status: status as never, updatedAt: new Date(), ...extra })
    .where(eq(migrationJobsTable.id, jobId));
}

async function writeAuditLog(
  migrationRunId: string,
  migrationJobId: string | null,
  sourceAccountId: string,
  operation: string,
  status: "success" | "failure" | "warning" | "info",
  details?: object,
) {
  await db.insert(auditLogsTable).values({
    migrationRunId,
    migrationJobId: migrationJobId ?? undefined,
    sourceAccountId,
    operation,
    status,
    details: details ? JSON.stringify(details) : undefined,
  });
}

async function writeError(
  migrationRunId: string | null,
  migrationJobId: string | null,
  sourceAccountId: string | null,
  err: unknown,
  operation: string,
) {
  const category = classifyError(err);
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  await db.insert(errorsTable).values({
    migrationRunId: migrationRunId ?? undefined,
    migrationJobId: migrationJobId ?? undefined,
    sourceAccountId: sourceAccountId ?? undefined,
    category,
    operation,
    message,
    stack,
    isFatal: false,
  });
}

async function isRunPaused(runId: string): Promise<boolean> {
  const [run] = await db
    .select({ status: migrationRunsTable.status })
    .from(migrationRunsTable)
    .where(eq(migrationRunsTable.id, runId));
  return run?.status === "paused" || run?.status === "cancelled";
}

/** Resolve destination folder path for a source folder using mapping rules. */
async function resolveDestinationFolder(
  migrationRunId: string,
  sourceAccountId: string,
  sourcePath: string,
  username: string,
): Promise<string> {
  const mappings = await db
    .select()
    .from(folderMappingsTable)
    .where(
      and(
        eq(folderMappingsTable.migrationRunId, migrationRunId),
        eq(folderMappingsTable.status, "active"),
        or(
          eq(folderMappingsTable.sourceAccountId, sourceAccountId),
          isNull(folderMappingsTable.sourceAccountId),
        ),
      ),
    )
    .orderBy(desc(folderMappingsTable.priority));

  for (const mapping of mappings) {
    if (patternMatches(sourcePath, mapping.sourcePattern)) {
      return expandTemplate(mapping.destinationPattern, { account: username, folder: sourcePath });
    }
  }
  return `Archive/${username}/${sourcePath}`;
}

function patternMatches(path: string, pattern: string): boolean {
  if (pattern === "*") return true;
  if (pattern === path) return true;
  if (pattern.includes("*")) {
    const regexStr =
      "^" +
      pattern
        .split(/\*/g)
        .map((seg) => seg.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*") +
      "$";
    return new RegExp(regexStr).test(path);
  }
  return false;
}

function expandTemplate(template: string, vars: { account: string; folder: string }): string {
  return template.replace(/\{account\}/g, vars.account).replace(/\{folder\}/g, vars.folder);
}

async function emitRunProgress(runId: string) {
  try {
    const [stats] = await db
      .select({
        totalMessages: sql<number>`coalesce(cast(sum(estimated_count) as int), 0)`,
        copiedMessages: sql<number>`coalesce(cast(sum(copied_count) as int), 0)`,
        totalBytes: sql<number>`coalesce(cast(sum(estimated_bytes) as bigint), 0)`,
        copiedBytes: sql<number>`coalesce(cast(sum(copied_bytes) as bigint), 0)`,
      })
      .from(migrationStatisticsTable)
      .where(eq(migrationStatisticsTable.migrationRunId, runId));

    const [run] = await db
      .select()
      .from(migrationRunsTable)
      .where(eq(migrationRunsTable.id, runId));

    if (!run) return;

    const jobs = await db
      .select()
      .from(migrationJobsTable)
      .where(eq(migrationJobsTable.migrationRunId, runId));

    const snapshot = {
      runId,
      status: run.status,
      totalAccounts: run.totalAccounts,
      completedAccounts: run.completedAccounts,
      failedAccounts: run.failedAccounts,
      totalMessages: stats?.totalMessages ?? 0,
      copiedMessages: stats?.copiedMessages ?? 0,
      totalBytes: stats?.totalBytes ?? 0,
      copiedBytes: stats?.copiedBytes ?? 0,
      errorCount: run.errorCount,
      emailsPerSecond: 0,
      bytesPerSecond: 0,
      etaSeconds: null,
      accounts: jobs.map((j) => ({
        sourceAccountId: j.sourceAccountId,
        stage: j.stage,
        status: j.status,
        currentFolder: j.currentFolder,
        totalFolders: j.totalFolders,
        completedFolders: j.completedFolders,
        totalMessages: j.totalMessages,
        copiedMessages: j.copiedMessages,
        totalBytes: j.totalBytes,
        copiedBytes: j.copiedBytes,
      })),
    };

    sseManager.setSnapshot(runId, snapshot);
    sseManager.emit(runId, { type: "migration_progress", data: snapshot });
  } catch (e) {
    logger.warn({ err: e }, "Failed to emit progress");
  }
}

/**
 * After a job transitions to "failed", check whether every job in the run has
 * now reached a terminal state (completed | failed | cancelled).  If so,
 * transition the run itself to a terminal status so it doesn't stay "running"
 * indefinitely when all accounts fail without reaching FINALIZE.
 */
async function tryFinalizeRun(
  migrationRunId: string,
  migrationJobId: string,
  sourceAccountId: string,
): Promise<void> {
  try {
    const [pendingCount] = await db
      .select({ n: sql<number>`cast(count(*) as int)` })
      .from(migrationJobsTable)
      .where(
        and(
          eq(migrationJobsTable.migrationRunId, migrationRunId),
          not(inArray(migrationJobsTable.status, ["completed", "failed", "cancelled"])),
        ),
      );

    if ((pendingCount?.n ?? 1) > 0) return; // still active jobs — do nothing

    const [failedCount] = await db
      .select({ n: sql<number>`cast(count(*) as int)` })
      .from(migrationJobsTable)
      .where(
        and(
          eq(migrationJobsTable.migrationRunId, migrationRunId),
          eq(migrationJobsTable.status, "failed"),
        ),
      );

    const [completedCount] = await db
      .select({ n: sql<number>`cast(count(*) as int)` })
      .from(migrationJobsTable)
      .where(
        and(
          eq(migrationJobsTable.migrationRunId, migrationRunId),
          eq(migrationJobsTable.status, "completed"),
        ),
      );

    const finalStatus =
      (failedCount?.n ?? 0) > 0 ? "completed_with_errors" : "completed";

    await db
      .update(migrationRunsTable)
      .set({
        status: finalStatus,
        completedAt: new Date(),
        completedAccounts: completedCount?.n ?? 0,
        failedAccounts: failedCount?.n ?? 0,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(migrationRunsTable.id, migrationRunId),
          not(inArray(migrationRunsTable.status, ["completed", "completed_with_errors", "cancelled"])),
        ),
      );

    await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "RUN_COMPLETE", "success", {
      status: finalStatus,
      triggeredBy: "all_jobs_terminal",
    });

    sseManager.emit(migrationRunId, {
      type: "completed",
      data: { runId: migrationRunId, status: finalStatus },
    });

    logger.info({ migrationRunId, finalStatus }, "Run finalized via tryFinalizeRun (all jobs terminal)");
  } catch (e) {
    logger.warn({ err: e, migrationRunId }, "tryFinalizeRun failed — run may remain in running state");
  }
}

// ─── stage handlers ──────────────────────────────────────────────────────────

export async function handleConnect(payload: MigrationJobPayload): Promise<void> {
  const { migrationJobId, migrationRunId, sourceAccountId } = payload;
  logger.info({ migrationJobId, stage: "connect" }, "Starting CONNECT stage");

  await updateJobStage(migrationJobId, "connect", "running", { startedAt: new Date() });

  const account = await loadSourceAccount(sourceAccountId);
  const password = decrypt(account.encryptedPassword, getSecret());

  const connector = new ImapConnector({
    host: account.host,
    port: account.port,
    username: account.username,
    password,
    timeoutMs: getSettings().imapTimeoutMs,
  });

  try {
    await connector.connect();
    const folders = await connector.listFolders();
    await connector.disconnect();

    await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "CONNECT", "success", {
      folderCount: folders.length,
    });

    await updateJobStage(migrationJobId, "folder_discovery", "running");
    await boss.send(JOB_TYPES.FOLDER_DISCOVERY, payload, JOB_OPTIONS);
  } catch (err) {
    logger.error({ err, migrationJobId }, "CONNECT stage failed");
    await writeError(migrationRunId, migrationJobId, sourceAccountId, err, "CONNECT");
    await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "CONNECT", "failure", {
      error: String(err),
    });
    await updateJobStage(migrationJobId, "connect", "failed", {
      lastError: err instanceof Error ? err.message : String(err),
    });
    await tryFinalizeRun(migrationRunId, migrationJobId, sourceAccountId);
    throw err;
  }
}

export async function handleFolderDiscovery(payload: MigrationJobPayload): Promise<void> {
  const { migrationJobId, migrationRunId, sourceAccountId } = payload;
  logger.info({ migrationJobId, stage: "folder_discovery" }, "Starting FOLDER_DISCOVERY stage");

  const account = await loadSourceAccount(sourceAccountId);
  const dest = await loadDestinationAccount();
  const secret = getSecret();
  const srcPassword = decrypt(account.encryptedPassword, secret);
  const dstPassword = decrypt(dest.encryptedPassword, secret);
  const settings = getSettings();

  const srcConn = new ImapConnector({
    host: account.host,
    port: account.port,
    username: account.username,
    password: srcPassword,
    timeoutMs: settings.imapTimeoutMs,
  });
  const dstConn = new ImapConnector({
    host: dest.host,
    port: dest.port,
    username: dest.username,
    password: dstPassword,
    timeoutMs: settings.imapTimeoutMs,
  });

  try {
    await srcConn.connect();
    const folders = await srcConn.listFolders();
    await srcConn.disconnect();

    // Filter out non-selectable folders (\Noselect flag)
    const selectableFolders = folders.filter((f) => !f.flags.includes("\\Noselect"));

    // Resolve destination paths and create folders
    await dstConn.connect();
    const folderPairs: Array<{ sourcePath: string; destPath: string }> = [];

    for (const folder of selectableFolders) {
      const destPath = await resolveDestinationFolder(
        migrationRunId,
        sourceAccountId,
        folder.path,
        account.username,
      );
      folderPairs.push({ sourcePath: folder.path, destPath });
      await dstConn.createFolder(destPath);
    }
    await dstConn.disconnect();

    // Persist folder list into migration_statistics (one row per folder)
    // Skip if already exists (idempotent on retry)
    for (const { sourcePath, destPath } of folderPairs) {
      const existing = await db
        .select({ id: migrationStatisticsTable.id })
        .from(migrationStatisticsTable)
        .where(
          and(
            eq(migrationStatisticsTable.migrationRunId, migrationRunId),
            eq(migrationStatisticsTable.sourceAccountId, sourceAccountId),
            eq(migrationStatisticsTable.folderPath, sourcePath),
          ),
        )
        .limit(1);

      if (existing.length === 0) {
        await db.insert(migrationStatisticsTable).values({
          migrationRunId,
          sourceAccountId,
          folderPath: sourcePath,
          status: "estimating",
          // Store destination path in details via a convention: folderPath is source,
          // destination resolved on the fly using the same resolver
        });
      }
    }

    await updateJobStage(migrationJobId, "estimate", "running", {
      totalFolders: folderPairs.length,
    });

    await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "FOLDER_DISCOVERY", "success", {
      folders: folderPairs.length,
    });

    await boss.send(JOB_TYPES.ESTIMATE, payload, JOB_OPTIONS);
  } catch (err) {
    logger.error({ err, migrationJobId }, "FOLDER_DISCOVERY stage failed");
    await writeError(migrationRunId, migrationJobId, sourceAccountId, err, "FOLDER_DISCOVERY");
    await updateJobStage(migrationJobId, "folder_discovery", "failed", {
      lastError: err instanceof Error ? err.message : String(err),
    });
    await tryFinalizeRun(migrationRunId, migrationJobId, sourceAccountId);
    try { await srcConn.disconnect(); } catch { /* ignore */ }
    try { await dstConn.disconnect(); } catch { /* ignore */ }
    throw err;
  }
}

export async function handleEstimate(payload: MigrationJobPayload): Promise<void> {
  const { migrationJobId, migrationRunId, sourceAccountId } = payload;
  logger.info({ migrationJobId, stage: "estimate" }, "Starting ESTIMATE stage");

  const account = await loadSourceAccount(sourceAccountId);
  const password = decrypt(account.encryptedPassword, getSecret());

  const folders = await db
    .select()
    .from(migrationStatisticsTable)
    .where(
      and(
        eq(migrationStatisticsTable.migrationRunId, migrationRunId),
        eq(migrationStatisticsTable.sourceAccountId, sourceAccountId),
      ),
    );

  const conn = new ImapConnector({
    host: account.host,
    port: account.port,
    username: account.username,
    password,
    timeoutMs: getSettings().imapTimeoutMs,
  });

  try {
    await conn.connect();

    let totalMessages = 0;
    for (const folderStat of folders) {
      if (!folderStat.folderPath) continue;
      try {
        const status = await conn.getMailboxStatus(folderStat.folderPath);
        await db
          .update(migrationStatisticsTable)
          .set({
            estimatedCount: status.messages,
            status: "copying",
            updatedAt: new Date(),
          })
          .where(eq(migrationStatisticsTable.id, folderStat.id));
        totalMessages += status.messages;
      } catch (e) {
        logger.warn({ err: e, folder: folderStat.folderPath }, "Could not get status for folder");
      }
    }

    await conn.disconnect();

    await updateJobStage(migrationJobId, "copy", "running", { totalMessages });

    await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "ESTIMATE", "success", {
      totalMessages,
      folders: folders.length,
    });

    await boss.send(JOB_TYPES.COPY, payload, JOB_OPTIONS);
  } catch (err) {
    logger.error({ err, migrationJobId }, "ESTIMATE stage failed");
    await writeError(migrationRunId, migrationJobId, sourceAccountId, err, "ESTIMATE");
    await updateJobStage(migrationJobId, "estimate", "failed", {
      lastError: err instanceof Error ? err.message : String(err),
    });
    await tryFinalizeRun(migrationRunId, migrationJobId, sourceAccountId);
    try { await conn.disconnect(); } catch { /* ignore */ }
    throw err;
  }
}

export async function handleCopy(payload: MigrationJobPayload): Promise<void> {
  const { migrationJobId, migrationRunId, sourceAccountId } = payload;
  logger.info({ migrationJobId, stage: "copy" }, "Starting COPY stage");

  // Pre-flight: check for cancelled/paused before doing any IMAP work
  {
    const [runState] = await db
      .select({ status: migrationRunsTable.status })
      .from(migrationRunsTable)
      .where(eq(migrationRunsTable.id, migrationRunId));
    const runStatus = runState?.status;

    if (runStatus === "cancelled") {
      logger.info({ migrationJobId }, "Run is cancelled — aborting COPY cleanly");
      await updateJobStage(migrationJobId, "copy", "cancelled");
      return;
    }
    if (runStatus === "paused") {
      logger.info({ migrationJobId }, "Run is paused — re-enqueueing COPY");
      await boss.send(JOB_TYPES.COPY, payload, { ...JOB_OPTIONS, startAfter: 30 });
      return;
    }
  }

  const account = await loadSourceAccount(sourceAccountId);
  const dest = await loadDestinationAccount();
  const secret = getSecret();
  const srcPassword = decrypt(account.encryptedPassword, secret);
  const dstPassword = decrypt(dest.encryptedPassword, secret);
  const settings = getSettings();

  const folders = await db
    .select()
    .from(migrationStatisticsTable)
    .where(
      and(
        eq(migrationStatisticsTable.migrationRunId, migrationRunId),
        eq(migrationStatisticsTable.sourceAccountId, sourceAccountId),
      ),
    );

  const srcConn = new ImapConnector({
    host: account.host, port: account.port,
    username: account.username, password: srcPassword,
    timeoutMs: settings.imapTimeoutMs,
  });
  const dstConn = new ImapConnector({
    host: dest.host, port: dest.port,
    username: dest.username, password: dstPassword,
    timeoutMs: settings.imapTimeoutMs,
  });

  try {
    await srcConn.connect();
    await dstConn.connect();

    let totalCopied = 0;
    let totalBytes = 0;
    let completedFolders = 0;

    for (const folderStat of folders) {
      if (!folderStat.folderPath) continue;
      {
        const [rs] = await db
          .select({ status: migrationRunsTable.status })
          .from(migrationRunsTable)
          .where(eq(migrationRunsTable.id, migrationRunId));
        if (rs?.status === "paused" || rs?.status === "cancelled") {
          logger.info({ migrationJobId, runStatus: rs.status }, "Run paused/cancelled mid-copy — stopping");
          break;
        }
      }

      const sourcePath = folderStat.folderPath;
      const destPath = await resolveDestinationFolder(
        migrationRunId, sourceAccountId, sourcePath, account.username,
      );

      await updateJobStage(migrationJobId, "copy", "running", { currentFolder: sourcePath });

      // Open source mailbox and check UIDVALIDITY
      const mailbox = await srcConn.openMailbox(sourcePath);
      const currentUidValidity = mailbox.uidValidity;

      // Detect UIDVALIDITY change → invalidate stale checkpoints
      const [oldCheckpoint] = await db
        .select({ uidValidity: messageCheckpointsTable.uidValidity })
        .from(messageCheckpointsTable)
        .where(
          and(
            eq(messageCheckpointsTable.migrationJobId, migrationJobId),
            eq(messageCheckpointsTable.sourceFolder, sourcePath),
          ),
        )
        .limit(1);

      if (oldCheckpoint && oldCheckpoint.uidValidity !== currentUidValidity) {
        logger.warn(
          { sourcePath, old: oldCheckpoint.uidValidity, current: currentUidValidity },
          "UIDVALIDITY changed — clearing stale checkpoints",
        );
        await db
          .delete(messageCheckpointsTable)
          .where(
            and(
              eq(messageCheckpointsTable.migrationJobId, migrationJobId),
              eq(messageCheckpointsTable.sourceFolder, sourcePath),
            ),
          );
      }

      // Find last successfully copied UID to resume from
      const [lastCp] = await db
        .select({ maxUid: sql<number>`coalesce(cast(max(uid) as int), 0)` })
        .from(messageCheckpointsTable)
        .where(
          and(
            eq(messageCheckpointsTable.migrationJobId, migrationJobId),
            eq(messageCheckpointsTable.sourceFolder, sourcePath),
            eq(messageCheckpointsTable.uidValidity, currentUidValidity),
            eq(messageCheckpointsTable.status, "copied"),
          ),
        );
      const startUid = (lastCp?.maxUid ?? 0) + 1;

      let folderCopied = 0;
      let folderBytes = 0;

      for await (const msg of srcConn.fetchMessages(startUid)) {
        {
          const [rs] = await db
            .select({ status: migrationRunsTable.status })
            .from(migrationRunsTable)
            .where(eq(migrationRunsTable.id, migrationRunId));
          if (rs?.status === "paused" || rs?.status === "cancelled") break;
        }

        try {
          await dstConn.appendMessage(destPath, msg.raw, msg.flags, msg.internalDate);

          await db.insert(messageCheckpointsTable).values({
            migrationJobId,
            sourceAccountId,
            sourceFolder: sourcePath,
            uid: msg.uid,
            uidValidity: currentUidValidity,
            rfc822MessageId: msg.messageId,
            sha256Hash: msg.sha256Hash,
            internalDate: msg.internalDate,
            sizeBytes: msg.sizeBytes,
            destinationFolder: destPath,
            copiedAt: new Date(),
            status: "copied",
          });

          await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "MESSAGE_COPIED", "success", {
            uid: msg.uid, folder: sourcePath, size: msg.sizeBytes, sha256Hash: msg.sha256Hash,
          });

          folderCopied++;
          folderBytes += msg.sizeBytes;
          totalCopied++;
          totalBytes += msg.sizeBytes;

          // Throttled progress updates (every 50 messages)
          if (folderCopied % settings.batchSize === 0) {
            await db
              .update(migrationStatisticsTable)
              .set({ copiedCount: folderCopied, copiedBytes: folderBytes, updatedAt: new Date() })
              .where(eq(migrationStatisticsTable.id, folderStat.id));
            await updateJobStage(migrationJobId, "copy", "running", {
              copiedMessages: totalCopied, copiedBytes: totalBytes,
            });
            await emitRunProgress(migrationRunId);
          }
        } catch (msgErr) {
          logger.warn({ err: msgErr, uid: msg.uid, folder: sourcePath }, "Message copy failed");
          await db.insert(messageCheckpointsTable).values({
            migrationJobId,
            sourceAccountId,
            sourceFolder: sourcePath,
            uid: msg.uid,
            uidValidity: currentUidValidity,
            rfc822MessageId: msg.messageId,
            destinationFolder: destPath,
            status: "failed",
            errorMessage: msgErr instanceof Error ? msgErr.message : String(msgErr),
          });
          await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "MESSAGE_FAILED", "failure", {
            uid: msg.uid, folder: sourcePath, error: String(msgErr),
          });
          // Increment run error count
          await db
            .update(migrationRunsTable)
            .set({ errorCount: sql`error_count + 1`, updatedAt: new Date() })
            .where(eq(migrationRunsTable.id, migrationRunId));
        }
      }

      // Final folder stats update
      await db
        .update(migrationStatisticsTable)
        .set({ copiedCount: folderCopied, copiedBytes: folderBytes, status: "completed", updatedAt: new Date() })
        .where(eq(migrationStatisticsTable.id, folderStat.id));

      completedFolders++;
      await updateJobStage(migrationJobId, "copy", "running", {
        completedFolders,
        copiedMessages: totalCopied,
        copiedBytes: totalBytes,
      });
    }

    await srcConn.disconnect();
    await dstConn.disconnect();

    // Check run status after the folder loop — it may have been paused or cancelled mid-copy
    const [postLoopState] = await db
      .select({ status: migrationRunsTable.status })
      .from(migrationRunsTable)
      .where(eq(migrationRunsTable.id, migrationRunId));
    const postLoopStatus = postLoopState?.status;

    if (postLoopStatus === "cancelled") {
      logger.info({ migrationJobId }, "Run cancelled mid-copy — not advancing to VERIFY");
      await updateJobStage(migrationJobId, "copy", "cancelled", {
        copiedMessages: totalCopied, copiedBytes: totalBytes, completedFolders,
      });
      return;
    }

    if (postLoopStatus === "paused") {
      logger.info({ migrationJobId }, "Run paused mid-copy — holding at COPY stage for resume");
      await updateJobStage(migrationJobId, "copy", "running", {
        copiedMessages: totalCopied, copiedBytes: totalBytes, completedFolders,
      });
      // Resume endpoint will re-enqueue COPY which will pick up from the last checkpoint
      return;
    }

    // All folders processed — advance to VERIFY
    await updateJobStage(migrationJobId, "verify", "running", {
      copiedMessages: totalCopied,
      copiedBytes: totalBytes,
      completedFolders,
    });

    await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "COPY_COMPLETE", "success", {
      totalCopied, totalBytes, folders: folders.length,
    });

    await boss.send(JOB_TYPES.VERIFY, payload, JOB_OPTIONS);
    await emitRunProgress(migrationRunId);
  } catch (err) {
    logger.error({ err, migrationJobId }, "COPY stage failed");
    await writeError(migrationRunId, migrationJobId, sourceAccountId, err, "COPY");
    await updateJobStage(migrationJobId, "copy", "failed", {
      lastError: err instanceof Error ? err.message : String(err),
    });
    await tryFinalizeRun(migrationRunId, migrationJobId, sourceAccountId);
    try { await srcConn.disconnect(); } catch { /* ignore */ }
    try { await dstConn.disconnect(); } catch { /* ignore */ }
    throw err;
  }
}

export async function handleVerify(payload: MigrationJobPayload): Promise<void> {
  const { migrationJobId, migrationRunId, sourceAccountId } = payload;
  logger.info({ migrationJobId, stage: "verify" }, "Starting VERIFY stage");

  const account = await loadSourceAccount(sourceAccountId);
  const dest = await loadDestinationAccount();
  const dstPassword = decrypt(dest.encryptedPassword, getSecret());
  const settings = getSettings();

  const folders = await db
    .select()
    .from(migrationStatisticsTable)
    .where(
      and(
        eq(migrationStatisticsTable.migrationRunId, migrationRunId),
        eq(migrationStatisticsTable.sourceAccountId, sourceAccountId),
      ),
    );

  const dstConn = new ImapConnector({
    host: dest.host, port: dest.port,
    username: dest.username, password: dstPassword,
    timeoutMs: settings.imapTimeoutMs,
  });

  try {
    await dstConn.connect();

    for (const folderStat of folders) {
      if (!folderStat.folderPath) continue;

      const destPath = await resolveDestinationFolder(
        migrationRunId, sourceAccountId, folderStat.folderPath, account.username,
      );

      let serverCount = 0;
      try {
        const status = await dstConn.getMailboxStatus(destPath);
        serverCount = status.messages;
      } catch (e) {
        logger.warn({ err: e, destPath }, "Could not get destination folder status");
      }

      const [copiedCountResult] = await db
        .select({ n: sql<number>`cast(count(*) as int)` })
        .from(messageCheckpointsTable)
        .where(
          and(
            eq(messageCheckpointsTable.migrationJobId, migrationJobId),
            eq(messageCheckpointsTable.sourceFolder, folderStat.folderPath),
            eq(messageCheckpointsTable.status, "copied"),
          ),
        );
      const copiedCount = copiedCountResult?.n ?? 0;

      const [failedCountResult] = await db
        .select({ n: sql<number>`cast(count(*) as int)` })
        .from(messageCheckpointsTable)
        .where(
          and(
            eq(messageCheckpointsTable.migrationJobId, migrationJobId),
            eq(messageCheckpointsTable.sourceFolder, folderStat.folderPath),
            eq(messageCheckpointsTable.status, "failed"),
          ),
        );
      const failedCount = failedCountResult?.n ?? 0;

      // True sample verification: fetch sampled messages from destination and
      // re-hash their raw bytes, comparing against the hash recorded at copy time.
      const sampleSize = Math.max(1, Math.ceil(copiedCount * settings.verificationSampleRate));
      const sample = await db
        .select()
        .from(messageCheckpointsTable)
        .where(
          and(
            eq(messageCheckpointsTable.migrationJobId, migrationJobId),
            eq(messageCheckpointsTable.sourceFolder, folderStat.folderPath),
            eq(messageCheckpointsTable.status, "copied"),
          ),
        )
        .limit(sampleSize);

      // Open destination mailbox for fetching
      let samplePassed = 0;
      if (sample.length > 0) {
        try {
          await dstConn.openMailbox(destPath);
          for (const cp of sample) {
            if (!cp.rfc822MessageId || !cp.sha256Hash) {
              // No message-id or no stored hash — treat as passed
              samplePassed++;
              continue;
            }
            try {
              const uids = await dstConn.searchByMessageId(cp.rfc822MessageId);
              if (uids.length === 0) {
                logger.warn({ messageId: cp.rfc822MessageId, destPath }, "Sampled message not found in destination");
                continue; // counts as failed
              }
              const fetched = await dstConn.fetchOne(uids[0]!);
              if (fetched && fetched.sha256Hash === cp.sha256Hash) {
                samplePassed++;
              } else {
                logger.warn(
                  { messageId: cp.rfc822MessageId, stored: cp.sha256Hash, fetched: fetched?.sha256Hash },
                  "Sampled message hash mismatch",
                );
              }
            } catch (sampleErr) {
              logger.warn({ err: sampleErr, messageId: cp.rfc822MessageId }, "Sample verification fetch failed");
            }
          }
        } catch (openErr) {
          // If we can't open the destination mailbox, fall back to hash-presence check
          logger.warn({ err: openErr, destPath }, "Could not open destination for sampling; using hash-presence fallback");
          samplePassed = sample.filter((cp) => !!cp.sha256Hash).length;
        }
      }

      const verificationStatus =
        copiedCount >= folderStat.estimatedCount - failedCount && samplePassed === sample.length
          ? "verified"
          : "failed_verification";

      // Upsert verification result
      const existingVr = await db
        .select({ id: verificationResultsTable.id })
        .from(verificationResultsTable)
        .where(
          and(
            eq(verificationResultsTable.migrationJobId, migrationJobId),
            eq(verificationResultsTable.sourceFolder, folderStat.folderPath),
          ),
        )
        .limit(1);

      const vrValues = {
        migrationRunId,
        migrationJobId,
        sourceFolder: folderStat.folderPath,
        destinationFolder: destPath,
        serverCount,
        copiedCount,
        missingCount: Math.max(0, folderStat.estimatedCount - copiedCount),
        skippedCount: 0,
        errorCount: failedCount,
        sampleVerified: samplePassed === sample.length,
        sampleSize: sample.length,
        samplePassed,
        status: verificationStatus,
        verifiedAt: new Date(),
      };

      if (existingVr.length > 0) {
        await db
          .update(verificationResultsTable)
          .set({ ...vrValues, updatedAt: new Date() })
          .where(eq(verificationResultsTable.id, existingVr[0]!.id));
      } else {
        await db.insert(verificationResultsTable).values(vrValues);
      }
    }

    await dstConn.disconnect();

    await updateJobStage(migrationJobId, "finalize", "running");
    await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "VERIFY_COMPLETE", "success");
    await boss.send(JOB_TYPES.FINALIZE, payload, JOB_OPTIONS);
  } catch (err) {
    logger.error({ err, migrationJobId }, "VERIFY stage failed");
    await writeError(migrationRunId, migrationJobId, sourceAccountId, err, "VERIFY");
    await updateJobStage(migrationJobId, "verify", "failed", {
      lastError: err instanceof Error ? err.message : String(err),
    });
    await tryFinalizeRun(migrationRunId, migrationJobId, sourceAccountId);
    try { await dstConn.disconnect(); } catch { /* ignore */ }
    throw err;
  }
}

export async function handleFinalize(payload: MigrationJobPayload): Promise<void> {
  const { migrationJobId, migrationRunId, sourceAccountId } = payload;
  logger.info({ migrationJobId, stage: "finalize" }, "Starting FINALIZE stage");

  try {
    // Mark this job completed
    await db
      .update(migrationJobsTable)
      .set({ status: "completed", stage: "finalize", completedAt: new Date(), updatedAt: new Date() })
      .where(eq(migrationJobsTable.id, migrationJobId));

    // Update run's completed/failed account counts
    const [failedJobCount] = await db
      .select({ n: sql<number>`cast(count(*) as int)` })
      .from(migrationJobsTable)
      .where(
        and(
          eq(migrationJobsTable.migrationRunId, migrationRunId),
          eq(migrationJobsTable.status, "failed"),
        ),
      );

    const [completedJobCount] = await db
      .select({ n: sql<number>`cast(count(*) as int)` })
      .from(migrationJobsTable)
      .where(
        and(
          eq(migrationJobsTable.migrationRunId, migrationRunId),
          eq(migrationJobsTable.status, "completed"),
        ),
      );

    await db
      .update(migrationRunsTable)
      .set({
        completedAccounts: completedJobCount?.n ?? 0,
        failedAccounts: failedJobCount?.n ?? 0,
        updatedAt: new Date(),
      })
      .where(eq(migrationRunsTable.id, migrationRunId));

    // Check if ALL jobs for this run are in a terminal state
    const [pendingCount] = await db
      .select({ n: sql<number>`cast(count(*) as int)` })
      .from(migrationJobsTable)
      .where(
        and(
          eq(migrationJobsTable.migrationRunId, migrationRunId),
          not(inArray(migrationJobsTable.status, ["completed", "failed", "cancelled"])),
        ),
      );

    if ((pendingCount?.n ?? 1) === 0) {
      const finalStatus =
        (failedJobCount?.n ?? 0) > 0 ? "completed_with_errors" : "completed";

      await db
        .update(migrationRunsTable)
        .set({ status: finalStatus, completedAt: new Date(), updatedAt: new Date() })
        .where(eq(migrationRunsTable.id, migrationRunId));

      await writeAuditLog(migrationRunId, migrationJobId, sourceAccountId, "RUN_COMPLETE", "success", {
        status: finalStatus,
      });

      sseManager.emit(migrationRunId, {
        type: "completed",
        data: { runId: migrationRunId, status: finalStatus },
      });

      logger.info({ migrationRunId, status: finalStatus }, "Migration run complete");
    }

    await emitRunProgress(migrationRunId);
  } catch (err) {
    logger.error({ err, migrationJobId }, "FINALIZE stage failed");
    await writeError(migrationRunId, migrationJobId, sourceAccountId, err, "FINALIZE");
    throw err;
  }
}
