/**
 * Phase 7 (Verification & Self-Healing Platform), Section 14 — Root Cause
 * Verification: confirming a repair addressed the REAL underlying cause,
 * not just made the symptom disappear this one round. Reuses the existing
 * failure-signature mechanism (`executionBudget.ts`'s `failureSignature`)
 * rather than inventing a second one — identical logic to expo's mirror.
 */
import { failureSignature } from "@/lib/executionBudget";
import { classifyBuildError } from "@/lib/buildToolIntelligence";

export interface RootCauseVerdict {
  addressedRootCause: boolean;
  detail: string;
}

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
