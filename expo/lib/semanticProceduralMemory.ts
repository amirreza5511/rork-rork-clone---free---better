/**
 * Phase 6 Sections 5-21 migration — Semantic Memory (Section 20) and
 * Procedural Memory (Section 21).
 *
 * Semantic Memory: a general, event-independent fact about the project
 * (e.g. its declared purpose/domain) — reuses the Project Brain phase's
 * already-real `projectSemanticModel.ts` output rather than inventing a
 * second "what is this project" concept, giving it a durable home in the
 * unified layer.
 *
 * Procedural Memory: how to do a recurring task/workflow this project has
 * proven works — reuses the already-real deployment/fix flow as the source
 * event, distinct from Successful Fix Memory (a single fix) by capturing
 * the repeatable STEPS, not just the outcome.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";

/** Records a durable, event-independent semantic fact about the project (name/domain/purpose). */
export function recordSemanticFact(projectId: string, fact: string, source = "projectSemanticModel.buildSemanticModel"): void {
  const trimmed = fact.trim();
  if (!trimmed) return;
  void recordUnifiedMemory(projectId, "semantic", trimmed.slice(0, 220), source, 0.7);
}

/** Records a real, repeatable procedure this project has proven works (e.g. its deploy steps). */
export function recordProcedure(projectId: string, procedureName: string, steps: string, source: string): void {
  const trimmed = steps.trim();
  if (!trimmed) return;
  void recordUnifiedMemory(projectId, "procedural", `[${procedureName}] ${trimmed}`.slice(0, 220), source, 0.75);
}
