/**
 * Phase 25 — turn real build/failure/correction evidence into durable,
 * user-level lessons instead of re-learning the same mistake every project.
 *
 * Zero added AI calls: every lesson text is assembled deterministically from
 * evidence already produced by Phase 4 (selfDebug.classifyFailure/DebugRound)
 * and Phase 16 (regressionCheck). De-duplicated against existing memory text
 * (case-insensitive) by the underlying addMemory() call, so repeats never
 * pile up duplicate entries.
 */
import type { Diagnosis, DebugRound } from "@/lib/selfDebug";
import type { RegressionVerdict } from "@/lib/regressionCheck";
import { addMemory, loadMemories } from "@/lib/memory";
import { recordUnifiedMemory } from "@/lib/memoryUnification";

const MAX_LESSON_CHARS = 220;

function clip(text: string): string {
  return text.length > MAX_LESSON_CHARS ? `${text.slice(0, MAX_LESSON_CHARS)}…` : text;
}

function alreadyKnown(text: string): boolean {
  const norm = text.trim().toLowerCase();
  return loadMemories().some((m) => m.text.trim().toLowerCase() === norm);
}

/** Common shape both a fresh Diagnosis and a past DebugRound can supply. */
interface LessonSource {
  category: string;
  filesInvolved: string[];
  summary?: string;
}

function fromRound(round: DebugRound): LessonSource {
  return { category: round.category, filesInvolved: round.targetFiles };
}

function fromDiagnosis(d: Diagnosis): LessonSource {
  return { category: d.category, filesInvolved: d.filesInvolved, summary: d.summary };
}

/**
 * A fix round that was verified "fixed" is a real, evidence-backed lesson:
 * this category of failure was actually resolved by touching these files.
 * Recorded so future projects get it right the first time instead of
 * repeating the same debug round.
 */
export function recordFixLesson(source: Diagnosis | DebugRound, projectId?: string): void {
  const src = "targetFiles" in source ? fromRound(source) : fromDiagnosis(source);
  if (src.category === "unknown" || src.category === "environment-limit") return;
  if (src.filesInvolved.length === 0) return;
  const kinds = [...new Set(src.filesInvolved.map((p) => p.split(".").pop() ?? ""))].filter(Boolean);
  const text = clip(
    `A "${src.category}" failure${src.summary ? ` (${src.summary})` : ""} was fixed by editing ${kinds.length > 0 ? `${kinds.join("/")} file(s)` : "the affected file(s)"} — watch for this pattern early in similar builds.`,
  );
  if (alreadyKnown(text)) return;
  addMemory("lesson", text, true);
  // Phase 6 Sections 5-21 migration (Successful Fix Memory): when a projectId
  // is available, ALSO dual-write a durable unified record (category "fix")
  // into the SAME project memory store — preserves the existing user-level
  // lesson store unchanged, adds a project-scoped, confidence-tagged copy.
  if (projectId) recordUnifiedMemory(projectId, "fix", text, "lessonExtraction.recordFixLesson", 0.85);
}

/**
 * A regression that had to be auto-reverted is a stronger signal: whatever
 * that change touched made things WORSE, not just "not fixed yet". Recorded
 * as a cautionary lesson so the same category of change gets extra care.
 */
export function recordRegressionLesson(source: Diagnosis | DebugRound, regression: RegressionVerdict, reverted: boolean): void {
  if (!regression.isRegression) return;
  const src = "targetFiles" in source ? fromRound(source) : fromDiagnosis(source);
  const text = clip(
    `A "${src.category}" fix attempt made things worse and was ${reverted ? "auto-reverted" : "left in place after the safety limit"} — for this category, prefer the smallest possible edit and re-verify before moving on.`,
  );
  if (alreadyKnown(text)) return;
  addMemory("lesson", text, true);
}

/**
 * Phase 8 (Learn From Every Task): the pre-release smoke-test repair loop
 * (Workspace.tsx's silent self-fix rounds) previously fed NOTHING into
 * long-term memory — only the separate selfDebug/runtime-error flow did.
 * This closes that gap: when the pre-release check needed a real repair
 * round to pass, the exact problem pattern is recorded as a lesson so
 * future builds get it right without needing another repair round.
 */
export function recordPrereleaseFixLesson(problems: string[], repairs: number): void {
  if (repairs === 0 || problems.length === 0) return;
  const kinds = [...new Set(problems.map((p) => (p.match(/\b(cdn|import|undefined|syntax|network|timeout|render)\b/i)?.[0] ?? "").toLowerCase()).filter(Boolean))];
  const text = clip(
    `A pre-release check failure${kinds.length > 0 ? ` (${kinds.join("/")})` : ""} needed ${repairs} silent repair round(s) before passing — watch for this pattern early: ${problems[0]}`,
  );
  if (alreadyKnown(text)) return;
  addMemory("lesson", text, true);
}
