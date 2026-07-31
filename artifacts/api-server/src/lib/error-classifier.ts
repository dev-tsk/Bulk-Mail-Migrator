import type { ErrorCategory } from "@workspace/db";

/**
 * Maps raw IMAP / network errors to a typed ErrorCategory.
 * The classified category drives retry strategy and reporting.
 */
export function classifyError(err: unknown): ErrorCategory {
  if (!(err instanceof Error)) return "unknown";

  const msg = err.message.toLowerCase();
  const code = (err as NodeJS.ErrnoException).code ?? "";

  if (
    msg.includes("authentication failed") ||
    msg.includes("invalid credentials") ||
    msg.includes("[authenticationfailed]") ||
    msg.includes("username or password") ||
    msg.includes("login failed") ||
    code === "EAUTH"
  ) {
    return "authentication";
  }

  if (
    code === "ETIMEDOUT" ||
    code === "ESOCKETTIMEDOUT" ||
    msg.includes("timeout") ||
    msg.includes("timed out")
  ) {
    return "timeout";
  }

  if (
    code === "ECONNREFUSED" ||
    code === "ECONNRESET" ||
    code === "EHOSTUNREACH" ||
    code === "ENETUNREACH" ||
    code === "ENOTFOUND" ||
    msg.includes("network") ||
    msg.includes("connection refused") ||
    msg.includes("connection reset")
  ) {
    return "network";
  }

  if (msg.includes("no such mailbox") || msg.includes("folder") && msg.includes("not found")) {
    return "folder_missing";
  }

  if (msg.includes("append") || msg.includes("cannot append")) {
    return "append_failed";
  }

  if (msg.includes("quota") || msg.includes("over quota") || msg.includes("insufficient space")) {
    return "quota";
  }

  if (msg.includes("permission") || msg.includes("access denied") || msg.includes("acl")) {
    return "permission";
  }

  if (msg.includes("corrupt") || msg.includes("parse") || msg.includes("malformed")) {
    return "corrupt_email";
  }

  return "unknown";
}

/**
 * Returns true if the category warrants immediate retries (transient).
 * Authentication, permission, and quota errors are non-retryable.
 */
export function isRetryable(category: ErrorCategory): boolean {
  return category === "timeout" || category === "network" || category === "unknown";
}
