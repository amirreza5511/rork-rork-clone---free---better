/**
 * Phase 6 Sections 5-21 migration — Team Memory (Section 6).
 *
 * Reuses, not duplicates: `agentSharedMemory.ts`'s session-scoped
 * `SharedFinding` store already IS the real "team working together on one
 * project" memory — this module doesn't invent a second team concept, it
 * gives that same real event a durable, project-scoped home in the unified
 * layer under its own "team" category (distinct from the individual-agent
 * "agent" category), so a team's collective finding survives past the
 * in-memory session.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";

/**
 * Records a real team-level note (a finding more than one agent/role would
 * want visible to the whole team) into the durable unified store. Called
 * alongside `recordSharedFinding`'s existing per-agent "agent" record, never
 * replacing it.
 */
export function recordTeamNote(projectId: string, note: string, source = "agentSharedMemory.team"): void {
  void recordUnifiedMemory(projectId, "team", note.trim().slice(0, 200), source, 0.7);
}
