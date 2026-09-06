/**
 * Phase 6 Sections 5-21 — reframed objective (per explicit user instruction):
 * architectural unification, NOT physical unification. Web mirror of
 * expo/lib/memoryCanonical.ts — identical logic and shape.
 *
 * `getCanonicalMemoryRecords` is the ONE dispatcher every real consumer
 * should call. For most categories it is a thin pass-through to
 * `getCategoryRecords`. For categories with a genuine load-bearing
 * capability gap (documented per-category), it adapts the specialized
 * store's OWN real data into the exact same `UnifiedMemoryRecord` shape, so
 * the caller-facing contract never changes.
 */
import type { ProjectMemory } from "@/lib/projectMemory";
import { getCategoryRecords, type UnifiedMemoryCategory, type UnifiedMemoryRecord } from "@/lib/memoryUnification";
import { loadProjectGoal } from "@/lib/goalMemoryStore";

/**
 * Goal Memory: `loadProjectGoal` persists a STRUCTURED `ProjectGoal` object
 * — not interchangeable with a lossy one-line text summary. This adapter
 * still returns the SAME `UnifiedMemoryRecord[]` shape as every other
 * category, so callers cannot tell the two apart.
 */
function getCanonicalGoalRecords(projectId: string): UnifiedMemoryRecord[] {
  const goal = loadProjectGoal(projectId);
  if (!goal) return [];
  return [
    {
      id: `goal:${projectId}`,
      category: "project",
      text: goal.statement,
      confidence: 0.9,
      source: "goalMemoryStore.loadProjectGoal (specialized store — keyed structured state, documented justification: no keyed lookup in unified layer)",
      timestamp: Date.now(),
    },
  ];
}

/**
 * The ONE canonical read entry point every real consumer should call.
 * Callers get the identical `UnifiedMemoryRecord[]` shape regardless of
 * which physical store actually answers the read.
 */
export function getCanonicalMemoryRecords(
  memory: ProjectMemory,
  projectId: string,
  category: UnifiedMemoryCategory,
): UnifiedMemoryRecord[] {
  if (category === "project") {
    const plain = getCategoryRecords(memory, "project");
    const goal = getCanonicalGoalRecords(projectId);
    return [...goal, ...plain].sort((a, b) => b.timestamp - a.timestamp);
  }
  // Every other category, including "research"/"failure"/"feedback": the
  // unified layer's plain timestamp-ordered read is the correct,
  // capability-complete canonical answer today. Research Memory's real
  // keyed+TTL lookup (`findPriorResearch`) intentionally stays its OWN
  // specialized API for its own real consumer — documented, not hidden — as
  // a case where the consumer needs a DIFFERENT question ("is THIS exact
  // query still fresh?") than "list my records", so it is not folded into
  // this one-shape list API.
  return getCategoryRecords(memory, category);
}
