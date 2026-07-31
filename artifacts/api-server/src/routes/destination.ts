import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { destinationAccountTable, type DestinationAccount } from "@workspace/db";
import { eq } from "drizzle-orm";
import { encrypt, decrypt } from "@workspace/crypto";
import { ImapConnector } from "../lib/imap-connector";
import { getSettings } from "../lib/settings";
import { logger } from "../lib/logger";

const router: IRouter = Router();

function getSecret(): string {
  const s = process.env["SESSION_SECRET"];
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

function toSafe(dest: DestinationAccount) {
  const { encryptedPassword: _ep, ...safe } = dest;
  return safe;
}

// ─── GET /destination ─────────────────────────────────────────────────────────
router.get("/destination", async (_req, res) => {
  const [dest] = await db.select().from(destinationAccountTable).limit(1);
  if (!dest) {
    res.status(404).json({ code: "NOT_FOUND", message: "No destination account configured" });
    return;
  }
  res.json(toSafe(dest));
});

// ─── PUT /destination ─────────────────────────────────────────────────────────
router.put("/destination", async (req, res) => {
  const { host, port, username, password } = req.body as {
    host: string;
    port?: number;
    username: string;
    password: string;
  };

  if (!host || !username || !password) {
    res.status(400).json({ code: "VALIDATION_ERROR", message: "host, username, and password are required" });
    return;
  }

  const encryptedPassword = encrypt(password, getSecret());

  const [existing] = await db.select({ id: destinationAccountTable.id }).from(destinationAccountTable).limit(1);

  let result: DestinationAccount;
  if (existing) {
    const [updated] = await db
      .update(destinationAccountTable)
      .set({
        host,
        port: port ?? 993,
        username,
        encryptedPassword,
        status: "untested",
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(destinationAccountTable.id, existing.id))
      .returning();
    result = updated!;
  } else {
    const [inserted] = await db
      .insert(destinationAccountTable)
      .values({
        host,
        port: port ?? 993,
        username,
        encryptedPassword,
        status: "untested",
      })
      .returning();
    result = inserted!;
  }

  res.json(toSafe(result));
});

// ─── DELETE /destination ──────────────────────────────────────────────────────
router.delete("/destination", async (_req, res) => {
  const [existing] = await db.select({ id: destinationAccountTable.id }).from(destinationAccountTable).limit(1);
  if (!existing) {
    res.status(404).json({ code: "NOT_FOUND", message: "No destination account configured" });
    return;
  }
  await db.delete(destinationAccountTable).where(eq(destinationAccountTable.id, existing.id));
  res.status(204).send();
});

// ─── POST /destination/test ────────────────────────────────────────────────────
router.post("/destination/test", async (_req, res) => {
  const [dest] = await db.select().from(destinationAccountTable).limit(1);
  if (!dest) {
    res.status(404).json({ code: "NOT_FOUND", message: "No destination account configured" });
    return;
  }

  const password = decrypt(dest.encryptedPassword, getSecret());
  const settings = getSettings();
  const start = Date.now();

  const connector = new ImapConnector({
    host: dest.host,
    port: dest.port,
    username: dest.username,
    password,
    timeoutMs: settings.imapTimeoutMs,
  });

  try {
    await connector.connect();
    const folders = await connector.listFolders();
    await connector.disconnect();

    const latencyMs = Date.now() - start;

    await db
      .update(destinationAccountTable)
      .set({
        status: "active",
        lastError: null,
        lastTestedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(destinationAccountTable.id, dest.id));

    res.json({ success: true, latencyMs, folderCount: folders.length });
  } catch (err) {
    const latencyMs = Date.now() - start;
    const errorMsg = err instanceof Error ? err.message : String(err);

    await db
      .update(destinationAccountTable)
      .set({
        status: "error",
        lastError: errorMsg,
        lastTestedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(destinationAccountTable.id, dest.id));

    logger.warn({ err }, "Destination connection test failed");
    res.json({ success: false, latencyMs, error: errorMsg });
  }
});

// ─── GET /destination/folders ──────────────────────────────────────────────────
router.get("/destination/folders", async (_req, res) => {
  const [dest] = await db.select().from(destinationAccountTable).limit(1);
  if (!dest) {
    res.status(404).json({ code: "NOT_FOUND", message: "No destination account configured" });
    return;
  }

  const password = decrypt(dest.encryptedPassword, getSecret());
  const settings = getSettings();

  const connector = new ImapConnector({
    host: dest.host,
    port: dest.port,
    username: dest.username,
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
