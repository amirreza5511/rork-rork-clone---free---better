/**
 * Web mirror of expo/lib/teamMemory.ts — identical logic.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";

export function recordTeamNote(projectId: string, note: string, source = "agentSharedMemory.team"): void {
  recordUnifiedMemory(projectId, "team", note.trim().slice(0, 200), source, 0.7);
}
