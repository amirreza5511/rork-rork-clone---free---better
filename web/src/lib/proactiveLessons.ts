/**
 * Phase 26 — proactively surface relevant past lessons/decisions BEFORE the
 * user has to ask, instead of only silently folding them into the system
 * prompt (Phases 11/25 already do that passively). This module picks the
 * handful of stored "lesson" memories most relevant to the CURRENT request
 * and returns a short, visible heads-up the UI can show above the reply.
 *
 * Zero added AI calls: pure relevance scoring over memory already recorded,
 * reusing the same word-overlap + semanticBonus signal as projectMemory.ts.
 * Never throws — a scoring failure just means no heads-up is shown.
 */
import { loadMemories, type MemoryItem } from "@/lib/memory";
import { semanticBonus } from "@/lib/semanticMatch";

const RELEVANCE_THRESHOLD = 1.1;
const MAX_SURFACED = 2;

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3),
  );
}

function scoreLesson(item: MemoryItem, promptTokens: Set<string>, promptText: string): number {
  const entryTokens = tokenize(item.text);
  let overlap = 0;
  for (const t of entryTokens) if (promptTokens.has(t)) overlap += 1;
  return overlap * 0.6 + semanticBonus(item.text, promptTokens, promptText);
}

/**
 * Returns the top relevant past lessons for this exact request, or an empty
 * array when nothing clears the relevance bar (most requests — this is a
 * targeted heads-up, not a dump of everything ever learned).
 */
export function findRelevantLessons(promptText: string): MemoryItem[] {
  try {
    const lessons = loadMemories().filter((m) => m.category === "lesson");
    if (lessons.length === 0) return [];
    const tokens = tokenize(promptText);
    if (tokens.size === 0) return [];
    return lessons
      .map((item) => ({ item, score: scoreLesson(item, tokens, promptText) }))
      .filter((s) => s.score >= RELEVANCE_THRESHOLD)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_SURFACED)
      .map((s) => s.item);
  } catch {
    return [];
  }
}

/** Short, visible heads-up block — empty string when nothing is relevant enough to surface. */
export function formatProactiveLessons(lessons: MemoryItem[]): string {
  if (lessons.length === 0) return "";
  const lines = lessons.map((l) => `- ${l.text}`);
  return `💡 Before I start — from what I've learned on past builds:\n${lines.join("\n")}`;
}
