/**
 * Mission Controller (blueprint layer 20, Phase 1 of the 5-piece plan;
 * mobile mirror of web/src/lib/missionController.ts — same decision table,
 * same thresholds, kept in sync deliberately rather than shared at the
 * bundler level since Metro and Vite don't share a module root). A fast,
 * zero-AI-call gate that runs BEFORE a request commits real effort (agent
 * delegation, multi-file generation). Reuses signals already computed
 * elsewhere (effortBudget.ts's classifyEffort, buildMemory.ts's
 * ProjectMemory) — does not duplicate or replace either.
 *
 * Six-outcome contract, identical to web: proceed / reuse / cheaper_path /
 * reduce_scope / reject_low_value / blocked. reject_low_value is
 * intentionally hard to trigger: bare words like "audit", "investigate",
 * "review", "architecture", or "refactor" NEVER cause a rejection by
 * themselves — it only fires when a drift phrase AND a near-zero overlap
 * with the project's own recorded purpose are BOTH present. With no
 * recorded purpose, the controller is uncertain and returns "proceed".
 *
 * blocked/reject_low_value are HELD (holdForConfirmation: true) — the
 * caller must store a PendingMission and only resume the ORIGINAL request
 * when the user later explicitly confirms (see storePendingMission below).
 * reduce_scope/cheaper_path are NOT stoppages — they proceed immediately
 * through a smaller/cheaper execution path.
 *
 * Uses relative imports (not the "@/" alias) on purpose: this lets the SAME
 * file be imported directly from the web test suite for a cross-platform
 * contract test, proving parity instead of relying on manual mirroring.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { classifyEffort, type EffortLevel } from "./effortBudget";
import type { ProjectMemory } from "./buildMemory";

export type MissionDecision = "proceed" | "reuse" | "cheaper_path" | "reduce_scope" | "reject_low_value" | "blocked";

export type ExecutionPath = "direct_reply" | "minimal_patch" | "standard_build" | "full_planning";

export interface MissionVerdict {
  decision: MissionDecision;
  reason: string;
  confidence: number;
  estimatedEffort: EffortLevel;
  selectedExecutionPath: ExecutionPath;
  reusedItem?: string;
  userMessage: string;
  allowModelCall: boolean;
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

function normalizeKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 160);
}

function keyOverlap(a: string, b: string): number {
  const wa = new Set(normalizeKey(a).split(" ").filter((w) => w.length > 2));
  const wb = new Set(normalizeKey(b).split(" ").filter((w) => w.length > 2));
  if (wa.size === 0 || wb.size === 0) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / Math.min(wa.size, wb.size);
}

const STRONG_MATCH = 0.72;
const MODERATE_MATCH = 0.3;
const UNRELATED_TO_PURPOSE = 0.08;

const SMALL_TEXT_EDIT =
  /\b(change|update|fix|edit|rename|tweak)\b.{0,40}\b(text|label|title|copy|wording|button|heading|placeholder|color|colour)\b/i;

const CHEAPER_PATH_HINT = /\b(from scratch|roll my own|build (my|a)\s*own|write my own|hand-?roll(ed)?|custom[- ]built?|my own version of)\b/i;

const SCOPE_DRIFT_HINT =
  /\b(while (i'?m|you'?re) at it|also clean up|also refactor|also audit|also reorganize|also rewrite)\b.{0,60}\b(everything|the (whole|entire) (codebase|project|app|architecture)|unrelated)\b/i;

/**
 * Runs the Mission Controller. Pure, synchronous, zero network calls — cheap
 * enough to run on every message. Does NOT look for override phrases in the
 * SAME message — that belongs to the pending-decision flow below.
 */
export function evaluateMission(userText: string, memory: ProjectMemory): MissionVerdict {
  const t = userText.trim();
  const effort = classifyEffort(t);

  if (t.length < 8 || effort === "simple") {
    return proceedVerdict(effort, "direct_reply");
  }

  const purposeEntry = memory.entries.find((e) => e.section === "purpose");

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

  if (CHEAPER_PATH_HINT.test(t)) {
    let best: { text: string; score: number } | null = null;
    for (const entry of memory.entries) {
      if (entry.section === "rejected" || entry.text.length < 12) continue;
      const score = keyOverlap(t, entry.text);
      if (score >= STRONG_MATCH) continue;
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

  if (effort === "complex") {
    return proceedVerdict(effort, "full_planning");
  }

  return proceedVerdict(effort, "standard_build");
}

/* ------------------------------------------------------------------ */
/* Pending-decision flow (mirrors web) — resumes the ORIGINAL held      */
/* request on explicit confirmation, no rewrite needed.                 */
/* ------------------------------------------------------------------ */

export interface PendingMission {
  projectId: string;
  originalText: string;
  verdict: MissionVerdict;
  createdAt: number;
}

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

const CONFIRM_PENDING = /^(yes|yep|yeah|sure)?[,.]?\s*(do it anyway|go ahead( anyway)?|confirm|proceed( anyway)?|i'?m sure|still want it|do it)\.?!?$/i;

export function isPendingConfirmation(text: string): boolean {
  return CONFIRM_PENDING.test(text.trim());
}

const pendingKeyFor = (projectId: string): string => `aun.mission.pending.${projectId}`;

/** Only held decisions (holdForConfirmation === true) are ever stored. */
export async function storePendingMission(projectId: string, originalText: string, verdict: MissionVerdict): Promise<void> {
  if (!verdict.holdForConfirmation) return;
  const pending: PendingMission = { projectId, originalText, verdict, createdAt: Date.now() };
  try {
    await AsyncStorage.setItem(pendingKeyFor(projectId), JSON.stringify(pending));
  } catch (err) {
    console.log("[missionController] storePendingMission failed", err);
  }
}

export async function getPendingMission(projectId: string): Promise<PendingMission | null> {
  try {
    const raw = await AsyncStorage.getItem(pendingKeyFor(projectId));
    if (!raw) return null;
    return JSON.parse(raw) as PendingMission;
  } catch {
    return null;
  }
}

export async function clearPendingMission(projectId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(pendingKeyFor(projectId));
  } catch {
    /* no-op */
  }
}
