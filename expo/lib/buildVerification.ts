/**
 * Phase 15/18 (mobile) — verify a build/edit actually works before calling it
 * "done". Originally (Phase 15) the phone WebView had no error/console bridge,
 * so only "failed"/"unverified" were honest. Phase 18 adds a real evidence
 * bridge (see the WebView injectedJavaScript in app/build/[id].tsx), so the
 * phone can now reach the same verdicts as web when evidence was actually
 * captured — and falls back to the old honest "unverified" only when the
 * observation window hasn't run yet.
 *
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 31 — Build Tool
 * Intelligence is wired in here: each real runtime error is now classified
 * via `buildToolIntelligence.ts` before being surfaced, so a failure carries
 * a concrete category+hint instead of only the raw message.
 */
import { formatBuildErrorClassification } from "./buildToolIntelligence";

export type VerificationStatus = "passed" | "blocked" | "failed" | "unverified";

export interface VerificationEvidence {
  hasFiles: boolean;
  errors: string[];
  whiteScreen: boolean;
  /** True once the short post-preview-load observation window has actually elapsed. */
  windowElapsed: boolean;
}

export interface VerificationVerdict {
  status: VerificationStatus;
  label: string;
  detail: string;
}

const STATUS_LABEL: Record<VerificationStatus, string> = {
  passed: "✅ Verified",
  blocked: "⛔ Verification blocked",
  failed: "❌ Verification failed",
  unverified: "❔ Unverified",
};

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
      detail: `${ev.errors.length} real runtime error(s) reported by the phone preview: ${ev.errors.slice(0, 2).map(formatBuildErrorClassification).join(" | ")}`,
    };
  }
  if (ev.whiteScreen) {
    return { status: "blocked", label: STATUS_LABEL.blocked, detail: "the preview rendered nothing — cannot confirm the change works" };
  }
  return { status: "passed", label: STATUS_LABEL.passed, detail: "preview loaded, no runtime errors or white screen detected" };
}

export function formatVerification(v: VerificationVerdict): string {
  return `${v.label} — ${v.detail}`;
}
