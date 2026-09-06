/**
 * Decision Timeline (blueprint layer 15 — Project Timeline, phone mirror of
 * web/src/lib/decisionTimeline.ts).
 *
 * An append-only, per-project log of meaningful decisions AUN makes on this
 * phone — why a file was built/replaced, why a rollback happened, when a
 * request was reused/rejected by the Mission Controller. Pure AsyncStorage
 * store (same pattern as buildProjects.ts/buildMemory.ts) so it works with
 * zero backend. Callers append at the exact moment a decision is made;
 * nothing here infers or guesses history retroactively.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export type DecisionKind =
  | "build"
  | "replace"
  | "bugfix"
  | "rollback"
  | "reuse"
  | "rejection"
  | "deploy"
  // AUN1 Phase 2 (Evidence-Based Confidence Engine, section 4) — additive only.
  | "confidence_assessed"
  // AUN1 Phase 3 (Context Sufficiency and Re-check Loop, section 4) — additive only.
  | "context_recheck"
  // AUN1 Phase 4 (Planner-Critic Review, section 4) — additive only.
  | "plan_reviewed"
  // AUN1 Phase 5 (Persistent Clarification and User Override, section 4) — additive only.
  | "clarification_resolved"
  | "clarification_state_error"
  // AUN1 Phase 6 (Calibration, Parity, and Behavioral Verification, section 4) — additive only.
  | "calibration_record"
  | "tier_escalated"
  | "reasoning_budget_capped"
  // Section 26 (Strategy Layer) — additive only.
  | "strategy_chosen"
  // Section 23 (Goal Manager) — additive only.
  | "goal_routing"
  // Section 18 (Reasoning Patterns) — additive only.
  | "pattern_matched"
  | "pattern_stored"
  // Section 28 (Skill System) — additive only.
  | "skill_invoked"
  // Section 29 (Resource Manager) — additive only.
  | "resource_capped"
  // Section 30 (Memory Lifecycle) — additive only.
  | "memory_lifecycle"
  // Section 32 (Goal Completion Verification) — additive only.
  | "goal_completion_checked"
  // Critical Reliability Sprint — Priority 6 (Hard Requirement Revision) — additive only.
  | "requirement_revision";

export interface DecisionEntry {
  id: string;
  kind: DecisionKind;
  /** One-line human-readable summary: what happened. */
  summary: string;
  /** Why it happened — the reasoning, not just the action. */
  reason: string;
  /** Optional file paths this decision touched. */
  files?: string[];
  createdAt: number;
}

export interface DecisionTimeline {
  projectId: string;
  entries: DecisionEntry[];
}

const KEY_PREFIX = "aun.timeline.v1.";
const MAX_ENTRIES = 300;

let idCounter = 0;
function makeId(): string {
  idCounter += 1;
  return `dt_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export async function loadTimeline(projectId: string): Promise<DecisionTimeline> {
  try {
    const raw = await AsyncStorage.getItem(`${KEY_PREFIX}${projectId}`);
    if (!raw) return { projectId, entries: [] };
    const parsed = JSON.parse(raw) as DecisionTimeline;
    return { projectId, entries: Array.isArray(parsed.entries) ? parsed.entries : [] };
  } catch {
    return { projectId, entries: [] };
  }
}

export async function saveTimeline(timeline: DecisionTimeline): Promise<void> {
  try {
    await AsyncStorage.setItem(`${KEY_PREFIX}${timeline.projectId}`, JSON.stringify(timeline));
  } catch (err) {
    console.log("[decisionTimeline] save failed (degrades gracefully)", err);
  }
}

/** Appends one decision and persists it. Returns the updated timeline. Never throws — a logging failure must never break a build. */
export async function recordDecision(
  projectId: string,
  kind: DecisionKind,
  summary: string,
  reason: string,
  files?: string[],
): Promise<DecisionTimeline> {
  try {
    const timeline = await loadTimeline(projectId);
    const entry: DecisionEntry = { id: makeId(), kind, summary, reason, files, createdAt: Date.now() };
    const next: DecisionTimeline = { projectId, entries: [...timeline.entries, entry].slice(-MAX_ENTRIES) };
    await saveTimeline(next);
    return next;
  } catch (err) {
    console.log("[decisionTimeline] recordDecision failed (build itself unaffected)", err);
    return { projectId, entries: [] };
  }
}

/**
 * Answers "why is this here / what changed this" for a given file: the most
 * recent decisions that named this exact path, newest first.
 */
export function decisionsForFile(timeline: DecisionTimeline, path: string, limit = 5): DecisionEntry[] {
  return timeline.entries
    .filter((e) => e.files?.includes(path))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
}
