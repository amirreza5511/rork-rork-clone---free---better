/**
 * Phase 6 (Persistent Project Memory 2.0) — first pass, web mirror of
 * expo/lib/memoryActivation.ts. See that file's header for the full
 * rationale — this is the real mechanism behind the user's mandate that
 * memory must never be passive storage: recalled entries are revalidated
 * before reuse, and obsolete ones are surfaced for retirement rather than
 * silently treated as permanent truth.
 */
import type { MemoryEntry } from "@/lib/projectMemory";

export interface MemoryReconciliation {
  active: MemoryEntry[];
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

export function revalidateRecalledMemory(recalled: MemoryEntry[], allEntries: MemoryEntry[], liveUserText: string): MemoryReconciliation {
  const active: MemoryEntry[] = [];
  const retired: { entry: MemoryEntry; reason: string }[] = [];
  const liveTerms = keyTerms(liveUserText);
  const liveIsOverride = OVERRIDE_MARKERS.test(liveUserText);

  for (const entry of recalled) {
    const terms = keyTerms(entry.text);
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
