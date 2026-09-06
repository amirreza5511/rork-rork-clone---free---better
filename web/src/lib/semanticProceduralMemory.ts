/**
 * Web mirror of expo/lib/semanticProceduralMemory.ts — identical logic.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";

export function recordSemanticFact(projectId: string, fact: string, source = "projectSemanticModel.buildSemanticModel"): void {
  const trimmed = fact.trim();
  if (!trimmed) return;
  recordUnifiedMemory(projectId, "semantic", trimmed.slice(0, 220), source, 0.7);
}

export function recordProcedure(projectId: string, procedureName: string, steps: string, source: string): void {
  const trimmed = steps.trim();
  if (!trimmed) return;
  recordUnifiedMemory(projectId, "procedural", `[${procedureName}] ${trimmed}`.slice(0, 220), source, 0.75);
}
