import { Router, type IRouter, type Response } from "express";
import { db } from "@workspace/db";
import {
  migrationRunsTable,
  migrationJobsTable,
  folderMappingsTable,
  auditLogsTable,
  verificationResultsTable,
  migrationStatisticsTable,
  sourceAccountsTable,
} from "@workspace/db";
import { eq, and, sql, desc, not, inArray } from "drizzle-orm";
import boss from "../lib/boss";
import { sseManager } from "../lib/sse-manager";
import { parsePagination, paginated } from "../lib/pagination";
import { JOB_TYPES, JOB_OPTIONS, type MigrationJobPayload } from "../workers/job-types";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const STAGE_TO_JOB_TYPE: Record<string, string> = {
  connect: JOB_TYPES.CONNECT,
  folder_discovery: JOB_TYPES.FOLDER_DISCOVERY,
  estimate: JOB_TYPES.ESTIMATE,
  copy: JOB_TYPES.COPY,
  verify: JOB_TYPES.VERIFY,
  finalize: JOB_TYPES.FINALIZE,
};

// ─── Migration Runs ───────────────────────────────────────────────────────────

router.get("/migrations", async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>);
  const { status } = req.query as Record<string, string | undefined>;

  const whereClause = status ? eq(migrationRunsTable.status, status) : undefined;

  const items = await db
    .select()
    .from(migrationRunsTable)
    .where(whereClause)
    .orderBy(desc(migrationRunsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [countRow] = await db
    .select({ total: sql<number>`cast(count(*) as int)` })
    .from(migrationRunsTable)
    .where(whereClause);

  res.json(paginated(items, page, limit, countRow?.total ?? 0));
});

router.post("/migrations", async (req, res) => {
  const { sourceAccountIds, dateFilterFrom, dateFilterTo } = req.body as {
    sourceAccountIds?: string[];
    dateFilterFrom?: string;
    dateFilterTo?: string;
  };

  // Determine which accounts to include
  let accounts: Array<{ id: string }>;
  if (sourceAccountIds && sourceAccountIds.length > 0) {
    accounts = await db
      .select({ id: sourceAccountsTable.id })
      .from(sourceAccountsTable)
      .where(inArray(sourceAccountsTable.id, sourceAccountIds));
  } else {
    accounts = await db
      .select({ id: sourceAccountsTable.id })
      .from(sourceAccountsTable)
      .where(eq(sourceAccountsTable.status, "active"));
  }

  if (accounts.length === 0) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "No active source accounts found" });
    return;
  }

  // Create run record
  const [run] = await db
    .insert(migrationRunsTable)
    .values({
      status: "pending",
      totalAccounts: accounts.length,
      dateFilterFrom: dateFilterFrom ? new Date(dateFilterFrom) : null,
      dateFilterTo: dateFilterTo ? new Date(dateFilterTo) : null,
      startedAt: new Date(),
    })
    .returning();

  // Create per-account jobs and enqueue CONNECT stage
  for (const account of accounts) {
    const [job] = await db
      .insert(migrationJobsTable)
      .values({
        migrationRunId: run!.id,
        sourceAccountId: account.id,
        stage: "connect",
        status: "pending",
      })
      .returning();

    const payload: MigrationJobPayload = {
      migrationJobId: job!.id,
      migrationRunId: run!.id,
      sourceAccountId: account.id,
    };

    const pgBossJobId = await boss.send(JOB_TYPES.CONNECT, payload, JOB_OPTIONS);

    if (pgBossJobId) {
      await db
        .update(migrationJobsTable)
        .set({ pgBossJobId, status: "running", startedAt: new Date(), updatedAt: new Date() })
        .where(eq(migrationJobsTable.id, job!.id));
    }
  }

  const [updatedRun] = await db
    .update(migrationRunsTable)
    .set({ status: "running", updatedAt: new Date() })
    .where(eq(migrationRunsTable.id, run!.id))
    .returning();

  logger.info({ runId: run!.id, accounts: accounts.length }, "Migration run started");
  res.status(201).json(updatedRun);
});

router.get("/migrations/:id", async (req, res) => {
  const [run] = await db
    .select()
    .from(migrationRunsTable)
    .where(eq(migrationRunsTable.id, req.params["id"]!));

  if (!run) {
    res.status(404).json({ code: "NOT_FOUND", message: "Migration run not found" });
    return;
  }
  res.json(run);
});

router.post("/migrations/:id/pause", async (req, res) => {
  const id = req.params["id"]!;
  const [run] = await db.select().from(migrationRunsTable).where(eq(migrationRunsTable.id, id));

  if (!run) {
    res.status(404).json({ code: "NOT_FOUND", message: "Migration run not found" });
    return;
  }
  if (run.status !== "running") {
    res.status(409).json({ code: "CONFLICT", message: `Cannot pause a run with status '${run.status}'` });
    return;
  }

  const [updated] = await db
    .update(migrationRunsTable)
    .set({ status: "paused", updatedAt: new Date() })
    .where(eq(migrationRunsTable.id, id))
    .returning();

  sseManager.emit(id, { type: "stage_change", data: { runId: id, status: "paused" } });
  res.json(updated);
});

router.post("/migrations/:id/resume", async (req, res) => {
  const id = req.params["id"]!;
  const [run] = await db.select().from(migrationRunsTable).where(eq(migrationRunsTable.id, id));

  if (!run) {
    res.status(404).json({ code: "NOT_FOUND", message: "Migration run not found" });
    return;
  }
  if (run.status !== "paused") {
    res.status(409).json({ code: "CONFLICT", message: `Cannot resume a run with status '${run.status}'` });
    return;
  }

  await db
    .update(migrationRunsTable)
    .set({ status: "running", updatedAt: new Date() })
    .where(eq(migrationRunsTable.id, id));

  // Re-enqueue jobs for non-completed accounts
  const incompleteJobs = await db
    .select()
    .from(migrationJobsTable)
    .where(
      and(
        eq(migrationJobsTable.migrationRunId, id),
        not(inArray(migrationJobsTable.status, ["completed", "failed", "cancelled"])),
      ),
    );

  for (const job of incompleteJobs) {
    const jobType = STAGE_TO_JOB_TYPE[job.stage];
    if (jobType) {
      const payload: MigrationJobPayload = {
        migrationJobId: job.id,
        migrationRunId: id,
        sourceAccountId: job.sourceAccountId,
      };
      const pgBossJobId = await boss.send(jobType, payload, JOB_OPTIONS);
      if (pgBossJobId) {
        await db
          .update(migrationJobsTable)
          .set({ pgBossJobId, status: "running", updatedAt: new Date() })
          .where(eq(migrationJobsTable.id, job.id));
      }
    }
  }

  const [updated] = await db.select().from(migrationRunsTable).where(eq(migrationRunsTable.id, id));
  sseManager.emit(id, { type: "stage_change", data: { runId: id, status: "running" } });
  res.json(updated);
});

router.post("/migrations/:id/cancel", async (req, res) => {
  const id = req.params["id"]!;
  const [run] = await db.select().from(migrationRunsTable).where(eq(migrationRunsTable.id, id));

  if (!run) {
    res.status(404).json({ code: "NOT_FOUND", message: "Migration run not found" });
    return;
  }
  if (run.status === "completed" || run.status === "cancelled" || run.status === "completed_with_errors") {
    res.status(409).json({ code: "CONFLICT", message: `Cannot cancel a run with status '${run.status}'` });
    return;
  }

  // Cancel all pending jobs
  const pendingJobs = await db
    .select()
    .from(migrationJobsTable)
    .where(
      and(
        eq(migrationJobsTable.migrationRunId, id),
        not(inArray(migrationJobsTable.status, ["completed", "failed", "cancelled"])),
      ),
    );

  await db
    .update(migrationJobsTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(
      and(
        eq(migrationJobsTable.migrationRunId, id),
        not(inArray(migrationJobsTable.status, ["completed", "failed"])),
      ),
    );

  // Try to cancel pg-boss jobs
  for (const job of pendingJobs) {
    if (job.pgBossJobId) {
      try {
        await boss.cancel("migration:*", job.pgBossJobId);
      } catch {
        // May already be complete — safe to ignore
      }
    }
  }

  const [updated] = await db
    .update(migrationRunsTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(migrationRunsTable.id, id))
    .returning();

  sseManager.emit(id, { type: "completed", data: { runId: id, status: "cancelled" } });
  res.json(updated);
});

// ─── SSE progress stream ──────────────────────────────────────────────────────
router.get("/migrations/:id/progress", async (req, res: Response) => {
  const id = req.params["id"]!;
  const [run] = await db
    .select({ id: migrationRunsTable.id })
    .from(migrationRunsTable)
    .where(eq(migrationRunsTable.id, id));

  if (!run) {
    res.status(404).json({ code: "NOT_FOUND", message: "Migration run not found" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  sseManager.addClient(id, res);

  const heartbeat = setInterval(() => {
    sseManager.heartbeat(id);
  }, 15_000);

  req.on("close", () => {
    clearInterval(heartbeat);
    sseManager.removeClient(id, res);
  });
});

// ─── Run report ───────────────────────────────────────────────────────────────
router.get("/migrations/:id/report", async (req, res) => {
  const id = req.params["id"]!;
  const [run] = await db.select().from(migrationRunsTable).where(eq(migrationRunsTable.id, id));

  if (!run) {
    res.status(404).json({ code: "NOT_FOUND", message: "Migration run not found" });
    return;
  }

  const [stats] = await db
    .select({
      totalMessages: sql<number>`coalesce(cast(sum(estimated_count) as int), 0)`,
      copiedMessages: sql<number>`coalesce(cast(sum(copied_count) as int), 0)`,
      totalBytes: sql<number>`coalesce(cast(sum(estimated_bytes) as bigint), 0)`,
      copiedBytes: sql<number>`coalesce(cast(sum(copied_bytes) as bigint), 0)`,
    })
    .from(migrationStatisticsTable)
    .where(eq(migrationStatisticsTable.migrationRunId, id));

  const verifications = await db
    .select()
    .from(verificationResultsTable)
    .where(eq(verificationResultsTable.migrationRunId, id));

  // Verification pass rate: fraction of folders with status "verified"
  const verificationPassRate = verifications.length > 0
    ? verifications.filter((v) => v.status === "verified").length / verifications.length
    : null;

  // Retry recommendations: failed jobs where the source account had repeated errors
  const failedJobs = await db
    .select({
      sourceAccountId: migrationJobsTable.sourceAccountId,
      username: sourceAccountsTable.username,
      lastError: migrationJobsTable.lastError,
    })
    .from(migrationJobsTable)
    .innerJoin(sourceAccountsTable, eq(migrationJobsTable.sourceAccountId, sourceAccountsTable.id))
    .where(
      and(
        eq(migrationJobsTable.migrationRunId, id),
        eq(migrationJobsTable.status, "failed"),
      ),
    );

  const retryRecommendations = failedJobs.map((j) => ({
    sourceAccountId: j.sourceAccountId,
    username: j.username,
    reason: j.lastError ?? "Unknown error",
  }));

  res.json({
    migrationRunId: run.id,
    status: run.status,
    totalAccounts: run.totalAccounts,
    completedAccounts: run.completedAccounts,
    failedAccounts: run.failedAccounts,
    totalMessages: stats?.totalMessages ?? 0,
    copiedMessages: stats?.copiedMessages ?? 0,
    totalBytes: stats?.totalBytes ?? 0,
    copiedBytes: stats?.copiedBytes ?? 0,
    elapsedMs: run.startedAt
      ? (run.completedAt ?? new Date()).getTime() - run.startedAt.getTime()
      : null,
    verificationPassRate,
    retryRecommendations,
  });
});

// ─── Migration Jobs ───────────────────────────────────────────────────────────
router.get("/migrations/:id/jobs", async (req, res) => {
  const id = req.params["id"]!;
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>);
  const { status } = req.query as Record<string, string | undefined>;

  const conditions = [eq(migrationJobsTable.migrationRunId, id)];
  if (status) conditions.push(eq(migrationJobsTable.status, status));
  const whereClause = and(...conditions);

  const items = await db
    .select()
    .from(migrationJobsTable)
    .where(whereClause)
    .orderBy(desc(migrationJobsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [countRow] = await db
    .select({ total: sql<number>`cast(count(*) as int)` })
    .from(migrationJobsTable)
    .where(whereClause);

  res.json(paginated(items, page, limit, countRow?.total ?? 0));
});

router.get("/migrations/:id/jobs/:jobId", async (req, res) => {
  const [job] = await db
    .select()
    .from(migrationJobsTable)
    .where(
      and(
        eq(migrationJobsTable.migrationRunId, req.params["id"]!),
        eq(migrationJobsTable.id, req.params["jobId"]!),
      ),
    );

  if (!job) {
    res.status(404).json({ code: "NOT_FOUND", message: "Migration job not found" });
    return;
  }
  res.json(job);
});

// ─── Folder Mappings ──────────────────────────────────────────────────────────
router.get("/migrations/:id/folder-mappings", async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>);

  const items = await db
    .select()
    .from(folderMappingsTable)
    .where(eq(folderMappingsTable.migrationRunId, req.params["id"]!))
    .orderBy(desc(folderMappingsTable.priority))
    .limit(limit)
    .offset(offset);

  const [countRow] = await db
    .select({ total: sql<number>`cast(count(*) as int)` })
    .from(folderMappingsTable)
    .where(eq(folderMappingsTable.migrationRunId, req.params["id"]!));

  res.json(paginated(items, page, limit, countRow?.total ?? 0));
});

router.post("/migrations/:id/folder-mappings", async (req, res) => {
  const runId = req.params["id"]!;
  const { sourcePattern, destinationPattern, mappingType, priority, sourceAccountId } = req.body as {
    sourcePattern: string;
    destinationPattern: string;
    mappingType?: "manual" | "wildcard" | "template";
    priority?: number;
    sourceAccountId?: string;
  };

  if (!sourcePattern || !destinationPattern) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "sourcePattern and destinationPattern are required" });
    return;
  }

  const [mapping] = await db
    .insert(folderMappingsTable)
    .values({
      migrationRunId: runId,
      sourceAccountId: sourceAccountId ?? null,
      sourcePattern,
      destinationPattern,
      mappingType: mappingType ?? "manual",
      priority: priority ?? 0,
      status: "active",
    })
    .returning();

  res.status(201).json(mapping);
});

router.put("/migrations/:id/folder-mappings/:mappingId", async (req, res) => {
  const [existing] = await db
    .select({ id: folderMappingsTable.id })
    .from(folderMappingsTable)
    .where(
      and(
        eq(folderMappingsTable.migrationRunId, req.params["id"]!),
        eq(folderMappingsTable.id, req.params["mappingId"]!),
      ),
    );

  if (!existing) {
    res.status(404).json({ code: "NOT_FOUND", message: "Folder mapping not found" });
    return;
  }

  const { sourcePattern, destinationPattern, mappingType, priority, status } = req.body as Record<string, unknown>;
  const update: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof sourcePattern === "string") update["sourcePattern"] = sourcePattern;
  if (typeof destinationPattern === "string") update["destinationPattern"] = destinationPattern;
  if (typeof mappingType === "string") update["mappingType"] = mappingType;
  if (typeof priority === "number") update["priority"] = priority;
  if (typeof status === "string") update["status"] = status;

  const [updated] = await db
    .update(folderMappingsTable)
    .set(update as never)
    .where(eq(folderMappingsTable.id, req.params["mappingId"]!))
    .returning();

  res.json(updated);
});

router.delete("/migrations/:id/folder-mappings/:mappingId", async (req, res) => {
  const [existing] = await db
    .select({ id: folderMappingsTable.id })
    .from(folderMappingsTable)
    .where(
      and(
        eq(folderMappingsTable.migrationRunId, req.params["id"]!),
        eq(folderMappingsTable.id, req.params["mappingId"]!),
      ),
    );

  if (!existing) {
    res.status(404).json({ code: "NOT_FOUND", message: "Folder mapping not found" });
    return;
  }

  await db.delete(folderMappingsTable).where(eq(folderMappingsTable.id, req.params["mappingId"]!));
  res.status(204).send();
});

// ─── Audit Logs ───────────────────────────────────────────────────────────────
router.get("/migrations/:id/audit-logs", async (req, res) => {
  const id = req.params["id"]!;
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>);
  const { status, sourceAccountId, fromDate, toDate } = req.query as Record<string, string | undefined>;

  const conditions = [eq(auditLogsTable.migrationRunId, id)];
  if (status) conditions.push(eq(auditLogsTable.status, status));
  if (sourceAccountId) conditions.push(eq(auditLogsTable.sourceAccountId, sourceAccountId));
  if (fromDate) conditions.push(sql`${auditLogsTable.createdAt} >= ${new Date(fromDate)}`);
  if (toDate) conditions.push(sql`${auditLogsTable.createdAt} <= ${new Date(toDate)}`);
  const whereClause = and(...conditions);

  const items = await db
    .select()
    .from(auditLogsTable)
    .where(whereClause)
    .orderBy(desc(auditLogsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [countRow] = await db
    .select({ total: sql<number>`cast(count(*) as int)` })
    .from(auditLogsTable)
    .where(whereClause);

  res.json(paginated(items, page, limit, countRow?.total ?? 0));
});

router.get("/migrations/:id/audit-logs/export", async (req, res) => {
  const id = req.params["id"]!;
  const [run] = await db
    .select({ id: migrationRunsTable.id })
    .from(migrationRunsTable)
    .where(eq(migrationRunsTable.id, id));

  if (!run) {
    res.status(404).json({ code: "NOT_FOUND", message: "Migration run not found" });
    return;
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="audit-log-${id}.csv"`);

  const header = "id,operation,sourceFolder,destinationFolder,messageId,uid,sha256Hash,sizeBytes,status,errorMessage,createdAt\r\n";
  res.write(header);

  // Stream in pages to avoid loading all into memory
  const PAGE = 500;
  let offset = 0;
  while (true) {
    const rows = await db
      .select()
      .from(auditLogsTable)
      .where(eq(auditLogsTable.migrationRunId, id))
      .orderBy(auditLogsTable.createdAt)
      .limit(PAGE)
      .offset(offset);

    if (rows.length === 0) break;

    for (const row of rows) {
      const cells = [
        row.id,
        row.operation,
        row.sourceFolder ?? "",
        row.destinationFolder ?? "",
        row.messageId ?? "",
        row.uid ?? "",
        row.sha256Hash ?? "",
        row.sizeBytes ?? "",
        row.status,
        (row.errorMessage ?? "").replace(/,/g, ";").replace(/\r?\n/g, " "),
        row.createdAt.toISOString(),
      ];
      res.write(cells.join(",") + "\r\n");
    }

    offset += PAGE;
    if (rows.length < PAGE) break;
  }

  res.end();
});

// ─── Verification Results ─────────────────────────────────────────────────────
router.get("/migrations/:id/verification", async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>);
  const id = req.params["id"]!;
  const { status } = req.query as Record<string, string | undefined>;

  const conditions = [eq(verificationResultsTable.migrationRunId, id)];
  if (status) conditions.push(eq(verificationResultsTable.status, status));
  const whereClause = and(...conditions);

  const items = await db
    .select()
    .from(verificationResultsTable)
    .where(whereClause)
    .orderBy(desc(verificationResultsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [countRow] = await db
    .select({ total: sql<number>`cast(count(*) as int)` })
    .from(verificationResultsTable)
    .where(whereClause);

  res.json(paginated(items, page, limit, countRow?.total ?? 0));
});

export default router;
