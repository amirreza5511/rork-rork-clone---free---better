/**
 * Web mirror of expo/lib/sharedRuntimeMemory.ts — identical logic.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import type { RuntimeStage } from "@/lib/runtimeCoordinator";

export function recordSharedRuntimeSignal(projectId: string, stage: RuntimeStage, detail: string): void {
  recordUnifiedMemory(projectId, "shared_runtime", `[${stage}] ${detail}`.trim().slice(0, 220), "runtimeCoordinator.recordRuntimeStage(shared)", 0.65);
}
