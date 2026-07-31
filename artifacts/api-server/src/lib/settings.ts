/**
 * Application-wide migration settings.
 * Stored in-memory for Phase 2 (no settings table in the DB schema).
 * Survives for the lifetime of the server process.
 *
 * Field names match the OpenAPI AppSettings schema exactly:
 *   concurrencyLimit, batchSize, retryLimit, retryDelayMs
 */
export interface AppSettings {
  /** Messages fetched from IMAP per batch (default 50) */
  batchSize: number;
  /** Maximum accounts migrated simultaneously (default 5) */
  concurrencyLimit: number;
  /** pg-boss job retry limit per stage (default 5) */
  retryLimit: number;
  /** Base retry delay in milliseconds for exponential backoff (default 30000) */
  retryDelayMs: number;
  /** Fraction of copied messages sampled for hash verification (default 0.05 = 5%) */
  verificationSampleRate: number;
  /** IMAP connection timeout in milliseconds (default 30000) */
  imapTimeoutMs: number;
}

const defaults: AppSettings = {
  batchSize: 50,
  concurrencyLimit: 5,
  retryLimit: 5,
  retryDelayMs: 30_000,
  verificationSampleRate: 0.05,
  imapTimeoutMs: 30_000,
};

let current: AppSettings = { ...defaults };

export function getSettings(): AppSettings {
  return { ...current };
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  current = { ...current, ...partial };
  return { ...current };
}

export function resetSettings(): AppSettings {
  current = { ...defaults };
  return { ...current };
}
