/**
 * Web mirror of expo/lib/goalMemoryStore.ts — identical logic, localStorage
 * instead of AsyncStorage, same convention used by researchMemory.ts.
 */
import { checkGoalOwnership, type ProjectGoal } from "@/lib/goalOwnership";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { updateBuildSession } from "@/lib/buildSession";

function key(projectId: string): string {
  return `aun_goal_memory_${projectId}`;
}

export function loadProjectGoal(projectId: string): ProjectGoal | null {
  try {
    const raw = localStorage.getItem(key(projectId));
    return raw ? (JSON.parse(raw) as ProjectGoal) : null;
  } catch {
    return null;
  }
}

export async function applyGoalOwnership(projectId: string, userText: string): Promise<{ note: string; sameGoal: boolean }> {
  const existing = loadProjectGoal(projectId);
  const result = checkGoalOwnership(userText, existing);
  try {
    localStorage.setItem(key(projectId), JSON.stringify(result.goal));
  } catch {
    // best-effort
  }
  recordUnifiedMemory(projectId, "project", result.note, "goalOwnership.checkGoalOwnership", 0.75);
  // Section 17 (Canonical BuildSession) live wiring: mirrors expo's identical wiring.
  await updateBuildSession(projectId, (s) => ({
    ...s,
    goalStatement: result.goal.statement,
    goalClosed: result.goal.closed,
    conversationOwner: "aun",
  }));
  return { note: result.note, sameGoal: result.sameGoal };
}
