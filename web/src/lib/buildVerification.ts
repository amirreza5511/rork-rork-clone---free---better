/**
 * Phase 15 — verify a build/edit actually works before calling it "done",
 * instead of reporting success the moment code is generated.
 *
 * This is a pure classifier over evidence that's already being captured
 * elsewhere (preview runtime errors, console logs, white-screen detector,
 * whether any files were even produced) — no new AI call, no new capture
 * mechanism. It just gives that evidence an honest, explicit verdict.
 */

export type VerificationStatus = "passed" | "partial" | "blocked" | "failed" | "unverified";

export interface VerificationEvidence {
  hasFiles: boolean;
  /** Runtime errors captured from the live preview in the short window after reload. */
  errors: string[];
  whiteScreen: boolean;
  /** True once the short observation window has actually elapsed — before that, nothing can be claimed. */
  windowElapsed: boolean;
  /**
   * Self-test (hidden-iframe smoke test) verdict for THIS build:
   *   true  = self-test reported 0 failed checks
   *   false = self-test reported at least one failed check
   *   null  = self-test has not reported back yet (or never ran)
   * A "passed" verdict below is state-based, not word-based: it requires
   * every real signal (no errors, no white screen, self-test true) to line
   * up — never inferred from the model's own wording.
   */
  selfTestPassed: boolean | null;
}

export interface VerificationVerdict {
  status: VerificationStatus;
  label: string;
  detail: string;
}

const STATUS_LABEL: Record<VerificationStatus, string> = {
  passed: "✅ Verified",
  partial: "🟡 Partially verified",
  blocked: "⛔ Verification blocked",
  failed: "❌ Verification failed",
  unverified: "❔ Unverified",
};

/**
 * Honest verdict from real captured evidence only:
 *  - failed: no files were produced at all, nothing to verify
 *  - blocked: the preview is a white screen with no error evidence to act on
 *  - failed: real runtime errors were captured after the reload
 *  - unverified: the observation window hasn't elapsed yet — never claim success early
 *  - passed: files were produced, the window elapsed, and no errors/white-screen showed up
 */
export function classifyVerification(ev: VerificationEvidence): VerificationVerdict {
  if (!ev.hasFiles) {
    return { status: "failed", label: STATUS_LABEL.failed, detail: "no files were generated — there is nothing to verify" };
  }
  if (!ev.windowElapsed) {
    return { status: "unverified", label: STATUS_LABEL.unverified, detail: "the preview hasn't finished its post-build check yet" };
  }
  if (ev.errors.length > 0) {
    return {
      status: "failed",
      label: STATUS_LABEL.failed,
      detail: `${ev.errors.length} real runtime error(s) reported by the live preview: ${ev.errors.slice(0, 2).join(" | ")}`,
    };
  }
  if (ev.whiteScreen) {
    return { status: "blocked", label: STATUS_LABEL.blocked, detail: "the preview rendered nothing — cannot confirm the change works" };
  }
  // STATE-BASED GATE (not word-based): even with zero captured errors and
  // visible content, a "Succeeded" verdict requires the self-test to have
  // actually run AND passed. Missing/pending self-test data is NOT success —
  // it is Partial, because one required signal is still unconfirmed.
  if (ev.selfTestPassed === null) {
    return {
      status: "partial",
      label: STATUS_LABEL.partial,
      detail: "no runtime errors and content rendered, but the self-test has not reported a result yet — cannot confirm Succeeded without it",
    };
  }
  if (ev.selfTestPassed === false) {
    return {
      status: "failed",
      label: STATUS_LABEL.failed,
      detail: "the self-test ran and reported at least one failed check — cannot be marked Succeeded",
    };
  }
  return { status: "passed", label: STATUS_LABEL.passed, detail: "preview reloaded cleanly, self-test passed all checks, no runtime errors or white screen detected — every required signal confirmed" };
}

/** One-line report appended to the build message — always honest, never assumed. */
export function formatVerification(v: VerificationVerdict): string {
  return `${v.label} — ${v.detail}`;
}
