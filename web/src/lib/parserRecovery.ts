/**
 * CANONICAL AUTOMATIC PARSER RECOVERY COORDINATOR (web).
 *
 * The real production defect this closes: a provider response that is truncated
 * mid-``` file:/``` patch: block has a real, visible opening fence but no closing
 * one, so the canonical parser (`parseBuildOutput` + `parseSurgicalPatches`)
 * finds ZERO matches and every caller collapsed that into the same false
 * "nothing was written" message as a genuinely empty reply — then pushed manual
 * Retry / Force provider / Simplify prompt recovery onto the user.
 *
 * AUN owns recovery. This coordinator is the ONE chokepoint that:
 *  1. preserves the full raw provider output, the already-complete blocks, and
 *     the incomplete block's metadata (kind + path + partial tail),
 *  2. asks the SAME provider for ONLY the missing continuation (never a full
 *     regeneration, never the already-completed files),
 *  3. reconstructs the original response deterministically and re-runs the
 *     canonical parser,
 *  4. automatically fails over to the next provider, carrying the SAME preserved
 *     partial state and the SAME missing-continuation request,
 *  5. reports a real terminal failure ONLY after bounded same-provider recovery
 *     AND bounded provider fallback are both exhausted — and never recommends
 *     simplifying the user's request.
 *
 * Byte-identical logic lives in expo/lib/parserRecovery.ts (platform parity).
 */

import { detectIncompleteBlock } from "@/lib/surgicalEdits";
import type { ProjectFile } from "@/lib/types";

/** Everything preserved about a truncated provider response. Never discarded. */
export interface PreservedTruncation {
  /** The FULL raw provider output, byte-for-byte, including the partial block. */
  raw: string;
  kind: "file" | "patch";
  path: string;
  /** Count of blocks that DID close correctly and are already parseable. */
  completeBlockCount: number;
  /** Tail of the partial block's body — the exact point the provider stopped. */
  partialTail: string;
}

export interface RecoveryAttemptRecord {
  provider: string;
  /** True when this attempt produced a reconstructed output the parser accepted. */
  ok: boolean;
  error: string | null;
}

export type RecoveryStatus = "not_truncated" | "recovered" | "exhausted";

export interface RecoveryOutcome {
  status: RecoveryStatus;
  /** Parsed, validated files ready for a single atomic commit. Null when unrecovered. */
  files: ProjectFile[] | null;
  /** The reconstructed raw output when recovered; the preserved original otherwise. */
  raw: string;
  attempts: RecoveryAttemptRecord[];
  truncation: PreservedTruncation | null;
  /** Honest, specific parser/recovery failure explanation. Never "simplify your request". */
  reason: string | null;
}

const TAIL_CHARS = 1200;

/** Counts blocks whose fence genuinely closed — these are never re-requested. */
export function countCompleteBlocks(raw: string): number {
  return [...raw.matchAll(/```(?:file|patch):[^\n`]+\n[\s\S]*?```/g)].length;
}

/**
 * Preserves every recoverable signal from a truncated response.
 * Returns null when the output is NOT truncated (a genuinely empty or complete
 * reply must never be treated as a recovery case).
 */
export function preserveTruncatedOutput(raw: string): PreservedTruncation | null {
  const detected = detectIncompleteBlock(raw);
  if (!detected.incomplete || !detected.kind || !detected.path) return null;
  const openerRe = /```(file|patch):([^\n`]+)\n/g;
  const openers = [...raw.matchAll(openerRe)];
  const last = openers[openers.length - 1];
  const bodyStart = (last.index ?? 0) + last[0].length;
  const body = raw.slice(bodyStart);
  return {
    raw,
    kind: detected.kind,
    path: detected.path,
    completeBlockCount: countCompleteBlocks(raw),
    partialTail: body.slice(-TAIL_CHARS),
  };
}

/**
 * Builds the continuation request: ONLY the missing remainder of the one
 * unterminated block. Explicitly forbids repeating completed files.
 */
export function buildContinuationRequest(state: PreservedTruncation): string {
  return [
    `Your previous response was cut off mid-way through a \`\`\`${state.kind}:${state.path}\`\`\` block.`,
    ``,
    `Here are the LAST characters you actually produced for that block:`,
    `---`,
    state.partialTail,
    `---`,
    ``,
    `Continue from EXACTLY that point and output ONLY the remaining part of that one block, then its closing \`\`\` fence.`,
    `Rules:`,
    `- Do NOT restart the block from the beginning.`,
    `- Do NOT repeat the ${state.completeBlockCount} block(s) you already completed.`,
    `- Do NOT re-output any other file.`,
    `- Do NOT add explanation, commentary, or a new opening fence.`,
    `- Output raw continuation text only, ending with the closing \`\`\` fence.`,
  ].join("\n");
}

/**
 * Deterministic reconstruction: preserved partial output + provider continuation.
 * Strips a duplicated opening fence if the provider re-declared the same block,
 * and guarantees the reconstructed block is terminated.
 */
export function reconstructOutput(state: PreservedTruncation, continuation: string): string {
  let tail = continuation;
  const dupOpener = new RegExp("^\\s*```" + state.kind + ":\\s*" + escapeRe(state.path) + "\\s*\\n");
  tail = tail.replace(dupOpener, "");
  tail = tail.replace(/^\s*```\s*\n/, "");
  let combined = state.raw + tail;
  if (!detectIncompleteBlock(combined).incomplete) return combined;
  combined = combined.replace(/\s*$/, "") + "\n```\n";
  return combined;
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface RecoveryCoordinatorInput {
  raw: string;
  existingFiles: ProjectFile[];
  /** The provider that produced the truncated output — retried FIRST. */
  primaryProvider: string;
  /** Ordered fallback providers, tried only after same-provider recovery fails. */
  fallbackProviders?: string[];
  /** Asks a specific provider for ONLY the missing continuation. */
  requestContinuation: (req: { provider: string; prompt: string; state: PreservedTruncation }) => Promise<string>;
  /** The canonical parser (`resolveBuildFiles`) — never a second parser. */
  resolve: (raw: string, existing: ProjectFile[]) => { files: ProjectFile[] | null };
  /** Bounded same-provider attempts before failing over. */
  maxSameProviderAttempts?: number;
  /** Bounded fallback providers actually tried. */
  maxFallbackProviders?: number;
  /** Called before each attempt so callers can persist recovery state durably. */
  onAttempt?: (info: { attempt: number; provider: string; state: PreservedTruncation }) => void;
}

/**
 * The one canonical recovery chokepoint. Never commits — it returns a validated
 * file set the caller commits exactly once, so recovery can never double-write.
 */
export async function recoverTruncatedOutput(input: RecoveryCoordinatorInput): Promise<RecoveryOutcome> {
  const state = preserveTruncatedOutput(input.raw);
  if (!state) {
    return { status: "not_truncated", files: null, raw: input.raw, attempts: [], truncation: null, reason: null };
  }
  const sameProviderAttempts = Math.max(1, input.maxSameProviderAttempts ?? 2);
  const fallbacks = (input.fallbackProviders ?? [])
    .filter((p) => p !== input.primaryProvider)
    .slice(0, Math.max(0, input.maxFallbackProviders ?? 2));
  const providerPlan: string[] = [
    ...Array.from({ length: sameProviderAttempts }, () => input.primaryProvider),
    ...fallbacks,
  ];
  const prompt = buildContinuationRequest(state);
  const attempts: RecoveryAttemptRecord[] = [];

  for (let i = 0; i < providerPlan.length; i += 1) {
    const provider = providerPlan[i];
    input.onAttempt?.({ attempt: i + 1, provider, state });
    try {
      const continuation = await input.requestContinuation({ provider, prompt, state });
      if (!continuation.trim()) {
        attempts.push({ provider, ok: false, error: "provider returned an empty continuation" });
        continue;
      }
      const reconstructed = reconstructOutput(state, continuation);
      const parsed = input.resolve(reconstructed, input.existingFiles);
      if (parsed.files && parsed.files.length > 0) {
        attempts.push({ provider, ok: true, error: null });
        return {
          status: "recovered",
          files: parsed.files,
          raw: reconstructed,
          attempts,
          truncation: state,
          reason: null,
        };
      }
      attempts.push({
        provider,
        ok: false,
        error: "reconstructed output still produced no parseable blocks",
      });
    } catch (err) {
      attempts.push({ provider, ok: false, error: ((err as Error).message || "continuation request failed").slice(0, 200) });
    }
  }

  return {
    status: "exhausted",
    files: null,
    raw: state.raw,
    attempts,
    truncation: state,
    reason: formatTerminalReason(state, attempts),
  };
}

/**
 * Honest terminal explanation naming the exact parser/recovery failure.
 * Deliberately never suggests simplifying or rewording the request — the
 * failure is a truncated provider stream, not the user's prompt.
 */
export function formatTerminalReason(state: PreservedTruncation, attempts: RecoveryAttemptRecord[]): string {
  const tried = attempts.map((a) => `${a.provider}: ${a.error ?? "failed"}`).join("; ");
  return [
    `Automatic recovery could not complete the truncated \`${state.kind}\` block for \`${state.path}\`.`,
    `${state.completeBlockCount} block(s) had closed correctly; the last one was cut off mid-stream.`,
    `Nothing was committed — a partial or malformed block is never written.`,
    `Recovery attempts (${attempts.length}): ${tried || "none"}.`,
  ].join(" ");
}
