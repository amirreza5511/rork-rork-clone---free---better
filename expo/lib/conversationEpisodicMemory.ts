/**
 * Phase 6 Sections 5-21 migration — Conversation Memory (Section 18) and
 * Episodic Memory (Section 19), given their own real, bounded homes in the
 * unified layer.
 *
 * Conversation Memory: a structured, retrievable record of what the user
 * actually said each turn — distinct from the free-recall memory entries,
 * which are DERIVED facts, not the raw turn itself.
 *
 * Episodic Memory: a discrete record of one completed "episode" (one full
 * request → verified result cycle) — distinct from Conversation Memory
 * (the raw utterance) and from Verification History (the pass/fail verdict
 * alone) by capturing the whole episode's shape in one line.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";

/** Records the user's own live message this turn as a structured conversation-turn record. */
export function recordConversationTurn(projectId: string, userText: string): void {
  const trimmed = userText.trim();
  if (!trimmed) return;
  void recordUnifiedMemory(projectId, "conversation", trimmed.slice(0, 200), "conversationMemory.turn", 0.6);
}

/** Records one completed request→result episode — a real discrete event, not an aggregate. */
export function recordEpisode(projectId: string, summary: string, source = "episodicMemory.episode"): void {
  const trimmed = summary.trim();
  if (!trimmed) return;
  void recordUnifiedMemory(projectId, "episodic", trimmed.slice(0, 220), source, 0.75);
}
