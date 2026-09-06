/**
 * Phase 26 (mobile mirror) — proactively surface relevant past lessons
 * before the user asks. Zero added AI calls: pure relevance scoring over
 * memory already recorded (Phase 25), same signal as buildMemory.ts uses.
 * Never throws — a scoring failure just means no heads-up is shown.
 */
import type { UserMemoryItem } from "@/lib/userMemory";
import { loadUserMemories } from "@/lib/userMemory";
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

function scoreLesson(item: UserMemoryItem, promptTokens: Set<string>, promptText: string): number {
  const entryTokens = tokenize(item.text);
  let overlap = 0;
  for (const t of entryTokens) if (promptTokens.has(t)) overlap += 1;
  return overlap * 0.6 + semanticBonus(item.text, promptTokens, promptText);
}

export async function findRelevantLessons(promptText: string): Promise<UserMemoryItem[]> {
  try {
    const all = await loadUserMemories();
    const lessons = all.filter((m) => m.category === "lesson");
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

export function formatProactiveLessons(lessons: UserMemoryItem[]): string {
  if (lessons.length === 0) return "";
  const lines = lessons.map((l) => `- ${l.text}`);
  return `💡 Before I start — from what I've learned on past builds:\n${lines.join("\n")}`;
}
