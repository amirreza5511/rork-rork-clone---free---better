/**
 * Long-term memory + self-improvement learning log.
 * Memories are short preference/lesson facts injected into every build.
 * Learning log records every self-update the AI makes, with one-tap undo.
 */

const MEMORY_KEY = "aun.memory.v1";
const LOG_KEY = "aun.learninglog.v1";
const MAX_MEMORIES = 60;
const MAX_LOG = 100;

/** Phase 11 — a memory not reconfirmed in this long is flagged stale (configurable). */
export const STALE_THRESHOLD_MS = 21 * 24 * 60 * 60 * 1000;

export type MemoryCategory = "style" | "preference" | "lesson" | "fact";

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  text: string;
  /** true when the AI added it itself (vs user-written) */
  auto: boolean;
  createdAt: number;
  /** last time this fact was reconfirmed relevant (defaults to createdAt) */
  lastConfirmedAt: number;
  /** archived items are kept (never silently deleted) but excluded from prompts */
  archived: boolean;
}

/** True when a memory hasn't been reconfirmed within the threshold. Archived items are never "stale" — they're already parked. */
export function isMemoryStale(item: MemoryItem, thresholdMs: number = STALE_THRESHOLD_MS, now: number = Date.now()): boolean {
  if (item.archived) return false;
  return now - item.lastConfirmedAt > thresholdMs;
}

/** Normalizes items loaded from older storage shapes that lack the new fields. */
function normalize(items: MemoryItem[]): MemoryItem[] {
  return items.map((m) => ({
    ...m,
    lastConfirmedAt: typeof m.lastConfirmedAt === "number" ? m.lastConfirmedAt : m.createdAt,
    archived: typeof m.archived === "boolean" ? m.archived : false,
  }));
}

export interface LearningLogEntry {
  id: string;
  /** What the AI did to itself */
  summary: string;
  /** Memory ids added by this entry (for undo) */
  addedMemoryIds: string[];
  projectName: string;
  createdAt: number;
  undone: boolean;
}

export function loadMemories(): MemoryItem[] {
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    return raw ? normalize(JSON.parse(raw) as MemoryItem[]) : [];
  } catch {
    return [];
  }
}

export function saveMemories(items: MemoryItem[]): void {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(items.slice(0, MAX_MEMORIES)));
  } catch (err) {
    console.error("[memory] persist failed", err);
  }
}

export function loadLog(): LearningLogEntry[] {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    return raw ? (JSON.parse(raw) as LearningLogEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveLog(entries: LearningLogEntry[]): void {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(entries.slice(0, MAX_LOG)));
  } catch (err) {
    console.error("[memory] log persist failed", err);
  }
}

export function addMemory(category: MemoryCategory, text: string, auto: boolean): MemoryItem {
  const now = Date.now();
  const item: MemoryItem = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category,
    text: text.trim(),
    auto,
    createdAt: now,
    lastConfirmedAt: now,
    archived: false,
  };
  saveMemories([item, ...loadMemories()]);
  return item;
}

export function deleteMemory(id: string): void {
  saveMemories(loadMemories().filter((m) => m.id !== id));
}

/** Editing counts as reconfirming — the user just verified the text is current. */
export function updateMemory(id: string, text: string): void {
  saveMemories(loadMemories().map((m) => (m.id === id ? { ...m, text: text.trim(), lastConfirmedAt: Date.now() } : m)));
}

/** User explicitly confirms a stale memory is still true, without changing its text. */
export function confirmMemory(id: string): void {
  saveMemories(loadMemories().map((m) => (m.id === id ? { ...m, lastConfirmedAt: Date.now() } : m)));
}

/** Archives (never deletes) a stale memory the user doesn't want to confirm right now. Reversible. */
export function setMemoryArchived(id: string, archived: boolean): void {
  saveMemories(loadMemories().map((m) => (m.id === id ? { ...m, archived } : m)));
}

/** Records a self-update: adds memories + a log entry pointing at them. */
export function recordLearning(
  summary: string,
  newMemories: { category: MemoryCategory; text: string }[],
  projectName: string,
): void {
  const existing = loadMemories();
  const existingTexts = new Set(existing.map((m) => m.text.toLowerCase()));
  const added: MemoryItem[] = [];
  for (const nm of newMemories) {
    const text = nm.text.trim();
    if (!text || existingTexts.has(text.toLowerCase())) continue;
    const now = Date.now();
    added.push({
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      category: nm.category,
      text,
      auto: true,
      createdAt: now,
      lastConfirmedAt: now,
      archived: false,
    });
  }
  if (added.length === 0) return;
  saveMemories([...added, ...existing]);
  const entry: LearningLogEntry = {
    id: `log-${Date.now()}`,
    summary,
    addedMemoryIds: added.map((m) => m.id),
    projectName,
    createdAt: Date.now(),
    undone: false,
  };
  saveLog([entry, ...loadLog()]);
}

/** Undoes one learning entry: removes the memories it added. */
export function undoLearning(entryId: string): void {
  const log = loadLog();
  const entry = log.find((e) => e.id === entryId);
  if (!entry || entry.undone) return;
  const ids = new Set(entry.addedMemoryIds);
  saveMemories(loadMemories().filter((m) => !ids.has(m.id)));
  saveLog(log.map((e) => (e.id === entryId ? { ...e, undone: true } : e)));
}

/**
 * Text block of all memories for injection into the system prompt.
 * Phase 11: archived items are excluded entirely; stale (unconfirmed) ones are
 * still included so nothing silently disappears, but explicitly tagged so the
 * AI never treats them as current high-confidence context unless reconfirmed.
 */
export function memoryPromptBlock(): string {
  const items = loadMemories().filter((m) => !m.archived);
  if (items.length === 0) return "";
  const now = Date.now();
  return items
    .map((m) => {
      const stale = isMemoryStale(m, STALE_THRESHOLD_MS, now);
      return `- [${m.category}]${stale ? " [UNCONFIRMED/STALE — do not treat as current fact, ask the user to reconfirm before relying on it]" : ""} ${m.text}`;
    })
    .join("\n");
}
