/**
 * Phase 11 — user-level memory layer (phone mirror of web/src/lib/memory.ts).
 *
 * Layering recap:
 *  - session/conversation layer: conversationMemory.ts (per project, folded chat history)
 *  - project layer: buildMemory.ts (per project, facts/decisions/bugs about THIS app)
 *  - user layer (this file): global, keyed by device only — NEVER keyed by
 *    projectId, so a preference learned in one project correctly carries over
 *    to a different project, while project-specific facts never leak the
 *    other way. The user can view/edit/delete every entry.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "aun.user.memory.v1";
const MAX_ITEMS = 60;

/** Phase 11 — mirrors web/src/lib/memory.ts: a memory not reconfirmed this long is flagged stale. */
export const STALE_THRESHOLD_MS = 21 * 24 * 60 * 60 * 1000;

export type UserMemoryCategory = "style" | "preference" | "lesson" | "fact";

export interface UserMemoryItem {
  id: string;
  category: UserMemoryCategory;
  text: string;
  auto: boolean;
  createdAt: number;
  /** last time this fact was reconfirmed relevant (defaults to createdAt) */
  lastConfirmedAt: number;
  /** archived items are kept (never silently deleted) but excluded from prompts */
  archived: boolean;
}

/** True when a memory hasn't been reconfirmed within the threshold. Archived items are never "stale". */
export function isUserMemoryStale(item: UserMemoryItem, thresholdMs: number = STALE_THRESHOLD_MS, now: number = Date.now()): boolean {
  if (item.archived) return false;
  return now - item.lastConfirmedAt > thresholdMs;
}

function normalize(items: UserMemoryItem[]): UserMemoryItem[] {
  return items.map((m) => ({
    ...m,
    lastConfirmedAt: typeof m.lastConfirmedAt === "number" ? m.lastConfirmedAt : m.createdAt,
    archived: typeof m.archived === "boolean" ? m.archived : false,
  }));
}

export async function loadUserMemories(): Promise<UserMemoryItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as UserMemoryItem[];
    return Array.isArray(parsed) ? normalize(parsed) : [];
  } catch (err) {
    console.log("[userMemory] load failed", err);
    return [];
  }
}

export async function saveUserMemories(items: UserMemoryItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch (err) {
    console.log("[userMemory] persist failed", err);
  }
}

export async function addUserMemory(category: UserMemoryCategory, text: string, auto: boolean): Promise<UserMemoryItem> {
  const clean = text.trim();
  const existing = await loadUserMemories();
  const now = Date.now();
  const item: UserMemoryItem = {
    id: `umem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    category,
    text: clean,
    auto,
    createdAt: now,
    lastConfirmedAt: now,
    archived: false,
  };
  await saveUserMemories([item, ...existing]);
  return item;
}

export async function deleteUserMemory(id: string): Promise<void> {
  const existing = await loadUserMemories();
  await saveUserMemories(existing.filter((m) => m.id !== id));
}

/** Editing counts as reconfirming. */
export async function updateUserMemory(id: string, text: string): Promise<void> {
  const existing = await loadUserMemories();
  await saveUserMemories(existing.map((m) => (m.id === id ? { ...m, text: text.trim(), lastConfirmedAt: Date.now() } : m)));
}

/** User explicitly confirms a stale memory is still true, without changing its text. */
export async function confirmUserMemory(id: string): Promise<void> {
  const existing = await loadUserMemories();
  await saveUserMemories(existing.map((m) => (m.id === id ? { ...m, lastConfirmedAt: Date.now() } : m)));
}

/** Archives (never deletes) a stale memory the user doesn't want to confirm right now. Reversible. */
export async function setUserMemoryArchived(id: string, archived: boolean): Promise<void> {
  const existing = await loadUserMemories();
  await saveUserMemories(existing.map((m) => (m.id === id ? { ...m, archived } : m)));
}

/**
 * Text block of all user-level memories for prompt injection — applies across every project.
 * Phase 11: archived items are excluded; stale (unconfirmed) ones are tagged so the AI never
 * treats them as current high-confidence context unless reconfirmed.
 */
export function userMemoryPromptBlock(items: UserMemoryItem[]): string {
  const visible = items.filter((m) => !m.archived);
  if (visible.length === 0) return "";
  const now = Date.now();
  return visible
    .map((m) => {
      const stale = isUserMemoryStale(m, STALE_THRESHOLD_MS, now);
      return `- [${m.category}]${stale ? " [UNCONFIRMED/STALE — do not treat as current fact, ask the user to reconfirm before relying on it]" : ""} ${m.text}`;
    })
    .join("\n");
}
