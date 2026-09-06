/**
 * Phase 10 (mobile mirror) — meaning-based memory matching, layered ON TOP of
 * the existing keyword-overlap scoring in buildMemory.ts (untouched, still
 * runs first). Adds two zero-AI-call signals so paraphrased or related facts
 * aren't missed just because they share no literal word with the prompt:
 *
 *  1. Synonym/concept groups — small curated clusters of words that mean the
 *     same thing in an app-building context (e.g. "login"/"signin"/"auth").
 *  2. Character-trigram similarity — catches near-misses (typos, different
 *     wording of the same idea) that plain word overlap can't see.
 *
 * Deterministic, local, no network/AI call. Additive bonus only, never a
 * replacement for the existing overlap score.
 */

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

function trigrams(s: string): Set<string> {
  const clean = s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const grams = new Set<string>();
  if (clean.length < 3) {
    if (clean.length > 0) grams.add(clean);
    return grams;
  }
  for (let i = 0; i <= clean.length - 3; i++) grams.add(clean.slice(i, i + 3));
  return grams;
}

/** Jaccard similarity over character trigrams. 0..1. */
export function trigramSimilarity(a: string, b: string): number {
  const ta = trigrams(a);
  const tb = trigrams(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const g of ta) if (tb.has(g)) intersection++;
  const union = ta.size + tb.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Meaning-based bonus score (0..~2) beyond literal word overlap. */
export function semanticBonus(entryText: string, promptTokens: Set<string>, promptText: string): number {
  const expanded = expandWithConcepts(promptTokens);
  const entryWords = entryText.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  let conceptHits = 0;
  for (const w of entryWords) {
    if (expanded.has(w) && !promptTokens.has(w)) conceptHits += 1;
  }
  const conceptScore = Math.min(conceptHits, 3) * 0.4;
  const phraseSim = trigramSimilarity(entryText, promptText);
  const phraseScore = phraseSim > 0.25 ? phraseSim : 0;
  return conceptScore + phraseScore;
}
