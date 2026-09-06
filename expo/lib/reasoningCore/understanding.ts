/**
 * AUN1 Phase 1 — Semantic Understanding Contract.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4, Phase 1.
 *
 * Deterministic fast-path classifier decides if a message is trivial (pure
 * chat/greeting/single-word command/style-only edit with no structural
 * ambiguity) — skips the model call entirely, source: "fast_path". Otherwise
 * one schema-constrained model call produces the full UnderstandingResult.
 * The existing regex signals in buildEngine.ts/effortBudget.ts are reused
 * here as fastSignals() input, never duplicated as a second, drifting copy.
 */
import type { AffectedPlatform, UnderstandingResult } from "./types";

// Persian text isn't matched by \b (JS regex word-boundary is ASCII-\w-only,
// so "\u0633\u0644\u0627\u0645" never gets a boundary transition) — handled as
// a separate whole-string/prefix check instead of folding it into the \b-anchored group.
const GREETING_RE = /^(hi|hey|hello|sup|yo|salam|thanks|thank you|ok|okay)\b/i;
const PERSIAN_GREETING_RE = /^(\u0633\u0644\u0627\u0645)(\s|$)/;
const AMBIGUOUS_ADJECTIVE_RE = /\b(better|nicer|improve|improved|nicer|cleaner|smarter|cooler|more modern|prettier|faster|more professional|more reliable)\b/i;
// Vague, no-concrete-target phrasing — distinct from AMBIGUOUS_ADJECTIVE_RE
// because these have no qualitative adjective at all, just an unscoped verb
// phrase with nothing concrete to act on (no screen/behavior/value named).
const VAGUE_UNSCOPED_RE = /\b(clean (this|it|things) up( a bit)?|do something about|fix the bug\b(?!\s+(on|in|when|at)\b)|feels off|polish everything)\b/i;
const PROHIBITION_HINT_RE = /\b(don'?t|do not|without touching|dast nazan|دست نزن|vali|but not|except)\b/i;
const DATABASE_HINT_RE = /\b(database|db\b|supabase|schema|migration)\b/i;

export interface FastSignals {
  isTrivialChat: boolean;
  isStyleOnlyEdit: boolean;
  isAmbiguous: boolean;
  hasProhibition: boolean;
  mentionsDatabase: boolean;
}

/** Reuses only the existing cheap regex signals — never a second classifier that could drift from buildEngine.ts's decideCapabilities. */
export function fastSignals(text: string): FastSignals {
  const t = text.trim().toLowerCase();
  const isTrivialChat = t.length === 0 || GREETING_RE.test(t) || PERSIAN_GREETING_RE.test(t);
  const isStyleOnlyEdit = /\b(text|label|color|colour|button text|copy)\b/i.test(t) && t.length < 140 && !AMBIGUOUS_ADJECTIVE_RE.test(t);
  const isAmbiguous = (AMBIGUOUS_ADJECTIVE_RE.test(t) || VAGUE_UNSCOPED_RE.test(t)) && !isStyleOnlyEdit;
  const hasProhibition = PROHIBITION_HINT_RE.test(t);
  const mentionsDatabase = DATABASE_HINT_RE.test(t);
  return { isTrivialChat, isStyleOnlyEdit, isAmbiguous, hasProhibition, mentionsDatabase };
}

const MAX_LIST_ITEMS = 8;

function capList(items: string[]): string[] {
  return items.slice(0, MAX_LIST_ITEMS);
}

/** Builds a degraded-but-honest UnderstandingResult from fast signals only — never claims confidence it hasn't earned. Used both for the true fast-path AND as the fallback when the model call fails twice. */
export function degradedUnderstanding(text: string, signals: FastSignals, capped: boolean): UnderstandingResult {
  const affectedPlatforms: AffectedPlatform[] = ["both"];
  const prohibitedChanges: string[] = signals.hasProhibition ? capList([text.trim()]) : [];
  return {
    normalizedRequest: text.trim(),
    primaryGoal: text.trim(),
    requestedDeliverables: signals.isTrivialChat ? [] : capList([text.trim()]),
    explicitConstraints: [],
    prohibitedChanges,
    affectedPlatforms,
    likelyProjectAreas: [],
    ambiguities: signals.isAmbiguous ? ["Request has no concrete, checkable definition of done (subjective adjective or unscoped verb phrase)."] : [],
    assumptions: [],
    requiresClarification: signals.isAmbiguous,
    clarificationQuestion: signals.isAmbiguous
      ? "Could you say specifically what should change? (e.g. which screen/behavior, and what \"better\" means here)"
      : null,
    semanticIntentConfidence: signals.isTrivialChat ? 0.95 : capped ? 0.4 : 0.6,
    source: "fast_path",
  };
}

/**
 * Structured-output prompt for the one model call non-trivial requests get.
 * Kept here (not in buildEngine.ts) so both platforms can share byte-identical
 * prompt-building logic — only the transport (chatOnce vs web equivalent)
 * differs per platform.
 */
export function buildUnderstandingPrompt(userText: string, conversationHint: string): string {
  return [
    "Extract a structured understanding of this app-development request. Respond with ONLY a JSON object (no prose, no markdown fences) matching exactly this shape:",
    '{"normalizedRequest": string, "primaryGoal": string, "requestedDeliverables": string[], "explicitConstraints": string[], "prohibitedChanges": string[], "affectedPlatforms": ("web"|"expo"|"both"|"backend")[], "likelyProjectAreas": string[], "ambiguities": string[], "assumptions": string[], "requiresClarification": boolean, "clarificationQuestion": string|null, "semanticIntentConfidence": number}',
    `Cap every array at ${MAX_LIST_ITEMS} items. If the user writes in Finglish/Persian, still extract in English. A phrase like "but don't touch the database" or "vali be database dast nazan" MUST become a prohibitedChanges entry, not a deliverable. If the request is genuinely ambiguous (a vague qualitative goal with no concrete target), set requiresClarification true and write exactly ONE targeted clarificationQuestion.`,
    conversationHint ? `Relevant recent context: ${conversationHint}` : "",
    `Request: "${userText}"`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Parses the model's JSON reply into a validated UnderstandingResult, or null if invalid/unparseable — caller retries once then falls back to degradedUnderstanding. */
export function parseUnderstandingReply(raw: string): UnderstandingResult | null {
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as Partial<UnderstandingResult>;
    if (typeof parsed.primaryGoal !== "string" || typeof parsed.normalizedRequest !== "string") return null;
    const affectedPlatforms = Array.isArray(parsed.affectedPlatforms) && parsed.affectedPlatforms.length > 0
      ? (parsed.affectedPlatforms.filter((p): p is AffectedPlatform => p === "web" || p === "expo" || p === "both" || p === "backend") as AffectedPlatform[])
      : (["both"] as AffectedPlatform[]);
    const conf = typeof parsed.semanticIntentConfidence === "number" && Number.isFinite(parsed.semanticIntentConfidence)
      ? Math.max(0, Math.min(1, parsed.semanticIntentConfidence))
      : 0.5;
    return {
      normalizedRequest: parsed.normalizedRequest,
      primaryGoal: parsed.primaryGoal,
      requestedDeliverables: capList(Array.isArray(parsed.requestedDeliverables) ? parsed.requestedDeliverables.filter((x): x is string => typeof x === "string") : []),
      explicitConstraints: capList(Array.isArray(parsed.explicitConstraints) ? parsed.explicitConstraints.filter((x): x is string => typeof x === "string") : []),
      prohibitedChanges: capList(Array.isArray(parsed.prohibitedChanges) ? parsed.prohibitedChanges.filter((x): x is string => typeof x === "string") : []),
      affectedPlatforms,
      likelyProjectAreas: capList(Array.isArray(parsed.likelyProjectAreas) ? parsed.likelyProjectAreas.filter((x): x is string => typeof x === "string") : []),
      ambiguities: capList(Array.isArray(parsed.ambiguities) ? parsed.ambiguities.filter((x): x is string => typeof x === "string") : []),
      assumptions: capList(Array.isArray(parsed.assumptions) ? parsed.assumptions.filter((x): x is string => typeof x === "string") : []),
      requiresClarification: parsed.requiresClarification === true,
      clarificationQuestion: typeof parsed.clarificationQuestion === "string" && parsed.clarificationQuestion.length > 0 ? parsed.clarificationQuestion : null,
      semanticIntentConfidence: conf,
      source: "model_extracted",
    };
  } catch {
    return null;
  }
}

export interface RunUnderstandingDeps {
  /** The single model-call transport this platform already uses (e.g. Expo's toolkit fetch, web's provider call). Called at most twice (1 try + 1 retry). */
  complete: (prompt: string) => Promise<string>;
}

/**
 * Phase 1 entry point. Deterministic fast-path first (0 model calls); one
 * model call otherwise, one retry on invalid output, then degrades honestly.
 */
export async function runUnderstanding(userText: string, conversationHint: string, deps: RunUnderstandingDeps): Promise<UnderstandingResult> {
  const signals = fastSignals(userText);
  if (signals.isTrivialChat || signals.isStyleOnlyEdit) {
    return degradedUnderstanding(userText, signals, false);
  }
  const prompt = buildUnderstandingPrompt(userText, conversationHint);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await deps.complete(prompt);
      const parsed = parseUnderstandingReply(raw);
      if (parsed) return parsed;
    } catch {
      // fall through to retry / degrade
    }
  }
  return degradedUnderstanding(userText, signals, true);
}
