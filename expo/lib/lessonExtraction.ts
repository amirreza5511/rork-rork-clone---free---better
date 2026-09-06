/**
 * Phase 25 (mobile mirror) — turn real build/failure/correction evidence
 * into durable, user-level lessons. Zero added AI calls: assembled purely
 * from evidence already produced by selfDebug (Diagnosis/DebugRound) and
 * regressionCheck. De-duplicated by text before writing.
 */
import type { Diagnosis, DebugRound } from "@/lib/selfDebug";
import type { RegressionVerdict } from "@/lib/regressionCheck";
import { addUserMemory, loadUserMemories } from "@/lib/userMemory";
import { recordUnifiedMemory } from "@/lib/memoryUnification";

const MAX_LESSON_CHARS = 220;

function clip(text: string): string {
  return text.length > MAX_LESSON_CHARS ? `${text.slice(0, MAX_LESSON_CHARS)}…` : text;
}

async function alreadyKnown(text: string): Promise<boolean> {
  const norm = text.trim().toLowerCase();
  const existing = await loadUserMemories();
  return existing.some((m) => m.text.trim().toLowerCase() === norm);
}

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

export async function recordFixLesson(source: Diagnosis | DebugRound, projectId?: string): Promise<void> {
  const src = "targetFiles" in source ? fromRound(source) : fromDiagnosis(source);
  if (src.category === "unknown" || src.category === "environment-limit") return;
  if (src.filesInvolved.length === 0) return;
  const kinds = [...new Set(src.filesInvolved.map((p) => p.split(".").pop() ?? ""))].filter(Boolean);
  const text = clip(
    `A "${src.category}" failure${src.summary ? ` (${src.summary})` : ""} was fixed by editing ${kinds.length > 0 ? `${kinds.join("/")} file(s)` : "the affected file(s)"} — watch for this pattern early in similar builds.`,
  );
  if (await alreadyKnown(text)) return;
  await addUserMemory("lesson", text, true);
  // Phase 6 Sections 5-21 migration (Successful Fix Memory): when a projectId
  // is available, ALSO dual-write a durable unified record (category "fix")
  // into the SAME project memory store — preserves the existing user-level
  // lesson store unchanged, adds a project-scoped, confidence-tagged copy.
  if (projectId) await recordUnifiedMemory(projectId, "fix", text, "lessonExtraction.recordFixLesson", 0.85);
}

export async function recordRegressionLesson(source: Diagnosis | DebugRound, regression: RegressionVerdict, reverted: boolean): Promise<void> {
  if (!regression.isRegression) return;
  const src = "targetFiles" in source ? fromRound(source) : fromDiagnosis(source);
  const text = clip(
    `A "${src.category}" fix attempt made things worse and was ${reverted ? "auto-reverted" : "left in place after the safety limit"} — for this category, prefer the smallest possible edit and re-verify before moving on.`,
  );
  if (await alreadyKnown(text)) return;
  await addUserMemory("lesson", text, true);
}

/**
 * Phase 8 (Learn From Every Task, mobile mirror) — mirrors web's
 * recordPrereleaseFixLesson. Currently unused on mobile (the phone build
 * engine has no hidden-sandbox pre-release repair loop — only the
 * post-commit runtime-error self-debug flow above, which already records
 * lessons via recordFixLesson/recordRegressionLesson), but kept in parity so
 * adding that loop later doesn't also require inventing this again.
 */
export async function recordPrereleaseFixLesson(problems: string[], repairs: number): Promise<void> {
  if (repairs === 0 || problems.length === 0) return;
  const kinds = [...new Set(problems.map((p) => (p.match(/\b(cdn|import|undefined|syntax|network|timeout|render)\b/i)?.[0] ?? "").toLowerCase()).filter(Boolean))];
  const text = clip(
    `A pre-release check failure${kinds.length > 0 ? ` (${kinds.join("/")})` : ""} needed ${repairs} silent repair round(s) before passing — watch for this pattern early: ${problems[0]}`,
  );
  if (await alreadyKnown(text)) return;
  await addUserMemory("lesson", text, true);
}
