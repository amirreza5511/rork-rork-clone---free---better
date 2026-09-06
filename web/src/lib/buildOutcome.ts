/**
 * Single source of truth for what a finished build attempt actually was.
 * The build pipeline (Workspace) and the regression tests share this logic so
 * the UI can never report a state the pipeline didn't reach:
 *
 * - "committed"             → complete file blocks were parsed AND physically saved
 * - "chat-reply"            → conversational mode, text reply expected, not a failure
 * - "fix-round-no-changes"  → an automatic fix/review round replied text-only; the
 *                             ORIGINAL build already succeeded, so this must never
 *                             be shown as "no files were generated" with recovery UI
 * - "text-only-failure"     → a real user build request came back without any
 *                             complete file block — honest failure + recovery options
 * - "empty-failure"         → every provider attempt returned an empty reply
 */
export type BuildOutcome =
  | "committed"
  | "chat-reply"
  | "fix-round-no-changes"
  | "text-only-failure"
  | "empty-failure";

/**
 * Routing auto-upgrade rule (single source of truth, regression-tested):
 * a chat-mode reply that contains one or more COMPLETE file blocks IS a build
 * result no matter how the message was classified — it must be applied
 * automatically (files written, validated, preview reloaded), with no
 * “apply that” step. AI_CHAT remains chat ONLY when there are zero file
 * blocks. DEBUG replies are explicitly instructed not to generate files, and
 * LOCAL_CHAT / FILE_QUERY never call a provider, so only AI_CHAT can carry
 * file blocks.
 */
export function shouldUpgradeChatToBuild(mode: string, completeFileBlocks: number): boolean {
  return mode === "AI_CHAT" && completeFileBlocks > 0;
}

export function classifyBuildOutcome(input: {
  /** True only when parseBuildOutput returned at least one COMPLETE file block. */
  hasFiles: boolean;
  /** The trimmed raw model output. */
  rawTrimmed: string;
  /** True when this run was routed as a conversational (chat) reply. */
  chatOnly: boolean;
  /** 0 = user-initiated build; >0 = automatic self-fix / reviewer round. */
  fixRound: number;
}): BuildOutcome {
  if (input.hasFiles) return "committed";
  if (input.chatOnly) return "chat-reply";
  if (input.fixRound > 0) return "fix-round-no-changes";
  return input.rawTrimmed.length > 0 ? "text-only-failure" : "empty-failure";
}

/**
 * Single funnel invariant shared by both classifiers so they can never
 * disagree: classifyVerification() (buildVerification.ts) is only ever
 * meaningful once classifyBuildOutcome() has returned "committed" — i.e.
 * files actually exist to verify. Every other outcome already carries its
 * own honest final verdict and must never be re-classified through the
 * verification pipeline. Call this with the SAME outcome value the pipeline
 * already computed, right before invoking classifyVerification, so any
 * future call site that tries to verify a build that never produced files
 * fails loudly instead of silently drifting.
 */
export function assertVerifiableOutcome(outcome: BuildOutcome): void {
  if (outcome !== "committed") {
    throw new Error(
      `classifyVerification() must only run for a "committed" build outcome, got "${outcome}" — these two classifiers must never disagree.`,
    );
  }
}
