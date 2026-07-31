import type { Response } from "express";

export interface MigrationProgressSnapshot {
  runId: string;
  status: string;
  totalAccounts: number;
  completedAccounts: number;
  failedAccounts: number;
  totalMessages: number;
  copiedMessages: number;
  totalBytes: number;
  copiedBytes: number;
  errorCount: number;
  emailsPerSecond: number;
  bytesPerSecond: number;
  etaSeconds: number | null;
  accounts: AccountProgress[];
}

export interface AccountProgress {
  sourceAccountId: string;
  stage: string;
  status: string;
  currentFolder: string | null;
  totalFolders: number;
  completedFolders: number;
  totalMessages: number;
  copiedMessages: number;
  totalBytes: number;
  copiedBytes: number;
}

export interface SseEvent {
  type:
    | "migration_progress"
    | "account_progress"
    | "folder_progress"
    | "stage_change"
    | "error"
    | "completed"
    | "heartbeat";
  data: object;
}

/**
 * In-memory SSE broadcast manager.
 * Workers call emit() to push progress to all connected dashboard clients
 * for a given migration run.  The snapshot is cached so late-joining clients
 * receive the current state immediately.
 */
class SseManager {
  /** migrationRunId → Set of active SSE Response objects */
  private clients = new Map<string, Set<Response>>();
  /** migrationRunId → last known progress snapshot */
  private snapshots = new Map<string, MigrationProgressSnapshot>();

  addClient(migrationRunId: string, res: Response): void {
    if (!this.clients.has(migrationRunId)) {
      this.clients.set(migrationRunId, new Set());
    }
    this.clients.get(migrationRunId)!.add(res);

    // Send snapshot immediately so the client is not blank
    const snapshot = this.snapshots.get(migrationRunId);
    if (snapshot) {
      this.send(res, { type: "migration_progress", data: snapshot });
    }
  }

  removeClient(migrationRunId: string, res: Response): void {
    this.clients.get(migrationRunId)?.delete(res);
  }

  setSnapshot(migrationRunId: string, snapshot: MigrationProgressSnapshot): void {
    this.snapshots.set(migrationRunId, snapshot);
  }

  getSnapshot(migrationRunId: string): MigrationProgressSnapshot | undefined {
    return this.snapshots.get(migrationRunId);
  }

  emit(migrationRunId: string, event: SseEvent): void {
    const clients = this.clients.get(migrationRunId);
    if (!clients || clients.size === 0) return;

    for (const res of clients) {
      this.send(res, event);
    }
  }

  private send(res: Response, event: SseEvent): void {
    try {
      res.write(`event: ${event.type}\n`);
      res.write(`data: ${JSON.stringify(event.data)}\n\n`);
      if ("flush" in res && typeof (res as unknown as { flush(): void }).flush === "function") {
        (res as unknown as { flush(): void }).flush();
      }
    } catch {
      // Client disconnected; the close handler will remove it
    }
  }

  /** Send a no-op keepalive comment to all connected clients for a run. */
  heartbeat(migrationRunId: string): void {
    this.emit(migrationRunId, { type: "heartbeat", data: { ts: Date.now() } });
  }
}

export const sseManager = new SseManager();
