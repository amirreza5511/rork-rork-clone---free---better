/**
 * Critical Reliability Sprint — Priority 8 (Self-Critique Before Completion).
 *
 * A real, checkable gate: before the assistant is allowed to claim
 * "Done"/"Fixed"/"Completed"/"Verified", this computes whether real evidence
 * actually supports that claim — reusing Phase 1's evidence-based
 * `classifyVerification` (build-level) and Priority 2's real
 * `functionalVerification`/`pageInspection` (interactive-element level) —
 * instead of trusting the model's own say-so. Honest boundary: no code can
 * intercept or block the model's own chat text after the fact (that would
 * require output-level enforcement outside this module's reach); what this
 * DOES do is compute a real pass/fail verdict and a mandatory instruction
 * string that is injected into the system prompt every turn, telling the
 * model exactly which completion words are earned and which are not, so the
 * model is never left to self-report without a concrete, evidence-derived
 * gate to check itself against.
 */
import type { VerificationVerdict } from "@/lib/buildVerification";
import type { FileFunctionalReport } from "@/lib/functionalVerification";

export interface CompletionEvidence {
  build: VerificationVerdict | null;
  functional: FileFunctionalReport[] | null;
  /**
   * Critical Reliability Sprint — Priority 3 (Real Build Completion
   * Verification): whether real files actually changed this turn. Only
   * pass `false` when you can PROVE nothing changed; omit when this turn
   * genuinely wasn't a build/edit turn (e.g. a pure question) so an
   * unrelated chat reply isn't wrongly gated.
   */
  filesChanged?: boolean;
  /**
   * Production regression fix -- False multi-page completion. When the user's
   * request was classified as needing multiple real pages, pass the ACTUAL
   * distinct route/page file count committed this turn. A claim can never pass
   * when only one page file was committed for a request that needed several.
   */
  multiPageClaim?: { requiredPages: number; actualPageFiles: number };
}

export interface CompletionGateVerdict {
  allowed: boolean;
  reasons: string[];
}

const COMPLETION_WORDS = ["done", "fixed", "completed", "verified"];

export function containsCompletionClaim(text: string): boolean {
  const lower = text.toLowerCase();
  return COMPLETION_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(lower));
}

/**
 * Evaluates whether the evidence gathered this turn actually supports a
 * completion claim. Deliberately conservative: missing evidence (nothing
 * was verified yet) is treated as NOT sufficient, never assumed sufficient.
 */
export function evaluateCompletionClaim(evidence: CompletionEvidence): CompletionGateVerdict {
  const reasons: string[] = [];

  // Priority 3: a completion claim resting only on "a patch was generated"
  // (no real file diff) must never pass — this is the 4th required condition
  // (files changed, build passed, preview rendered [folded into build.status
  // === "passed", which already requires windowElapsed+no-errors+no-white-
  // screen], verification evidence exists) that this gate enforces together.
  if (evidence.filesChanged === false) {
    reasons.push("no real files were changed this turn — a completion claim cannot rest on generated-but-uncommitted output");
  }

  if (!evidence.build) {
    reasons.push("no build verification evidence was gathered this turn");
  } else if (evidence.build.status !== "passed") {
    reasons.push(`build verification did not pass (status: ${evidence.build.status} — ${evidence.build.detail})`);
  }

  if (evidence.functional) {
    const errorFindings = evidence.functional.flatMap((r) => r.findings).filter((f) => f.severity === "error");
    if (errorFindings.length > 0) {
      reasons.push(`${errorFindings.length} functional wiring issue(s) found that make a control not actually work`);
    }
  }

  if (evidence.multiPageClaim && evidence.multiPageClaim.actualPageFiles < evidence.multiPageClaim.requiredPages) {
    reasons.push(
      `a multi-page site was requested (needs ~${evidence.multiPageClaim.requiredPages} real page(s)/route(s)) but only ${evidence.multiPageClaim.actualPageFiles} distinct page file(s) were actually committed -- a single index.html cannot be reported as a completed multi-page site`,
    );
  }

  return { allowed: reasons.length === 0, reasons };
}

/** Builds the mandatory system-prompt instruction enforcing this gate. */
export function buildCompletionGateInstruction(verdict: CompletionGateVerdict): string {
  if (verdict.allowed) {
    return "SELF-CRITIQUE GATE (Priority 8): real evidence gathered this turn supports a completion claim — you may say Done/Fixed/Completed/Verified if genuinely true, but still state exactly what evidence backs it.";
  }
  return `SELF-CRITIQUE GATE (Priority 8) — DO NOT say "Done"/"Fixed"/"Completed"/"Verified" this turn. Real evidence does not support it yet:\n${verdict.reasons.map((r) => `- ${r}`).join("\n")}\nInstead, describe what you actually did and what still needs to be confirmed.`;
}
