import { ImapFlow } from "imapflow";
import { createHash } from "node:crypto";

export interface ImapConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  /** Default true (port 993) — set false for STARTTLS on port 143 */
  secure?: boolean;
  /** Connection timeout in milliseconds (default 30000) */
  timeoutMs?: number;
}

export interface ImapFolder {
  path: string;
  name: string;
  delimiter: string | null;
  flags: string[];
  subscribed: boolean;
}

export interface ImapMailboxStatus {
  messages: number;
  uidValidity: number;
  uidNext: number;
}

export interface ImapMessage {
  uid: number;
  raw: Buffer;
  messageId: string | null;
  internalDate: Date;
  sizeBytes: number;
  sha256Hash: string;
  flags: string[];
}

/**
 * Typed wrapper around imapflow.
 *
 * Usage:
 *   const conn = new ImapConnector(config);
 *   await conn.connect();
 *   try { ... } finally { await conn.disconnect(); }
 *
 * One ImapConnector = one IMAP connection.  For concurrent folder workers,
 * create separate connector instances.
 */
export class ImapConnector {
  private client: ImapFlow;
  private _connected = false;

  constructor(private readonly config: ImapConfig) {
    this.client = new ImapFlow({
      host: config.host,
      port: config.port,
      secure: config.secure ?? config.port !== 143,
      auth: {
        user: config.username,
        pass: config.password,
      },
      logger: false,
      connectionTimeout: config.timeoutMs ?? 30_000,
    });
  }

  get connected(): boolean {
    return this._connected;
  }

  async connect(): Promise<void> {
    await this.client.connect();
    this._connected = true;
  }

  async disconnect(): Promise<void> {
    if (!this._connected) return;
    try {
      await this.client.logout();
    } finally {
      this._connected = false;
    }
  }

  /** List all folders on the server (both listed and subscribed). */
  async listFolders(): Promise<ImapFolder[]> {
    const items = await this.client.list();
    return items.map((item) => ({
      path: item.path,
      name: item.name,
      delimiter: item.delimiter ?? null,
      flags: [...(item.flags ?? [])],
      subscribed: item.subscribed ?? false,
    }));
  }

  /** Get message count and UIDVALIDITY for a mailbox (without selecting it). */
  async getMailboxStatus(folderPath: string): Promise<ImapMailboxStatus> {
    const status = await this.client.status(folderPath, {
      messages: true,
      uidValidity: true,
      uidNext: true,
    });
    return {
      messages: status.messages ?? 0,
      uidValidity: Number(status.uidValidity ?? 0),
      uidNext: Number(status.uidNext ?? 0),
    };
  }

  /**
   * Select a mailbox and return its metadata.
   * Must be called before fetch operations.
   */
  async openMailbox(folderPath: string): Promise<{ exists: number; uidValidity: number; uidNext: number }> {
    const mailbox = await this.client.mailboxOpen(folderPath, { readOnly: false });
    return {
      exists: mailbox.exists,
      uidValidity: Number(mailbox.uidValidity),
      uidNext: Number(mailbox.uidNext),
    };
  }

  /**
   * Fetch messages from the currently-open mailbox with UIDs ≥ minUid.
   * Yields ImapMessage objects one at a time; does NOT buffer all into memory.
   */
  async *fetchMessages(minUid: number): AsyncGenerator<ImapMessage> {
    const range = `${minUid}:*`;
    for await (const msg of this.client.fetch(
      range,
      { uid: true, source: true, internalDate: true, size: true, envelope: true, flags: true },
      { uid: true },
    )) {
      if (!msg.uid || !msg.source) continue;
      if (msg.uid < minUid) continue; // IMAP may return lower UIDs

      const raw = msg.source;
      const sha256Hash = createHash("sha256").update(raw).digest("hex");
      const messageId = msg.envelope?.messageId ?? null;

      const rawDate = msg.internalDate;
      const internalDate = rawDate instanceof Date ? rawDate : rawDate ? new Date(rawDate) : new Date();

      yield {
        uid: msg.uid,
        raw,
        messageId,
        internalDate,
        sizeBytes: msg.size ?? raw.length,
        sha256Hash,
        flags: [...(msg.flags ?? [])].map(String),
      };
    }
  }

  /**
   * Fetch a single message by UID for verification (hash check).
   * Requires the mailbox to be already open (via openMailbox).
   * Returns null if the message is not found.
   */
  async fetchOne(uid: number): Promise<{ sha256Hash: string } | null> {
    const msg = await this.client.fetchOne(String(uid), { source: true }, { uid: true });
    if (msg === false || !msg.source) return null;
    const sha256Hash = createHash("sha256").update(msg.source).digest("hex");
    return { sha256Hash };
  }

  /**
   * Search the currently-open mailbox for messages with a specific Message-ID header.
   * Returns an array of UIDs (usually 0 or 1 element).
   */
  async searchByMessageId(messageId: string): Promise<number[]> {
    const result = await this.client.search(
      { header: { "message-id": messageId } },
      { uid: true },
    );
    if (result === false) return [];
    return result;
  }

  /**
   * Append a raw RFC822 message to a destination folder.
   * Returns the UID assigned by the server (or null if the server does not report it).
   */
  async appendMessage(
    folderPath: string,
    raw: Buffer,
    flags: string[],
    date: Date,
  ): Promise<number | null> {
    const result = await this.client.append(folderPath, raw, flags, date);
    if (result === false) return null;
    return result.uid ?? null;
  }

  /**
   * Create a folder on the server (no-op if it already exists).
   */
  async createFolder(folderPath: string): Promise<void> {
    try {
      await this.client.mailboxCreate(folderPath);
    } catch (err) {
      // Ignore "already exists" errors
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      if (!msg.includes("already exists") && !msg.includes("mailbox exists")) {
        throw err;
      }
    }
  }
}
