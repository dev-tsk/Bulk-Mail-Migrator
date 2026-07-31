import { Router, type IRouter } from "express";
import multer from "multer";
import { parse } from "csv-parse/sync";
import { db } from "@workspace/db";
import {
  sourceAccountsTable,
  type SourceAccount,
} from "@workspace/db";
import { eq, and, sql, desc, ilike } from "drizzle-orm";
import { encrypt, decrypt } from "@workspace/crypto";
import { ImapConnector } from "../lib/imap-connector";
import { classifyError } from "../lib/error-classifier";
import { parsePagination, paginated } from "../lib/pagination";
import { getSettings } from "../lib/settings";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

function getSecret(): string {
  const s = process.env["SESSION_SECRET"];
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

/** Strip encryptedPassword before sending to clients. */
function toSafe(account: SourceAccount) {
  const { encryptedPassword: _ep, ...safe } = account;
  return safe;
}

// ─── GET /source-accounts ────────────────────────────────────────────────────
router.get("/source-accounts", async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>);
  const { status, groupName, tag } = req.query as Record<string, string | undefined>;

  const conditions = [];
  if (status) conditions.push(eq(sourceAccountsTable.status, status));
  if (groupName) conditions.push(eq(sourceAccountsTable.groupName, groupName));
  // Postgres array @> operator: tags column must contain the requested tag value
  if (tag) conditions.push(sql`${sourceAccountsTable.tags} @> ARRAY[${tag}]::text[]`);
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const items = await db
    .select()
    .from(sourceAccountsTable)
    .where(whereClause)
    .orderBy(desc(sourceAccountsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [countRow] = await db
    .select({ total: sql<number>`cast(count(*) as int)` })
    .from(sourceAccountsTable)
    .where(whereClause);

  const total = countRow?.total ?? 0;

  res.json(paginated(items.map(toSafe), page, limit, total));
});

// ─── POST /source-accounts ───────────────────────────────────────────────────
router.post("/source-accounts", async (req, res) => {
  const { host, port, username, password, groupName, tags, notes } = req.body as {
    host: string;
    port?: number;
    username: string;
    password: string;
    groupName?: string;
    tags?: string[];
    notes?: string;
  };

  if (!host || !username || !password) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "host, username, and password are required" });
    return;
  }

  const encryptedPassword = encrypt(password, getSecret());

  const [account] = await db
    .insert(sourceAccountsTable)
    .values({
      host,
      port: port ?? 993,
      username,
      encryptedPassword,
      groupName: groupName ?? null,
      tags: tags ?? [],
      notes: notes ?? null,
      status: "active",
    })
    .returning();

  res.status(201).json(toSafe(account!));
});

// ─── POST /source-accounts/import ───────────────────────────────────────────
router.post("/source-accounts/import", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "CSV file is required" });
    return;
  }

  const updateExisting = req.body?.updateExisting === "true" || req.body?.updateExisting === true;
  const secret = getSecret();

  interface CsvRow {
    host?: string;
    port?: string;
    username?: string;
    password?: string;
    groupName?: string;
    tags?: string;
    notes?: string;
  }

  let records: CsvRow[];
  try {
    records = parse(req.file.buffer, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as CsvRow[];
  } catch (e) {
    res.status(400).json({ code: "PARSE_ERROR", message: `CSV parse error: ${String(e)}` });
    return;
  }

  let inserted = 0;
  let updated = 0;
  let failed = 0;
  const errors: Array<{ row: number; message: string }> = [];

  for (let i = 0; i < records.length; i++) {
    const row = records[i]!;
    const rowNum = i + 2; // 1-indexed + header row

    if (!row.host || !row.username || !row.password) {
      errors.push({ row: rowNum, message: "host, username, password are required" });
      failed++;
      continue;
    }

    try {
      const encryptedPassword = encrypt(row.password, secret);
      const tags = row.tags ? row.tags.split(";").map((t) => t.trim()).filter(Boolean) : [];

      if (updateExisting) {
        const [existing] = await db
          .select({ id: sourceAccountsTable.id })
          .from(sourceAccountsTable)
          .where(
            and(
              eq(sourceAccountsTable.username, row.username),
              eq(sourceAccountsTable.host, row.host),
            ),
          )
          .limit(1);

        if (existing) {
          await db
            .update(sourceAccountsTable)
            .set({
              encryptedPassword,
              port: row.port ? parseInt(row.port, 10) : 993,
              groupName: row.groupName ?? null,
              tags,
              notes: row.notes ?? null,
              updatedAt: new Date(),
            })
            .where(eq(sourceAccountsTable.id, existing.id));
          updated++;
          continue;
        }
      }

      await db.insert(sourceAccountsTable).values({
        host: row.host,
        port: row.port ? parseInt(row.port, 10) : 993,
        username: row.username,
        encryptedPassword,
        groupName: row.groupName ?? null,
        tags,
        notes: row.notes ?? null,
        status: "active",
      });
      inserted++;
    } catch (e) {
      errors.push({ row: rowNum, message: String(e) });
      failed++;
    }
  }

  res.json({ inserted, updated, failed, errors });
});

// ─── GET /source-accounts/:id ────────────────────────────────────────────────
router.get("/source-accounts/:id", async (req, res) => {
  const [account] = await db
    .select()
    .from(sourceAccountsTable)
    .where(eq(sourceAccountsTable.id, req.params["id"]!));

  if (!account) {
    res.status(404).json({ code: "NOT_FOUND", message: "Source account not found" });
    return;
  }
  res.json(toSafe(account));
});

// ─── PUT /source-accounts/:id ────────────────────────────────────────────────
router.put("/source-accounts/:id", async (req, res) => {
  const id = req.params["id"]!;
  const [existing] = await db
    .select()
    .from(sourceAccountsTable)
    .where(eq(sourceAccountsTable.id, id));

  if (!existing) {
    res.status(404).json({ code: "NOT_FOUND", message: "Source account not found" });
    return;
  }

  const { host, port, username, password, groupName, tags, notes, status } = req.body as Record<string, unknown>;
  const update: Partial<typeof sourceAccountsTable.$inferInsert> & { updatedAt: Date } = {
    updatedAt: new Date(),
  };
  if (typeof host === "string") update.host = host;
  if (typeof port === "number") update.port = port;
  if (typeof username === "string") update.username = username;
  if (typeof password === "string") update.encryptedPassword = encrypt(password as string, getSecret());
  if (typeof groupName === "string" || groupName === null) update.groupName = groupName as string | null;
  if (Array.isArray(tags)) update.tags = tags as string[];
  if (typeof notes === "string" || notes === null) update.notes = notes as string | null;
  if (typeof status === "string") update.status = status;

  const [updated] = await db
    .update(sourceAccountsTable)
    .set(update)
    .where(eq(sourceAccountsTable.id, id))
    .returning();

  res.json(toSafe(updated!));
});

// ─── DELETE /source-accounts/:id ─────────────────────────────────────────────
router.delete("/source-accounts/:id", async (req, res) => {
  const id = req.params["id"]!;
  const [existing] = await db
    .select({ id: sourceAccountsTable.id })
    .from(sourceAccountsTable)
    .where(eq(sourceAccountsTable.id, id));

  if (!existing) {
    res.status(404).json({ code: "NOT_FOUND", message: "Source account not found" });
    return;
  }

  await db.delete(sourceAccountsTable).where(eq(sourceAccountsTable.id, id));
  res.status(204).send();
});

// ─── POST /source-accounts/:id/enable ────────────────────────────────────────
router.post("/source-accounts/:id/enable", async (req, res) => {
  const id = req.params["id"]!;
  const [updated] = await db
    .update(sourceAccountsTable)
    .set({ status: "active", lastError: null, updatedAt: new Date() })
    .where(eq(sourceAccountsTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ code: "NOT_FOUND", message: "Source account not found" });
    return;
  }
  res.json(toSafe(updated));
});

// ─── POST /source-accounts/:id/disable ───────────────────────────────────────
router.post("/source-accounts/:id/disable", async (req, res) => {
  const id = req.params["id"]!;
  const [updated] = await db
    .update(sourceAccountsTable)
    .set({ status: "disabled", updatedAt: new Date() })
    .where(eq(sourceAccountsTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ code: "NOT_FOUND", message: "Source account not found" });
    return;
  }
  res.json(toSafe(updated));
});

// ─── POST /source-accounts/:id/test ──────────────────────────────────────────
router.post("/source-accounts/:id/test", async (req, res) => {
  const id = req.params["id"]!;
  const [account] = await db
    .select()
    .from(sourceAccountsTable)
    .where(eq(sourceAccountsTable.id, id));

  if (!account) {
    res.status(404).json({ code: "NOT_FOUND", message: "Source account not found" });
    return;
  }

  const password = decrypt(account.encryptedPassword, getSecret());
  const settings = getSettings();
  const start = Date.now();

  const connector = new ImapConnector({
    host: account.host,
    port: account.port,
    username: account.username,
    password,
    timeoutMs: settings.imapTimeoutMs,
  });

  try {
    await connector.connect();
    const folders = await connector.listFolders();
    await connector.disconnect();

    const latencyMs = Date.now() - start;

    // Update account status
    await db
      .update(sourceAccountsTable)
      .set({ status: "active", lastError: null, updatedAt: new Date() })
      .where(eq(sourceAccountsTable.id, id));

    res.json({ success: true, latencyMs, folderCount: folders.length });
  } catch (err) {
    const latencyMs = Date.now() - start;
    const category = classifyError(err);
    const errorMsg = err instanceof Error ? err.message : String(err);

    await db
      .update(sourceAccountsTable)
      .set({ status: "error", lastError: errorMsg, updatedAt: new Date() })
      .where(eq(sourceAccountsTable.id, id));

    logger.warn({ err, id, category }, "Connection test failed");
    res.json({ success: false, latencyMs, error: errorMsg });
  }
});

// ─── POST /source-accounts/:id/discover-folders ───────────────────────────────
router.post("/source-accounts/:id/discover-folders", async (req, res) => {
  const id = req.params["id"]!;
  const [account] = await db
    .select()
    .from(sourceAccountsTable)
    .where(eq(sourceAccountsTable.id, id));

  if (!account) {
    res.status(404).json({ code: "NOT_FOUND", message: "Source account not found" });
    return;
  }

  const password = decrypt(account.encryptedPassword, getSecret());
  const settings = getSettings();

  const connector = new ImapConnector({
    host: account.host,
    port: account.port,
    username: account.username,
    password,
    timeoutMs: settings.imapTimeoutMs,
  });

  try {
    await connector.connect();
    const folders = await connector.listFolders();
    await connector.disconnect();

    res.json({ folders });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ code: "IMAP_ERROR", message: errorMsg });
  }
});

export default router;
