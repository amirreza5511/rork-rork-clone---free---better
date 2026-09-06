/**
 * Web mirror of expo/lib/conversationEpisodicMemory.ts — identical logic.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";

export function recordConversationTurn(projectId: string, userText: string): void {
  const trimmed = userText.trim();
  if (!trimmed) return;
  recordUnifiedMemory(projectId, "conversation", trimmed.slice(0, 200), "conversationMemory.turn", 0.6);
}

export function recordEpisode(projectId: string, summary: string, source = "episodicMemory.episode"): void {
  const trimmed = summary.trim();
  if (!trimmed) return;
  recordUnifiedMemory(projectId, "episodic", trimmed.slice(0, 220), source, 0.75);
}
