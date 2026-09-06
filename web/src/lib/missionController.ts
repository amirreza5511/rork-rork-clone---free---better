/**
 * Mission Controller (blueprint layer 20, Phase 1 of the 5-piece plan) — a
 * fast, zero-AI-call gate that runs BEFORE a request commits real effort
 * (planning, specialist agents, code generation). It reuses signals AUN
 * already computes — effort classification (effortBudget.ts) and project
 * memory (projectMemory.ts) — it does not duplicate or replace either.
 *
 * It answers, programmatically, whether this request should:
 *   - proceed            normal execution, nothing to gate
 *   - reuse              an existing memory/checkpoint fact already answers this
 *   - cheaper_path        a smaller/cheaper execution path satisfies the same ask
 *   - reduce_scope        a minimal patch is enough instead of a full rebuild
 *   - reject_low_value    demonstrably unrelated to the project's stated goal
 *                         (never a bare keyword match — see below)
 *   - blocked             directly re-litigates something explicitly rejected
 *                         before (never silent — always says why)
 *
 * Every non-"proceed" outcome carries a one-sentence userMessage that MUST be
 * shown. blocked/reject_low_value never execute inline — the caller stores a
 * PendingMission (see storePendingMission below) and only resumes the
 * ORIGINAL request when the user later explicitly confirms; reduce_scope/
 * cheaper_path are not stoppages — they proceed immediately through a
 * smaller/cheaper execution path.
 *
 * IMPORTANT (patched): reject_low_value is intentionally hard to trigger.
 * Words like "audit", "investigate", "review", "architecture", or "refactor"
 * on their own NEVER cause a rejection — those are legitimate engineering
 * requests. reject_low_value only fires when the request can be shown to be
 * unrelated to the project's own recorded purpose (both a drift phrase AND a
 * near-zero overlap with the recorded purpose). Whenever the controller is
 * uncertain (e.g. no purpose has been recorded yet), it returns "proceed".
 */

import { classifyEffort, type EffortLevel } from "@/lib/effortBudget";
import type { ProjectMemory } from "@/lib/projectMemory";
import { normalizeKey } from "@/lib/projectMemory";

export type MissionDecision = "proceed" | "reuse" | "cheaper_path" | "reduce_scope" | "reject_low_value" | "blocked";

export type ExecutionPath = "direct_reply" | "minimal_patch" | "standard_build" | "full_planning";

export interface MissionVerdict {
  decision: MissionDecision;
  /** Internal, technical justification (logged to the Decision Timeline). */
  reason: string;
  /** 0-1 — how sure the heuristic is; deliberately conservative. */
  confidence: number;
  estimatedEffort: EffortLevel;
  selectedExecutionPath: ExecutionPath;
  /** Set for "reuse"/"cheaper_path" — the memory text being reused/pointed to. */
  reusedItem?: string;
  /** One short sentence, ALWAYS safe to show the user as-is. Empty string for
   * plain "proceed" verdicts that need no comment (keeps simple asks fast and
   * quiet). */
  userMessage: string;
  /** Whether continuing needs another real LLM call, or can be answered from
   * what AUN already knows (reuse / blocked / trivial greeting). */
  allowModelCall: boolean;
  /** True for reject_low_value / blocked — the request is HELD, not executed,
   * until the user explicitly confirms via the pending-decision flow below. */
  holdForConfirmation: boolean;
}

function proceedVerdict(effort: EffortLevel, path: ExecutionPath, note = ""): MissionVerdict {
  return {
    decision: "proceed",
    reason: note || "No gate condition matched — normal execution.",
    confidence: 0.9,
    estimatedEffort: effort,
    selectedExecutionPath: path,
    userMessage: note,
    allowModelCall: true,
    holdForConfirmation: false,
  };
}

/** Cheap word-overlap similarity — deterministic, no AI call, intentionally
 * conservative so it only fires on strong overlap (never falsely blocks a
 * genuinely new request). Shared by the reuse/rejected/drift checks. */
function keyOverlap(a: string, b: string): number {
  const wa = new Set(normalizeKey(a).split(" ").filter((w) => w.length > 2));
  const wb = new Set(normalizeKey(b).split(" ").filter((w) => w.length > 2));
  if (wa.size === 0 || wb.size === 0) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / Math.min(wa.size, wb.size);
}

/** Strong match → this IS the same thing (reuse / blocked). */
const STRONG_MATCH = 0.72;
/** Moderate match → a related, already-covered capability exists, but it's
 * not literally the same request (cheaper_path candidate). */
const MODERATE_MATCH = 0.3;
/** Below this overlap with the recorded purpose, a request is considered
 * genuinely unrelated to it (reject_low_value candidate). Anything above
 * this is NOT confidently "unrelated" — the controller stays uncertain and
 * proceeds instead of guessing. */
const UNRELATED_TO_PURPOSE = 0.08;

/** Small, localized wording/UI-text change — a minimal patch is enough,
 * a full rebuild would be wasted effort for the visible result. */
const SMALL_TEXT_EDIT =
  /\b(change|update|fix|edit|rename|tweak)\b.{0,40}\b(text|label|title|copy|wording|button|heading|placeholder|color|colour)\b/i;

/** Explicitly asks to hand-build something custom/from-scratch — worth
 * checking whether a lighter, already-available approach covers it. This
 * NEVER decides anything by itself; it only opens the door to the overlap
 * check against recorded memory below. */
const CHEAPER_PATH_HINT = /\b(from scratch|roll my own|build (my|a)\s*own|write my own|hand-?roll(ed)?|custom[- ]built?|my own version of)\b/i;

/** Bundles broad cleanup/refactor/audit work into an otherwise unrelated
 * request ("while you're at it, also refactor everything..."). This is a
 * SIGNAL, not a verdict by itself — reject_low_value additionally requires a
 * recorded purpose with near-zero overlap (see evaluateMission). A bare
 * "please audit/refactor/review the architecture" with no drift phrasing is
 * a legitimate standalone request and is NEVER rejected by this file. */
const SCOPE_DRIFT_HINT =
  /\b(while (i'?m|you'?re) at it|also clean up|also refactor|also audit|also reorganize|also rewrite)\b.{0,60}\b(everything|the (whole|entire) (codebase|project|app|architecture)|unrelated)\b/i;

/**
 * Runs the Mission Controller. Pure, synchronous, zero network calls —
 * intentionally cheap enough to run on every message. Does NOT look at
 * override phrases in the SAME message — that responsibility now belongs to
 * the pending-decision flow below (storePendingMission/getPendingMission),
 * which the caller consults BEFORE calling this function on a follow-up
 * message.
 */
export function evaluateMission(userText: string, memory: ProjectMemory): MissionVerdict {
  const t = userText.trim();
  const effort = classifyEffort(t);

  // 1) Trivial requests (greetings, tiny questions) always proceed immediately
  //    — no planning, no agents, no gate note. Keeping simple asks fast is a
  //    hard requirement, not just an optimization.
  if (t.length < 8 || effort === "simple") {
    return proceedVerdict(effort, "direct_reply");
  }

  const purposeEntry = memory.entries.find((e) => e.section === "purpose");

  // 2) Already explicitly rejected before → never silently re-litigate it.
  //    Held, not executed, until the user explicitly confirms.
  for (const entry of memory.entries) {
    if (entry.section !== "rejected") continue;
    if (keyOverlap(t, entry.text) < STRONG_MATCH) continue;
    return {
      decision: "blocked",
      reason: `Matches a previously rejected item: "${entry.text}"`,
      confidence: 0.8,
      estimatedEffort: effort,
      selectedExecutionPath: "direct_reply",
      userMessage: `⚠️ You turned this down before ("${entry.text}"). Reply "yes, do it anyway" if you've changed your mind — otherwise I'll leave it alone.`,
      allowModelCall: false,
      holdForConfirmation: true,
    };
  }

  // 3) Already solved and recorded → reuse instead of redoing the work.
  for (const entry of memory.entries) {
    if (entry.section === "rejected" || entry.text.length < 12) continue;
    if (keyOverlap(t, entry.text) < STRONG_MATCH) continue;
    return {
      decision: "reuse",
      reason: `Matches an already-recorded outcome: "${entry.text}"`,
      confidence: 0.75,
      estimatedEffort: effort,
      selectedExecutionPath: "direct_reply",
      reusedItem: entry.text,
      userMessage: `🧠 Already solved — reusing the recorded outcome instead of redoing the work: "${entry.text}"`,
      allowModelCall: false,
      holdForConfirmation: false,
    };
  }

  // 4) Scope drift that is ALSO demonstrably unrelated to the project's own
  //    recorded purpose. Requires BOTH signals — a drift phrase alone is not
  //    enough, and with no recorded purpose there's nothing to compare
  //    against, so the controller stays uncertain and proceeds.
  if (purposeEntry && SCOPE_DRIFT_HINT.test(t) && keyOverlap(t, purposeEntry.text) < UNRELATED_TO_PURPOSE) {
    return {
      decision: "reject_low_value",
      reason: `Bundles broad cleanup/refactor work with no measurable overlap with the project's recorded purpose ("${purposeEntry.text}").`,
      confidence: 0.55,
      estimatedEffort: effort,
      selectedExecutionPath: "direct_reply",
      userMessage: `⚠️ That looks unrelated to what this project is actually for ("${purposeEntry.text}"). Reply "yes, do it anyway" if you really want it — otherwise tell me what you'd like changed instead.`,
      allowModelCall: false,
      holdForConfirmation: true,
    };
  }

  // 5) Explicitly asks to hand-build something the project already has a
  //    related, working answer for (a moderate — not exact — memory match).
  //    This still executes immediately, just through the cheaper path.
  if (CHEAPER_PATH_HINT.test(t)) {
    let best: { text: string; score: number } | null = null;
    for (const entry of memory.entries) {
      if (entry.section === "rejected" || entry.text.length < 12) continue;
      const score = keyOverlap(t, entry.text);
      if (score >= STRONG_MATCH) continue; // that's a "reuse", handled above
      if (score >= MODERATE_MATCH && (!best || score > best.score)) best = { text: entry.text, score };
    }
    if (best) {
      return {
        decision: "cheaper_path",
        reason: `Request asks to build something from scratch, but a related existing answer covers most of it: "${best.text}".`,
        confidence: 0.6,
        estimatedEffort: effort,
        selectedExecutionPath: "minimal_patch",
        reusedItem: best.text,
        userMessage: `💡 There's already something close to this ("${best.text}") — extending it instead of building it from scratch.`,
        allowModelCall: true,
        holdForConfirmation: false,
      };
    }
  }

  // 6) Small, localized text/UI change → a minimal patch, not a full rebuild.
  if (SMALL_TEXT_EDIT.test(t) && effort !== "complex") {
    return {
      decision: "reduce_scope",
      reason: "Small localized wording/UI change — a minimal patch satisfies the request.",
      confidence: 0.7,
      estimatedEffort: "simple",
      selectedExecutionPath: "minimal_patch",
      userMessage: `✂️ Small change — applying a focused patch instead of a full rebuild.`,
      allowModelCall: true,
      holdForConfirmation: false,
    };
  }

  // 7) Genuinely big multi-feature request → proceed through full planning.
  if (effort === "complex") {
    return proceedVerdict(effort, "full_planning");
  }

  // 8) Default: standard build, no gate triggered.
  return proceedVerdict(effort, "standard_build");
}

/* ------------------------------------------------------------------ */
/* Pending-decision flow (patched): a held blocked/reject_low_value    */
/* verdict is stored with the ORIGINAL request text. A later message  */
/* that reads as an explicit confirmation resumes that ORIGINAL text — */
/* the user never has to retype/rewrite their request.                 */
/* ------------------------------------------------------------------ */

export interface PendingMission {
  projectId: string;
  originalText: string;
  verdict: MissionVerdict;
  createdAt: number;
}

const PENDING_KEY_PREFIX = "aun.mission.pending.";
const pendingFallback = new Map<string, string>();

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return pendingFallback.get(key) ?? null;
  }
}
function storageSet(key: string, value: string): void {
  pendingFallback.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    /* in-memory fallback already set above */
  }
}
function storageDel(key: string): void {
  pendingFallback.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    /* no-op */
  }
}

/** Only held decisions (holdForConfirmation === true) are ever stored. */
export function storePendingMission(projectId: string, originalText: string, verdict: MissionVerdict): void {
  if (!verdict.holdForConfirmation) return;
  const pending: PendingMission = { projectId, originalText, verdict, createdAt: Date.now() };
  storageSet(PENDING_KEY_PREFIX + projectId, JSON.stringify(pending));
}

export function getPendingMission(projectId: string): PendingMission | null {
  const raw = storageGet(PENDING_KEY_PREFIX + projectId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingMission;
  } catch {
    return null;
  }
}

export function clearPendingMission(projectId: string): void {
  storageDel(PENDING_KEY_PREFIX + projectId);
}

/** Explicit confirmation phrases for a HELD decision — deliberately narrow
 * (a plain "yes"/"ok" on an unrelated later message should not accidentally
 * resume an old held request). */
const CONFIRM_PENDING = /^(yes|yep|yeah|sure)?[,.]?\s*(do it anyway|go ahead( anyway)?|confirm|proceed( anyway)?|i'?m sure|still want it|do it)\.?!?$/i;

export function isPendingConfirmation(text: string): boolean {
  return CONFIRM_PENDING.test(text.trim());
}

/**
 * Maps a verdict to what the caller should actually DO, in one place, so
 * Workspace.tsx (and its tests) don't re-implement this branching logic:
 *   - shortCircuit: true  → do not run the pipeline at all right now (reuse,
 *     or a held blocked/reject_low_value decision waiting on confirmation).
 *   - proceedWithPath: the execution path the pipeline should actually run
 *     with (only meaningful when shortCircuit is false).
 */
export interface MissionOutcome {
  shortCircuit: boolean;
  proceedWithPath: ExecutionPath;
}

export function resolveMissionOutcome(verdict: MissionVerdict): MissionOutcome {
  if (verdict.decision === "reuse" || verdict.holdForConfirmation) {
    return { shortCircuit: true, proceedWithPath: verdict.selectedExecutionPath };
  }
  return { shortCircuit: false, proceedWithPath: verdict.selectedExecutionPath };
}
