/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 17 — Tool Recovery
 * Engine. Before this file, the only real recovery mechanism was `mcp.ts`'s
 * companion-server relay fallback — one specific failure mode
 * (browser/CORS-shaped fetch failure) with one specific fix. This module
 * adds the broader, genuinely missing piece: what happens when a tool call
 * just fails (network blip, transient server error), without the whole
 * request dying on the first error. Deliberately small and honest — this
 * is a single bounded retry with backoff, not a claim of "fixes anything".
 * Identical shape/logic to mobile's toolRecovery.ts.
 */

export interface RecoveryOutcome<T> {
  ok: boolean;
  value?: T;
  /** How many attempts were made before giving up or succeeding, including the first. */
  attempts: number;
  /** Present only when every attempt failed. */
  lastError?: string;
}

/**
 * Retries a failing async tool call up to `maxAttempts` times with a short
 * real backoff between attempts (not a busy loop). Only retries — never
 * silently swallows a permanent failure: after the last attempt, the real
 * error is surfaced via `lastError`, not hidden.
 */
export async function attemptToolRecovery<T>(
  run: () => Promise<T>,
  options?: { maxAttempts?: number; backoffMs?: number },
): Promise<RecoveryOutcome<T>> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 2);
  const backoffMs = options?.backoffMs ?? 400;
  let lastError: string | undefined;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const value = await run();
      return { ok: true, value, attempts: attempt };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt < maxAttempts) await new Promise((resolve) => setTimeout(resolve, backoffMs * attempt));
    }
  }
  return { ok: false, attempts: maxAttempts, lastError };
}

/** Honest, user-facing message for a tool that failed even after recovery attempts — never claims success. */
export function formatRecoveryFailure(toolLabel: string, outcome: RecoveryOutcome<unknown>): string {
  return `${toolLabel} failed after ${outcome.attempts} attempt(s): ${outcome.lastError ?? "unknown error"}. Continuing without this tool's result.`;
}
