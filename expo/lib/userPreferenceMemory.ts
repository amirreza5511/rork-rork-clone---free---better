/**
 * Phase 6 Sections 5-21 migration — User Preference Memory (Section 5).
 * This category previously had NO dedicated store or detector on either
 * platform (stated OPEN in every prior audit pass) — this module is the
 * first real home for it, reusing the unified memory layer rather than
 * inventing a second store.
 *
 * A conservative, zero-AI-call regex detector over the user's raw text,
 * following the exact same pattern as feedbackSignals.ts: false negatives
 * are safe (we simply don't record a preference), false positives are the
 * real risk, so only explicit, unambiguous stated-preference phrasing is
 * recognized ("I prefer", "always use", "never use", "I like it when",
 * "please always", "from now on").
 */
const PREFERENCE_RE = new RegExp(
  [
    "\\bi prefer\\b",
    "\\bi (always|usually) like\\b",
    "\\bi like it when\\b",
    "\\b(always|please always) use\\b",
    "\\b(never|please never) use\\b",
    "\\bfrom now on,?\\b",
    "\\bgoing forward,?\\b",
    "\\bi (don'?t|do not) like\\b",
    "\\bcan you always\\b",
  ].join("|"),
  "i",
);

/** True when the user is stating a durable, general preference — not a one-off request. */
export function detectUserPreference(userText: string): boolean {
  return PREFERENCE_RE.test(userText.trim());
}

/** Builds the honest preference note to record in unified memory. */
export function buildPreferenceNote(userText: string): string {
  const clipped = userText.trim().slice(0, 200);
  return `User stated a durable preference: "${clipped}" — apply this consistently in future work on this project, not just this turn.`;
}
