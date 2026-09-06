/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 35 — Tool Security.
 * Mirror of expo/lib/toolSecurity.ts — identical destructive-pattern scan.
 */

const DESTRUCTIVE_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\bDROP\s+(TABLE|DATABASE|SCHEMA)\b/i, label: "DROP TABLE/DATABASE/SCHEMA" },
  { pattern: /\bTRUNCATE\s+TABLE\b/i, label: "TRUNCATE TABLE" },
  { pattern: /\bDELETE\s+FROM\s+\w+\s*(;|$)/i, label: "unbounded DELETE FROM (no WHERE clause)" },
  { pattern: /\brm\s+-rf\s+\//, label: "rm -rf /" },
  { pattern: /\bformat\s+[a-z]:/i, label: "disk format command" },
  { pattern: /:\(\)\s*\{\s*:\|\:&\s*\};:/, label: "fork bomb" },
];

export interface SecurityCheckResult {
  safe: boolean;
  reason?: string;
}

/** Scans a tool call's args for an obviously destructive operation signature. Never blocks on a guess — only unambiguous patterns. */
export function checkToolSecurity(args: Record<string, unknown>): SecurityCheckResult {
  const haystack = JSON.stringify(args ?? {});
  for (const { pattern, label } of DESTRUCTIVE_PATTERNS) {
    if (pattern.test(haystack)) {
      return { safe: false, reason: `blocked: arguments match a known destructive operation (${label})` };
    }
  }
  return { safe: true };
}

/** Formats a blocked security check as a tool-facing error message. */
export function formatSecurityBlock(toolLabel: string, result: SecurityCheckResult): string {
  return `Tool error: ${toolLabel} was not called — ${result.reason ?? "failed a security check"}.`;
}
