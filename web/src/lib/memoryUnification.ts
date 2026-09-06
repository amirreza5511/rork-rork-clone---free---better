/**
 * Phase 6 (Persistent Project Memory 2.0), Sections 5-21 — Memory Unification.
 * Web mirror of expo/lib/memoryUnification.ts — identical logic, reusing the
 * SAME `projectMemory.ts` store (never a second, parallel memory system).
 *
 * Honest scope: this does NOT invent a new store. Every unified record below
 * is a thin, typed view over the already-real `MemoryEntry`/`ProjectMemory`.
 * Categories that previously lived in genuinely separate stores are folded
 * IN by writing a durable `MemoryEntry` here, not by replacing their own
 * existing, already-tested store outright (research memory, requirement
 * revision, goal ownership remain their own real, wired systems this module
 * reuses rather than rebuilds, per this whole plan's "reuse, never
 * duplicate" rule).
 */
import type { MemoryEntry, MemorySection, ProjectMemory } from "@/lib/projectMemory";
import { loadProjectMemory, saveProjectMemory } from "@/lib/projectMemory";

export type UnifiedMemoryCategory =
  | "project"
  | "conversation"
  | "build"
  | "research"
  | "agent"
  | "feedback"
  | "runtime"
  | "architecture"
  | "verification"
  | "deployment"
  | "preference"
  | "failure"
  | "fix"
  | "team"
  | "shared_runtime"
  | "episodic"
  | "semantic"
  | "procedural"
  | "code_change";

export interface UnifiedMemoryRecord {
  id: string;
  category: UnifiedMemoryCategory;
  text: string;
  /** 0..1 — how confident this record still reflects reality; 1 for a directly-observed fact. */
  confidence: number;
  /** What produced this record — a specialist role, a tool, a user statement, an automated detector. */
  source: string;
  timestamp: number;
}

function categoryToSection(category: UnifiedMemoryCategory): MemorySection {
  switch (category) {
    case "architecture":
    case "runtime":
    case "deployment":
      return "decisions";
    case "build":
    case "project":
    case "agent":
    case "conversation":
    case "preference":
      return "features";
    case "failure":
    case "verification":
      return "bugs";
    case "fix":
      return "features";
    case "feedback":
      return "constraints";
    case "research":
      return "purpose";
    case "team":
    case "shared_runtime":
      return "features";
    case "episodic":
      return "decisions";
    case "semantic":
      return "purpose";
    case "procedural":
      return "features";
    case "code_change":
      return "decisions";
    default:
      return "decisions";
  }
}

/**
 * The one canonical write path new unified-category memories should go
 * through — appends a real, durable MemoryEntry to the SAME store every
 * other memory in this project already lives in.
 */
export function recordUnifiedMemory(
  projectId: string,
  category: UnifiedMemoryCategory,
  text: string,
  source: string,
  confidence = 0.8,
): ProjectMemory {
  const memory = loadProjectMemory(projectId);
  const section = categoryToSection(category);
  const tagged = `[${category}/${source}/conf=${confidence.toFixed(2)}] ${text}`.trim();
  const now = Date.now();
  const entry: MemoryEntry = {
    id: `um_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    section,
    key: tagged.toLowerCase().slice(0, 60),
    text: tagged,
    locked: false,
    auto: true,
    createdAt: now,
    updatedAt: now,
  };
  const next: ProjectMemory = { ...memory, entries: [...memory.entries, entry] };
  saveProjectMemory(next);
  return next;
}

/**
 * Phase 6 Sections 5-21 migration, READ-side (User Preference Memory, Section
 * 5): mirrors expo's getCategoryRecords — the first category to have a real
 * dedicated read function over the unified layer, closing both the read AND
 * "zero legacy bypass" bar for this one category (it had no pre-existing
 * separate store to migrate away from).
 */
export function getCategoryRecords(memory: ProjectMemory, category: UnifiedMemoryCategory): UnifiedMemoryRecord[] {
  return memory.entries
    .map(parseUnifiedRecord)
    .filter((r): r is UnifiedMemoryRecord => r !== null && r.category === category)
    .sort((a, b) => b.timestamp - a.timestamp);
}

/** Parses a unified-tagged entry back into its structured form; returns null for an untagged legacy entry. */
export function parseUnifiedRecord(entry: MemoryEntry): UnifiedMemoryRecord | null {
  const match = entry.text.match(/^\[(\w+)\/([^/]*)\/conf=([0-9.]+)\]\s*(.*)$/s);
  if (!match) return null;
  const [, category, source, confidenceStr, text] = match;
  return {
    id: entry.id,
    category: category as UnifiedMemoryCategory,
    text,
    confidence: Number(confidenceStr) || 0,
    source,
    timestamp: entry.createdAt,
  };
}

/**
 * Section 29 (Memory Compression), bounded to this unified layer: caps how
 * many unified records of the SAME category are kept, keeping the most
 * recent + highest-confidence ones.
 */
export function compressUnifiedRecords(records: UnifiedMemoryRecord[], maxPerCategory = 20): UnifiedMemoryRecord[] {
  const byCategory = new Map<UnifiedMemoryCategory, UnifiedMemoryRecord[]>();
  for (const r of records) {
    const list = byCategory.get(r.category) ?? [];
    list.push(r);
    byCategory.set(r.category, list);
  }
  const kept: UnifiedMemoryRecord[] = [];
  for (const list of byCategory.values()) {
    kept.push(
      ...list
        .sort((a, b) => b.confidence - a.confidence || b.timestamp - a.timestamp)
        .slice(0, maxPerCategory),
    );
  }
  return kept;
}
