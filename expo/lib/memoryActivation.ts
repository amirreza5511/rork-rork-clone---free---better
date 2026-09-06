/**
 * Phase 6 (Persistent Project Memory 2.0) — first pass, built directly against
 * the user's explicit mandate: "Memory must never become passive storage.
 * Memory must actively influence planning, research, agent collaboration,
 * verification, architecture decisions, UX evaluation, and future
 * conversations. Every recalled memory must be revalidated before reuse, and
 * obsolete memories must be revised or retired instead of being treated as
 * permanent truth."
 *
 * This module is the real, checkable mechanism for that mandate over the
 * ALREADY-REAL memory store (`buildMemory.ts`) — it does not invent a second
 * memory system. Two things happen every time memory is recalled for a turn:
 *
 * 1. REVALIDATION — `revalidateRecalledMemory` checks each recalled entry
 *    against the CURRENT conversation before it is trusted: does a LATER
 *    entry (or the user's live message) supersede it? An entry a later entry
 *    explicitly overrides/retracts is never silently kept as if still true.
 * 2. ACTIVE INFLUENCE — `buildActiveMemoryDirective` turns the surviving,
 *    revalidated entries into an explicit instruction that memory must
 *    actively shape THIS turn's planning, research approach, architecture
 *    decisions, verification checks, and UX judgment — not just sit in the
 *    prompt as inert background text.
 *
 * Honest scope note: "revalidation" here is real text-level reconciliation
 * (does a later entry/override contradict an earlier one), not a claim of
 * re-running the original verification that produced the memory in the
 * first place — that would require re-executing the whole build, which is
 * out of scope for a per-turn memory recall step.
 */
import type { MemoryEntry } from "@/lib/buildMemory";

export interface MemoryReconciliation {
  /** Entries that survived revalidation and remain trustworthy for this turn. */
  active: MemoryEntry[];
  /** Entries a later entry (or this turn's message) has superseded/retired. */
  retired: { entry: MemoryEntry; reason: string }[];
}

const OVERRIDE_MARKERS = /\b(actually|instead|no longer|not anymore|scratch that|forget (that|what i said)|correction|to correct|superseded|that'?s? (wrong|outdated|no longer true)|change of plan|reversing|undo(ing)? that)\b/i;

function keyTerms(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3)
  );
}

function overlaps(a: Set<string>, b: Set<string>, min = 2): boolean {
  let count = 0;
  for (const w of a) {
    if (b.has(w)) count++;
    if (count >= min) return true;
  }
  return false;
}

/**
 * Revalidates a set of RECALLED entries against the full memory timeline and
 * the user's live message. An earlier entry is retired (not silently reused)
 * when a LATER entry in the same project shares enough concrete terms AND
 * contains explicit override/correction language, or when the user's current
 * message itself directly retracts it in the same way.
 */
export function revalidateRecalledMemory(recalled: MemoryEntry[], allEntries: MemoryEntry[], liveUserText: string): MemoryReconciliation {
  const active: MemoryEntry[] = [];
  const retired: { entry: MemoryEntry; reason: string }[] = [];
  const liveTerms = keyTerms(liveUserText);
  const liveIsOverride = OVERRIDE_MARKERS.test(liveUserText);

  for (const entry of recalled) {
    const terms = keyTerms(entry.text);
    // Rejected entries are already an explicit, permanent "don't re-suggest"
    // signal — always kept active, never subject to override here.
    if (entry.section === "rejected") {
      active.push(entry);
      continue;
    }
    let supersededBy: string | null = null;
    for (const later of allEntries) {
      if (later.id === entry.id || later.createdAt <= entry.createdAt) continue;
      if (!OVERRIDE_MARKERS.test(later.text)) continue;
      if (overlaps(keyTerms(later.text), terms)) {
        supersededBy = later.text;
        break;
      }
    }
    if (supersededBy) {
      retired.push({ entry, reason: `superseded by a later note: "${supersededBy.slice(0, 140)}"` });
      continue;
    }
    if (liveIsOverride && overlaps(liveTerms, terms)) {
      retired.push({ entry, reason: "the current message directly retracts/changes this — treated as obsolete, not reused" });
      continue;
    }
    active.push(entry);
  }
  return { active, retired };
}

/**
 * Turns the SURVIVING, revalidated entries into an explicit instruction that
 * memory must actively shape this turn's decisions across every named area —
 * not sit as inert background text the model may or may not consult.
 */
export function buildActiveMemoryDirective(reconciliation: MemoryReconciliation): string | null {
  const { active, retired } = reconciliation;
  if (active.length === 0 && retired.length === 0) return null;
  const lines: string[] = [];
  if (active.length > 0) {
    lines.push(
      `ACTIVE MEMORY (revalidated, currently trustworthy — you MUST let this genuinely shape your decisions this turn, not just read past it): ` +
        `use these facts to inform planning (don't re-plan around something already decided), research (don't re-research something already established), ` +
        `agent collaboration (don't assign work that contradicts a remembered decision), architecture (don't re-propose a structure already rejected), ` +
        `verification (check against what was previously proven to work or fail), and UX judgment (respect previously stated user preferences).`
    );
  }
  if (retired.length > 0) {
    const retiredLines = retired.map((r) => `- RETIRED (do NOT treat as current truth): "${r.entry.text.slice(0, 140)}" — ${r.reason}`).join("\n");
    lines.push(`OBSOLETE MEMORY DETECTED THIS TURN:\n${retiredLines}`);
  }
  return lines.join("\n");
}
