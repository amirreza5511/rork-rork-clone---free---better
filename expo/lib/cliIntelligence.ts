/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 30 — CLI Intelligence.
 *
 * Honest scope note: this app has no real CLI-execution capability on
 * either platform (no shell/process-spawn tool exists in either tool set,
 * confirmed via the Phase 3 first audit pass) — so there is nothing to
 * safely "use" yet, only something to safely REASON about if a command is
 * ever proposed (e.g. surfaced in a chat message, or a future tool). This
 * module closes the "understanding" half honestly: it classifies a
 * command-line string's real risk shape using well-known destructive/safe
 * command signatures, WITHOUT ever executing anything — it is read-only
 * classification, not an execution runtime.
 */

export type CliRisk = "safe" | "caution" | "destructive";

interface CliRule {
  pattern: RegExp;
  risk: CliRisk;
  reason: string;
}

const RULES: CliRule[] = [
  { pattern: /\brm\s+-rf\s+\/(?:\s|$)/i, risk: "destructive", reason: "recursively force-deletes the root filesystem" },
  { pattern: /\brm\s+-rf\b/i, risk: "destructive", reason: "recursively force-deletes files with no confirmation" },
  { pattern: /\bgit\s+push\s+--force\b/i, risk: "destructive", reason: "force-push can overwrite remote history" },
  { pattern: /\bgit\s+reset\s+--hard\b/i, risk: "destructive", reason: "discards uncommitted local changes irreversibly" },
  { pattern: /\bsudo\b/i, risk: "caution", reason: "runs with elevated privileges" },
  { pattern: /\b(npm|bun|yarn)\s+publish\b/i, risk: "caution", reason: "publishes a package publicly" },
  { pattern: /\bgit\s+(status|log|diff|branch|pull|fetch)\b/i, risk: "safe", reason: "read-only or non-destructive git operation" },
  { pattern: /\b(npm|bun|yarn)\s+(install|add|run|test)\b/i, risk: "safe", reason: "standard dependency/build command" },
];

/** Classifies a command-line string's risk shape via curated signatures — NEVER executes anything. */
export function classifyCliCommand(command: string): { risk: CliRisk; reason: string } {
  for (const rule of RULES) {
    if (rule.pattern.test(command)) return { risk: rule.risk, reason: rule.reason };
  }
  return { risk: "caution", reason: "unrecognized command — no execution capability exists to run it, and no known safety signature matched" };
}

export function formatCliClassification(command: string): string {
  const { risk, reason } = classifyCliCommand(command);
  return `CLI command "${command}" classified as ${risk}: ${reason}.`;
}
