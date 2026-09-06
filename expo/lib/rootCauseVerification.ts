/**
 * Phase 7 (Verification & Self-Healing Platform), Section 14 — Root Cause
 * Verification: confirming a repair addressed the REAL underlying cause,
 * not just made the symptom disappear this one round. Reuses the existing
 * failure-signature mechanism (`executionBudget.ts`'s `failureSignature`)
 * rather than inventing a second one — the same normalized text is used to
 * compare "the errors before this round" against "the errors after it".
 */
import { failureSignature } from "@/lib/executionBudget";
import { classifyBuildError } from "@/lib/buildToolIntelligence";

export interface RootCauseVerdict {
  /** True only when the errors actually changed shape, not just count. */
  addressedRootCause: boolean;
  detail: string;
}

/**
 * Compares the error set BEFORE a repair round to the error set AFTER it.
 * Honest distinction: if the errors are gone, the round addressed the real
 * cause (or there was nothing left to address). If errors remain but with a
 * DIFFERENT signature/category than before, the repair changed something
 * real (even if not yet complete) — not a no-op. If the SAME signature
 * persists, the repair only touched the symptom, not the root cause.
 */
export function verifyRootCauseAddressed(errorsBefore: string[], errorsAfter: string[]): RootCauseVerdict {
  if (errorsBefore.length === 0) {
    return { addressedRootCause: true, detail: "no prior errors to compare against — nothing to verify" };
  }
  if (errorsAfter.length === 0) {
    return { addressedRootCause: true, detail: "all prior errors are gone — the repair resolved the real cause" };
  }
  const beforeSigs = new Set(errorsBefore.map(failureSignature));
  const afterSigs = new Set(errorsAfter.map(failureSignature));
  const stillPresent = [...afterSigs].filter((s) => beforeSigs.has(s));
  if (stillPresent.length > 0) {
    const category = classifyBuildError(errorsAfter[0]).category;
    return {
      addressedRootCause: false,
      detail: `the same failure signature (category: ${category}) persists after this repair round — the symptom may have shifted but the real cause was not addressed`,
    };
  }
  return { addressedRootCause: true, detail: "the error signature genuinely changed after this repair — a real underlying issue was addressed, even if new errors remain" };
}

export function formatRootCauseVerdict(v: RootCauseVerdict): string {
  return v.addressedRootCause ? `✅ Root cause check: ${v.detail}` : `⚠️ Root cause check: ${v.detail}`;
}
