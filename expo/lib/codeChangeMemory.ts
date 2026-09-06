/**
 * Phase 6, Section 10 — Code Change Memory.
 *
 * Honest scope: distinct from the "fix" (Successful Fix Memory) category —
 * that category only records a change AFTER its debug round proved
 * successful. This module records the plain, unconditional fact "file(s) X
 * changed, for reason Y" at the moment of a real commit, regardless of
 * whether that change later proves to be a successful fix, a rejected
 * attempt, or a plain feature build — plus what makes a code-change record
 * distinctly useful for future reasoning: which files were touched, why,
 * what the verification outcome was (if known yet), whether this change is
 * a rollback of an earlier one, and a plain-language note on why a future
 * request might care about it again.
 *
 * Reuses the SAME unified memory store as every other category (never a
 * second store) — a `code_change` record is a real `UnifiedMemoryRecord`
 * whose `text` carries a small embedded JSON payload for the structured
 * fields this section names, since the base tag format only carries a
 * plain string. `parseCodeChangeRecord` round-trips it back into a real
 * structured shape for a real reader to use.
 */
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import type { UnifiedMemoryRecord } from "@/lib/memoryUnification";
import type { ProjectMemory } from "@/lib/buildMemory";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";

export type CodeChangeVerificationOutcome = "unverified" | "passed" | "failed";

export interface CodeChangePayload {
  files: string[];
  reasoning: string;
  verificationOutcome: CodeChangeVerificationOutcome;
  /** id of an earlier code_change record this change reverts, if any. */
  rollbackOf?: string;
  /** why a future request might care about this again (e.g. "touches auth flow"). */
  futureRelevance?: string;
}

export interface CodeChangeRecord extends CodeChangePayload {
  id: string;
  timestamp: number;
  source: string;
  confidence: number;
}

/**
 * Records a real code-change event — the one real writer for this category.
 * Reuses `recordUnifiedMemory`'s existing store; never a second store.
 */
export async function recordCodeChange(
  projectId: string,
  payload: CodeChangePayload,
  source: string,
  confidence = 0.75,
): Promise<void> {
  const text = JSON.stringify(payload);
  await recordUnifiedMemory(projectId, "code_change", text, source, confidence);
}

/** Parses a `code_change` UnifiedMemoryRecord's embedded JSON payload back into a structured record; never throws. */
export function parseCodeChangeRecord(record: UnifiedMemoryRecord): CodeChangeRecord | null {
  if (record.category !== "code_change") return null;
  try {
    const payload = JSON.parse(record.text) as Partial<CodeChangePayload>;
    if (!Array.isArray(payload.files) || typeof payload.reasoning !== "string") return null;
    return {
      id: record.id,
      timestamp: record.timestamp,
      source: record.source,
      confidence: record.confidence,
      files: payload.files,
      reasoning: payload.reasoning,
      verificationOutcome: payload.verificationOutcome ?? "unverified",
      rollbackOf: payload.rollbackOf,
      futureRelevance: payload.futureRelevance,
    };
  } catch {
    return null;
  }
}

/** The one canonical read entry point for this category — real consumers should call this, not the raw dispatcher. */
export async function getCodeChangeHistory(memory: ProjectMemory, projectId: string): Promise<CodeChangeRecord[]> {
  const raw = await getCanonicalMemoryRecords(memory, projectId, "code_change");
  return raw.map(parseCodeChangeRecord).filter((r): r is CodeChangeRecord => r !== null);
}

/** Renders the code-change history into a compact, prompt-ready block; returns null when there's nothing to show. */
export function formatCodeChangeHistory(records: CodeChangeRecord[], max = 5): string | null {
  if (records.length === 0) return null;
  const lines = records.slice(0, max).map((r) => {
    const rollback = r.rollbackOf ? " (rollback)" : "";
    const outcome = r.verificationOutcome !== "unverified" ? ` [${r.verificationOutcome}]` : "";
    return `- ${r.files.join(", ")}${rollback}${outcome} — ${r.reasoning}`;
  });
  return `PAST CODE CHANGES (most recent first):\n${lines.join("\n")}`;
}
