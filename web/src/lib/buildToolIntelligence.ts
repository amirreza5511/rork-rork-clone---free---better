/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 31 — Build Tool
 * Intelligence.
 *
 * Before this file, understanding of this project's own build/check tooling
 * (runChecks-style TypeScript/lint/bundler error shapes) was tacit agent
 * behavior only — real knowledge, but not exposed to the app's own
 * runtime/tool layer as a queryable capability. This module makes that
 * knowledge a real, callable function: it classifies a raw build/check
 * error message into a known category with a genuine, actionable hint,
 * wired into the app's own real verification flow (`buildVerification.ts`)
 * so a classified build error carries a concrete next-step hint instead of
 * just the raw message.
 *
 * Honest scope note: this recognizes a fixed, curated set of common
 * TypeScript/bundler/lint error SHAPES (not a full compiler) — unrecognized
 * errors are honestly labeled "unclassified" rather than guessed at.
 */

export type BuildErrorCategory =
  | "type-error"
  | "missing-import"
  | "unused-variable"
  | "syntax-error"
  | "module-not-found"
  | "unclassified";

export interface BuildErrorClassification {
  category: BuildErrorCategory;
  hint: string;
}

const RULES: { pattern: RegExp; category: BuildErrorCategory; hint: string }[] = [
  { pattern: /is not assignable to type/i, category: "type-error", hint: "a value's type doesn't match what's expected — check the declared type or the value being passed" },
  { pattern: /cannot find name '([^']+)'/i, category: "missing-import", hint: "an identifier is used but never imported/declared — add the missing import" },
  { pattern: /is declared but its value is never read/i, category: "unused-variable", hint: "a declared variable/import is never used — remove it or use it" },
  { pattern: /unexpected token|expected '?[;)}\]]'?/i, category: "syntax-error", hint: "a syntax mistake (missing bracket/semicolon/paren) — check the exact line reported" },
  { pattern: /cannot find module '([^']+)'|module not found/i, category: "module-not-found", hint: "an imported module/file doesn't exist at that path — check the path or install the package" },
];

/** Classifies a raw build/check error message into a known category with an actionable hint. */
export function classifyBuildError(message: string): BuildErrorClassification {
  for (const rule of RULES) {
    if (rule.pattern.test(message)) return { category: rule.category, hint: rule.hint };
  }
  return { category: "unclassified", hint: "no known pattern matched — read the raw message for the actual cause" };
}

/** Formats a build error classification for inclusion in verification/debug output. */
export function formatBuildErrorClassification(message: string): string {
  const { category, hint } = classifyBuildError(message);
  return `[${category}] ${message} — ${hint}`;
}
