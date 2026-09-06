/**
 * Phase 6 Sections 5-21 — reframed objective (per explicit user instruction):
 * the goal is architectural unification, NOT physical unification. Every
 * memory category must be reachable through ONE canonical read function so
 * the rest of AUN never needs to know or care whether a category's real data
 * lives in a plain unified-tagged record or in its own specialized store.
 *
 * This module is that one canonical entry point: `getCanonicalMemoryRecords`.
 * For categories with no real capability gap (the majority), it is a thin
 * pass-through to `getCategoryRecords`. For categories with a genuine
 * load-bearing capability the unified layer's simple timestamp-ordered read
 * cannot reproduce (documented per-category below), it adapts the
 * specialized store's OWN real data into the exact same `UnifiedMemoryRecord`
 * shape, so the caller-facing contract never changes — only the internal
 * lookup differs, invisibly.
 */
import type { ProjectMemory } from "@/lib/buildMemory";
import { getCategoryRecords, type UnifiedMemoryCategory, type UnifiedMemoryRecord } from "@/lib/memoryUnification";
import { loadProjectGoal } from "@/lib/goalMemoryStore";

/**
 * Goal Memory (Section 16, folded into the "project" category's write side):
 * documented justification for keeping a specialized store — `loadProjectGoal`
 * persists a STRUCTURED `ProjectGoal` object (owner text + history), not
 * interchangeable with a lossy one-line text summary. This adapter still
 * returns the SAME `UnifiedMemoryRecord[]` shape every other category
 * returns, so callers cannot tell the two apart — it just derives that shape
 * from the real structured goal instead of from parsed tagged text.
 */
async function getCanonicalGoalRecords(projectId: string): Promise<UnifiedMemoryRecord[]> {
  const goal = await loadProjectGoal(projectId);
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
 * The ONE canonical read entry point every real consumer should call instead
 * of reaching into `getCategoryRecords` OR a specialized store directly.
 * Callers get the identical `UnifiedMemoryRecord[]` shape regardless of which
 * physical store actually answers the read.
 */
export async function getCanonicalMemoryRecords(
  memory: ProjectMemory,
  projectId: string,
  category: UnifiedMemoryCategory,
): Promise<UnifiedMemoryRecord[]> {
  if (category === "project") {
    // "project" carries BOTH plain unified project notes AND Goal Memory's
    // structured state — merge both real sources into one canonical list.
    const [plain, goal] = await Promise.all([
      Promise.resolve(getCategoryRecords(memory, "project")),
      getCanonicalGoalRecords(projectId),
    ]);
    return [...goal, ...plain].sort((a, b) => b.timestamp - a.timestamp);
  }
  // Every other category (including "research" and "failure"/"feedback"):
  // the unified layer's plain timestamp-ordered read is the correct,
  // capability-complete canonical answer today. Research Memory's real
  // keyed+TTL lookup (`findPriorResearch`) stays its OWN specialized API for
  // its own real consumer — it is documented, not hidden, as a case where the
  // consumer needs a DIFFERENT question ("is THIS exact query still fresh?")
  // than "list my records", so it is intentionally not folded into this
  // one-shape list API; `researchMemory.ts`'s own header states this.
  return getCategoryRecords(memory, category);
}
