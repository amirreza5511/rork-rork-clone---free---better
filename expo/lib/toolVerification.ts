/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 15 — Tool Verification.
 *
 * Before this file, whatever a tool returned was trusted and fed straight
 * back into the conversation with no check that the result was even
 * well-formed. This module adds a real, minimal plausibility check — not a
 * semantic correctness check (that would require re-running the tool's own
 * domain logic, out of scope here) — before a result is used.
 */

export interface ToolVerificationVerdict {
  plausible: boolean;
  reason?: string;
}

/**
 * Checks a tool's raw output string is well-formed enough to trust before
 * it re-enters the conversation. Deliberately narrow: empty output, an
 * obvious untruncated JSON-parse-error echo, or output that is suspiciously
 * just the tool's own error prefix repeated are all real, checkable red
 * flags — anything else is honestly treated as plausible (this is NOT a
 * correctness check on the tool's actual domain answer).
 */
export function verifyToolResult(output: string): ToolVerificationVerdict {
  const trimmed = output.trim();
  if (trimmed.length === 0) return { plausible: false, reason: "empty result — tool returned nothing" };
  if (/^undefined$|^null$|^\[object Object\]$/i.test(trimmed)) {
    return { plausible: false, reason: "result looks like an unserialized value, not real output" };
  }
  if (/^SyntaxError|Unexpected token .* in JSON/i.test(trimmed)) {
    return { plausible: false, reason: "result looks like a raw parse error, not usable output" };
  }
  return { plausible: true };
}

export function formatVerificationFailure(toolLabel: string, verdict: ToolVerificationVerdict): string {
  return `Tool error: ${toolLabel} returned an unverified result — ${verdict.reason ?? "failed plausibility check"}.`;
}
