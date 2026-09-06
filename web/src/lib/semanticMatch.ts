/**
 * Phase 10 — meaning-based memory matching, layered ON TOP of the existing
 * exact/stemmed word-overlap scoring in projectMemory.ts (that scoring is
 * untouched and still runs first). This module adds two zero-AI-call signals
 * so paraphrased or related facts aren't missed just because they don't share
 * a literal word with the prompt:
 *
 *  1. Synonym/concept groups — small curated clusters of words that mean the
 *     same thing in an app-building context (e.g. "login"/"signin"/"auth").
 *  2. Character-trigram similarity — catches near-misses (typos, different
 *     wording of the same idea) that plain word overlap can't see.
 *
 * Deterministic, local, no network/AI call — same cost discipline as Phases
 * 2/3/7/8/9. This is an ADDITIVE bonus on top of word-overlap score, never a
 * replacement, so locking/versioning/conflict behavior in projectMemory.ts is
 * completely unaffected.
 */

/** Curated concept clusters relevant to app-building conversations. Extend freely — order doesn't matter. */
const CONCEPT_GROUPS: string[][] = [
  ["login", "signin", "signup", "auth", "authentication", "account", "session"],
  ["logout", "signout"],
  ["payment", "pay", "checkout", "billing", "purchase", "subscription", "stripe", "revenuecat"],
  ["delete", "remove", "erase", "clear", "wipe"],
  ["color", "colour", "theme", "palette", "style", "styling", "design", "look"],
  ["dark", "night", "black"],
  ["light", "bright", "white"],
  ["fast", "speed", "quick", "performance", "slow", "lag", "laggy"],
  ["bug", "error", "issue", "problem", "crash", "broken", "fix"],
  ["database", "db", "storage", "persist", "persistence", "save", "backend", "supabase"],
  ["user", "users", "customer", "member", "profile"],
  ["notification", "notify", "alert", "reminder", "push"],
  ["search", "find", "lookup", "filter"],
  ["image", "photo", "picture", "avatar", "icon"],
  ["chat", "message", "messaging", "conversation"],
  ["game", "gameplay", "level", "score", "player"],
  ["map", "location", "gps", "geolocation"],
  ["voice", "audio", "sound", "speech", "tts"],
  ["video", "camera", "recording"],
  ["settings", "preferences", "config", "configuration", "options"],
  ["home", "main", "dashboard", "landing"],
  ["mobile", "phone", "app", "expo"],
  ["web", "website", "browser", "desktop", "site"],
];

const WORD_TO_GROUP = new Map<string, number>();
CONCEPT_GROUPS.forEach((group, i) => {
  for (const w of group) WORD_TO_GROUP.set(w, i);
});

/** Expands a token set with any concept-group siblings (e.g. "signin" pulls in "login", "auth"...). */
export function expandWithConcepts(tokens: Set<string>): Set<string> {
  const expanded = new Set(tokens);
  for (const t of tokens) {
    const groupId = WORD_TO_GROUP.get(t);
    if (groupId !== undefined) {
      for (const sibling of CONCEPT_GROUPS[groupId]) expanded.add(sibling);
    }
  }
  return expanded;
}

// Phase 21: memoize trigram sets by exact string — the same memory-entry text
// gets re-scored against every new prompt (every message), so without a cache
// this recomputes identical trigrams from scratch every single turn. Capped
// so it can't grow unbounded across a long session.
const trigramCache = new Map<string, Set<string>>();
const TRIGRAM_CACHE_LIMIT = 500;

function trigrams(s: string): Set<string> {
  const cached = trigramCache.get(s);
  if (cached) return cached;
  const clean = s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const grams = new Set<string>();
  if (clean.length < 3) {
    if (clean.length > 0) grams.add(clean);
  } else {
    for (let i = 0; i <= clean.length - 3; i++) grams.add(clean.slice(i, i + 3));
  }
  if (trigramCache.size >= TRIGRAM_CACHE_LIMIT) {
    const firstKey = trigramCache.keys().next().value;
    if (firstKey !== undefined) trigramCache.delete(firstKey);
  }
  trigramCache.set(s, grams);
  return grams;
}

/** Jaccard similarity over character trigrams — catches near-misses plain word overlap can't. 0..1. */
export function trigramSimilarity(a: string, b: string): number {
  const ta = trigrams(a);
  const tb = trigrams(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const g of ta) if (tb.has(g)) intersection++;
  const union = ta.size + tb.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Meaning-based bonus score (0..~2) for how related `entryText` is to
 * `promptTokens`/`promptText`, beyond literal word overlap: concept-group
 * matches plus whole-phrase trigram similarity for the best-matching word.
 */
export function semanticBonus(entryText: string, promptTokens: Set<string>, promptText: string): number {
  const expanded = expandWithConcepts(promptTokens);
  const entryWords = entryText.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  let conceptHits = 0;
  for (const w of entryWords) {
    if (expanded.has(w) && !promptTokens.has(w)) conceptHits += 1; // only count NEW matches from expansion
  }
  const conceptScore = Math.min(conceptHits, 3) * 0.4;

  // Whole-phrase fuzzy similarity — helps when the fact is a rephrasing of the prompt's intent.
  const phraseSim = trigramSimilarity(entryText, promptText);
  const phraseScore = phraseSim > 0.25 ? phraseSim : 0;

  return conceptScore + phraseScore;
}
