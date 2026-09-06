/**
 * Phase 6 Sections 5-21 migration — Shared Runtime Memory (Section 8), its
 * own canonical category distinct from the "runtime" category (which tags
 * only the "save" stage as a build/commit event). This category records the
 * cross-stage runtime signal every specialist/tool call in a run can draw
 * on — which stages this run has already passed through — reusing
 * `runtimeCoordinator.ts`'s already-real trace, never inventing a second
 * runtime-tracking store.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import type { RuntimeStage } from "@/lib/runtimeCoordinator";

/**
 * Records a real cross-stage runtime signal — e.g. "execution completed, N
 * files changed" — into the durable unified store under the "shared_runtime"
 * category, so any later stage/agent in the SAME or a future run can see
 * what the runtime has already established, not just the DB-level trace.
 */
export function recordSharedRuntimeSignal(projectId: string, stage: RuntimeStage, detail: string): void {
  void recordUnifiedMemory(projectId, "shared_runtime", `[${stage}] ${detail}`.trim().slice(0, 220), "runtimeCoordinator.recordRuntimeStage(shared)", 0.65);
}
