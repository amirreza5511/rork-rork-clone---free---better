/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 23/24/25 — Research
 * Memory / Incremental Research / Cached Research.
 *
 * Before this file, the exact same research question could be re-fetched
 * from scratch on every call, even within the same project, minutes apart.
 * This module durably remembers a research query + its result summary per
 * project (AsyncStorage), with a real expiry window, so a repeat/similar
 * question can be honestly flagged as "already researched recently" instead
 * of silently re-spending a tool call — the caller still decides whether to
 * skip or re-verify; this module only supplies the real prior-art signal.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { recordUnifiedMemory } from "@/lib/memoryUnification";

export interface ResearchMemoryEntry {
  query: string;
  summary: string;
  at: number;
}

const KEY_PREFIX = "aun2_research_memory_";
const MAX_ENTRIES = 50;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

function normalizeQuery(query: string): string {
  return query.toLowerCase().trim().replace(/\s+/g, " ");
}

async function loadEntries(projectId: string): Promise<ResearchMemoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(`${KEY_PREFIX}${projectId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Finds a still-valid (not expired) prior research entry for a similar query, if any. */
export async function findPriorResearch(projectId: string, query: string, ttlMs = DEFAULT_TTL_MS): Promise<ResearchMemoryEntry | null> {
  const nq = normalizeQuery(query);
  const entries = await loadEntries(projectId);
  const now = Date.now();
  const match = entries.find((e) => normalizeQuery(e.query) === nq && now - e.at < ttlMs);
  return match ?? null;
}

/** Records a real research result for future reuse/dedup. Caps history at MAX_ENTRIES (oldest dropped). */
export async function recordResearch(projectId: string, query: string, summary: string): Promise<void> {
  // Phase 6 Sections 5-21 migration (Research Memory): dual-write during
  // migration — the original TTL-keyed AsyncStorage entry below stays
  // completely unchanged (its expiry/dedupe semantics are load-bearing for
  // findPriorResearch and must not be touched), and a parallel unified
  // record (category "research") is ALSO written into the SAME project
  // memory store recordUnifiedMemory already targets.
  void recordUnifiedMemory(projectId, "research", `${query.trim().slice(0, 120)} — ${summary.slice(0, 300)}`, "researchMemory.recordResearch", 0.75);
  try {
    const entries = await loadEntries(projectId);
    entries.push({ query, summary: summary.slice(0, 500), at: Date.now() });
    const trimmed = entries.slice(-MAX_ENTRIES);
    await AsyncStorage.setItem(`${KEY_PREFIX}${projectId}`, JSON.stringify(trimmed));
  } catch {
    // best-effort — a failed memory write must never break the research call itself
  }
}

export function formatPriorResearchNote(entry: ResearchMemoryEntry | null): string {
  if (!entry) return "";
  const ageMin = Math.round((Date.now() - entry.at) / 60000);
  return `[note: this project already researched a similar question ${ageMin}m ago — reusing that context alongside this fresh result]`;
}
