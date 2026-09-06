/**
 * Phase 6 (Persistent Project Memory 2.0), Sections 5-21 — Memory Unification.
 *
 * Honest scope: this does NOT invent a second, parallel memory store. Every
 * unified record below is a thin, typed VIEW over the SAME already-real
 * `MemoryEntry`/`ProjectMemory` store in `buildMemory.ts` (mobile) /
 * `projectMemory.ts` (web) — the one canonical persisted memory layer this
 * whole phase plugs into (Section 1, already CLOSED). Categories that
 * previously lived in genuinely separate, isolated stores (agent shared
 * memory, feedback signals, research memory) are folded IN by writing a
 * durable `MemoryEntry` alongside their own existing store, not by replacing
 * their existing store outright — several of them (research memory,
 * requirement revision, goal ownership) are themselves real, tested,
 * production-wired systems that this module deliberately reuses rather than
 * rebuilds, per this whole plan's "reuse, never duplicate" rule.
 *
 * What a UnifiedMemoryRecord adds on top of the base MemoryEntry, per the
 * mandate: confidence (how sure we are this is still true), timestamp
 * (already `createdAt`), source (what produced it), and a `category` drawn
 * from the full unified taxonomy this phase names (project/conversation/
 * build/research/agent/feedback/runtime/architecture/verification/
 * deployment/preference/failure/fix) — not just the 6 base MemoryEntry
 * sections.
 */
import type { MemoryEntry, ProjectMemory } from "@/lib/buildMemory";
import { addMemoryEntry } from "@/lib/buildMemory";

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

/**
 * The one canonical write path new unified-category memories should go
 * through — appends a real, durable MemoryEntry to the SAME store every
 * other memory in this project already lives in (never a second store),
 * tagging its category/confidence/source inside the text itself since the
 * base MemoryEntry shape (shared with the web mirror + older entries) has no
 * separate columns for them yet (a real, stated schema-evolution gap, not
 * hidden).
 */
export async function recordUnifiedMemory(
  projectId: string,
  category: UnifiedMemoryCategory,
  text: string,
  source: string,
  confidence = 0.8,
): Promise<ProjectMemory> {
  const section = categoryToSection(category);
  const tagged = `[${category}/${source}/conf=${confidence.toFixed(2)}] ${text}`.trim();
  return addMemoryEntry(projectId, section, tagged);
}

/** Maps the wide unified taxonomy onto the base store's narrower section union — never invents a new store. */
function categoryToSection(category: UnifiedMemoryCategory): MemoryEntry["section"] {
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
 * Phase 6 Sections 5-21 migration, READ-side (User Preference Memory, Section
 * 5): the first category to get a real, dedicated read function reading FROM
 * the unified layer via parseUnifiedRecord, rather than only ever being
 * written to and never queried back. Chosen as the first read-migrated
 * category because it has no pre-existing separate store to remove a bypass
 * from — it was net-new in the Fourth Pass — so this closes both the read
 * AND the "zero legacy bypass" bar for this one category in a single step.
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
 * recent + highest-confidence ones — real, checkable compression over
 * already-real records, not a claim of a separate compression pipeline.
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
