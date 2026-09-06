/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 30 — CLI Intelligence.
 * Web mirror of expo/lib/cliIntelligence.ts — identical logic. See that
 * file's header for the full honest scope note (no execution capability
 * exists on either platform; this is read-only risk classification only).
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
