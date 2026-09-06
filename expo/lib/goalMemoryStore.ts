/**
 * Phase 6 Sections 5-21 migration — Goal Memory, the real production home
 * `goalOwnership.ts`'s `checkGoalOwnership` never had. Reuses, never
 * duplicates: `checkGoalOwnership` already computes the correct verdict —
 * this module only gives it a durable, per-project place to read the prior
 * goal from and write the updated one back to, plus a dual-write into the
 * unified "project" category so Goal Memory participates in the same
 * unified layer as every other category.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { checkGoalOwnership, type ProjectGoal } from "@/lib/goalOwnership";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { updateBuildSession } from "@/lib/buildSession";

function key(projectId: string): string {
  return `aun_goal_memory_${projectId}`;
}

/** Loads the project's real persisted goal, or null if none has been set yet. */
export async function loadProjectGoal(projectId: string): Promise<ProjectGoal | null> {
  try {
    const raw = await AsyncStorage.getItem(key(projectId));
    return raw ? (JSON.parse(raw) as ProjectGoal) : null;
  } catch {
    return null;
  }
}

/**
 * Real per-turn production entry point: loads the existing goal, runs the
 * already-real `checkGoalOwnership` verdict, persists the result, and
 * dual-writes a "project" category unified record — closing the
 * previously-stated "no production call site" gap.
 */
export async function applyGoalOwnership(projectId: string, userText: string): Promise<{ note: string; sameGoal: boolean }> {
  const existing = await loadProjectGoal(projectId);
  const result = checkGoalOwnership(userText, existing);
  try {
    await AsyncStorage.setItem(key(projectId), JSON.stringify(result.goal));
  } catch {
    // best-effort — a storage failure here shouldn't block the turn
  }
  void recordUnifiedMemory(projectId, "project", result.note, "goalOwnership.checkGoalOwnership", 0.75);
  // Section 17 (Canonical BuildSession) live wiring: the session's own
  // goal/ownership fields now track the SAME real verdict this function
  // already computed, so reconnect/planner/agent code reading BuildSession
  // sees the current goal without re-deriving it from goalOwnership.ts itself.
  await updateBuildSession(projectId, (s) => ({
    ...s,
    goalStatement: result.goal.statement,
    goalClosed: result.goal.closed,
    conversationOwner: "aun",
  }));
  return { note: result.note, sameGoal: result.sameGoal };
}
