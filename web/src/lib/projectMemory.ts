/**
 * Project Persistent Memory v1 (Phase 2).
 *
 * Retrieval depth (entries/chars injected per prompt) is tunable via the live
 * Brain Config (Phase 6).
 *
 * Compact STRUCTURED memory per project — purpose, architecture, dependencies,
 * important files, services, completed features, pending work, bugs,
 * constraints, decisions, protected areas.
 *
 * Rules (pinned by projectMemory.test.ts):
 *  - Updated ONLY after a successful committed build — the gate lives next to
 *    every commitBuild call in Workspace; this module is pure + storage.
 *  - Deterministic extraction by default (no AI request); AI summarization is
 *    a manual button that feeds results through the SAME apply pipeline.
 *  - Every change snapshots a new memory version (rollback to any prior one).
 *  - Locked entries are NEVER silently overwritten — a contradicting fact
 *    becomes a pending conflict the user resolves explicitly.
 *  - Every auto entry carries source references (build id, prompt, files).
 *  - Injection is relevance-retrieved: never the whole memory.
 *
 * Storage: localStorage per project (in-memory fallback for tests/SSR).
 * Server persistence ships with Companion v3 (Phase 3) — this module is the
 * browser layer it will sync with.
 */

import { activeBrainConfig } from "./brainConfig";
import { semanticBonus } from "./semanticMatch";
import { detectNegativeFeedback, detectRequirementOverride, buildInvalidationNote, buildRequirementOverrideNote } from "./feedbackSignals";
import { revalidateRecalledMemory, buildActiveMemoryDirective } from "./memoryActivation";
import { recordUnifiedMemory } from "./memoryUnification";
import { redactSensitiveMemoryText, checkMemoryPermission, recordMemoryAuditEntry } from "./memoryGovernance";

export type MemorySection =
  | "purpose"
  | "architecture"
  | "dependencies"
  | "files"
  | "services"
  | "features"
  | "pending"
  | "bugs"
  | "constraints"
  | "decisions"
  | "protected"
  | "rejected";

export const MEMORY_SECTIONS: MemorySection[] = [
  "purpose",
  "architecture",
  "dependencies",
  "files",
  "services",
  "features",
  "pending",
  "bugs",
  "constraints",
  "decisions",
  "protected",
  "rejected",
];

export const SECTION_LABELS: Record<MemorySection, string> = {
  purpose: "Purpose",
  architecture: "Architecture",
  dependencies: "Dependencies",
  files: "Important files",
  services: "Services & APIs",
  features: "Completed features",
  pending: "Pending work",
  bugs: "Bugs (known/resolved)",
  constraints: "Constraints",
  decisions: "Decisions",
  protected: "Protected areas",
  rejected: "Explicitly rejected — do NOT re-suggest",
};

/** Sections that are ALWAYS injected (small + globally relevant). */
const ALWAYS_RELEVANT: MemorySection[] = ["purpose", "constraints", "protected", "rejected"];

export interface MemorySource {
  buildId: string;
  prompt: string;
  files: string[];
  at: number;
}

export interface MemoryEntry {
  id: string;
  section: MemorySection;
  /** Stable identity for dedupe/refresh (dep name, file path, normalized text) */
  key: string;
  text: string;
  locked: boolean;
  /** true = extracted/AI, false = written by the user */
  auto: boolean;
  source?: MemorySource;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryVersion {
  version: number;
  label: string;
  entries: MemoryEntry[];
  createdAt: number;
}

export interface MemoryConflict {
  id: string;
  entryId: string;
  section: MemorySection;
  existingText: string;
  incomingText: string;
  source: MemorySource;
}

export interface ProjectMemory {
  projectId: string;
  version: number;
  entries: MemoryEntry[];
  /** Snapshots taken BEFORE each change, newest last, capped. */
  history: MemoryVersion[];
  /** Contradictions with locked entries awaiting explicit user resolution. */
  conflicts: MemoryConflict[];
  updatedAt: number;
}

export interface MemoryFact {
  section: MemorySection;
  key: string;
  text: string;
}

const MAX_ENTRIES = 120;
const MAX_HISTORY = 15;
const MAX_TEXT = 240;
const KEY_PREFIX = "aun.projmem.v1.";

let idCounter = 0;
function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 160);
}

export function emptyProjectMemory(projectId: string): ProjectMemory {
  return { projectId, version: 0, entries: [], history: [], conflicts: [], updatedAt: Date.now() };
}

/* ------------------------------------------------------------------ */
/* Storage (localStorage + in-memory fallback, same pattern as jobs.ts) */
/* ------------------------------------------------------------------ */

const memoryFallback = new Map<string, string>();

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

function storageSet(key: string, value: string): void {
  memoryFallback.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    console.error("[projmem] persist failed (in-memory copy kept)", err);
  }
}

export function loadProjectMemory(projectId: string): ProjectMemory {
  const raw = storageGet(KEY_PREFIX + projectId);
  if (!raw) return emptyProjectMemory(projectId);
  try {
    const parsed = JSON.parse(raw) as ProjectMemory;
    if (!parsed || !Array.isArray(parsed.entries)) return emptyProjectMemory(projectId);
    return {
      ...emptyProjectMemory(projectId),
      ...parsed,
      entries: parsed.entries,
      history: Array.isArray(parsed.history) ? parsed.history : [],
      conflicts: Array.isArray(parsed.conflicts) ? parsed.conflicts : [],
    };
  } catch {
    return emptyProjectMemory(projectId);
  }
}

/**
 * Phase 6, Sections 29-34 (Memory Governance) — the ONE real save chokepoint
 * every write path (applyBuildFacts, addManualEntry, updateEntryText,
 * rollbackMemoryTo, recordRejection, recordFeedbackSignal, recordUnifiedMemory)
 * already funnels through, so wiring governance here once covers every real
 * production write on web, mirroring mobile's `saveMemory` wiring. No memory
 * write reaches localStorage without first passing a permission check and a
 * redaction pass.
 */
export function saveProjectMemory(memory: ProjectMemory): void {
  const permission = checkMemoryPermission("write", memory.projectId);
  if (!permission.allowed) {
    recordMemoryAuditEntry(memory.projectId || "unknown", "permission_denied", permission.reason ?? "write denied");
    return;
  }
  let redactedAny = false;
  const safeEntries = memory.entries.map((e) => {
    const { text, redacted } = redactSensitiveMemoryText(e.text);
    if (redacted) redactedAny = true;
    return redacted ? { ...e, text } : e;
  });
  if (redactedAny) recordMemoryAuditEntry(memory.projectId, "redaction", "sensitive text redacted before persisting");
  const safeMemory: ProjectMemory = { ...memory, entries: safeEntries };
  // Quota-safe: history snapshots are trimmed progressively; live entries are
  // never sacrificed (same philosophy as the projects store).
  for (let keep = MAX_HISTORY; keep >= 0; keep = keep === 0 ? -1 : Math.floor(keep / 2)) {
    const candidate = keep === MAX_HISTORY ? safeMemory : { ...safeMemory, history: safeMemory.history.slice(-keep) };
    const raw = JSON.stringify(candidate);
    memoryFallback.set(KEY_PREFIX + memory.projectId, raw);
    try {
      localStorage.setItem(KEY_PREFIX + memory.projectId, raw);
      return;
    } catch {
      if (keep === 0) console.error("[projmem] persist failed even without history");
    }
  }
}

/* ------------------------------------------------------ */
/* Deterministic extraction (no AI request, fully testable) */
/* ------------------------------------------------------ */

interface FileLike {
  path: string;
  content: string;
}

/** Hosts that are CDNs (dependencies), not app services. */
const CDN_HOSTS = new Set([
  "cdn.jsdelivr.net",
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "esm.sh",
  "cdn.tailwindcss.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn.skypack.dev",
  "ga.jspm.io",
]);

function libNameFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === "cdn.tailwindcss.com") return "tailwindcss";
    if (u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com") return "google-fonts";
    const path = u.pathname;
    let m = path.match(/\/npm\/(@?[^@/]+(?:\/[^@/]+)?)/); // jsdelivr
    if (!m) m = path.match(/^\/(@?[^@/]+(?:\/[^@/]+)?)@/); // unpkg/esm.sh pkg@version
    if (!m) m = path.match(/\/ajax\/libs\/([^/]+)\//); // cdnjs
    if (m) return m[1];
    if (CDN_HOSTS.has(u.hostname)) {
      const seg = path.split("/").filter(Boolean)[0];
      return seg ? seg.replace(/@.*$/, "") : u.hostname;
    }
    return null;
  } catch {
    return null;
  }
}

function hostFromUrl(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/**
 * Deterministic facts from ONE successful committed build.
 * No AI involved — regex/URL parsing only.
 */
export function extractBuildFacts(opts: {
  prompt: string;
  committedFiles: FileLike[];
  /** true when this build created the project's first real content */
  firstBuild: boolean;
}): MemoryFact[] {
  const facts: MemoryFact[] = [];
  const prompt = opts.prompt.replace(/\s+/g, " ").trim();

  if (opts.firstBuild && prompt) {
    facts.push({ section: "purpose", key: "purpose", text: prompt.slice(0, MAX_TEXT) });
  }
  if (prompt && !opts.firstBuild) {
    facts.push({ section: "features", key: normalizeKey(prompt), text: prompt.slice(0, MAX_TEXT) });
  }

  const deps = new Set<string>();
  const services = new Set<string>();
  for (const file of opts.committedFiles) {
    facts.push({ section: "files", key: file.path, text: file.path });
    const urlRe = /https?:\/\/[^\s"'`<>)]+/g;
    // dependency URLs come from script/link/import lines; service hosts from fetch calls
    for (const line of file.content.split("\n")) {
      const urls = line.match(urlRe) ?? [];
      const isDepLine = /<script[^>]*src=|<link[^>]*href=|\bimport\b.*from\s*["'`]|importmap/.test(line);
      const isFetchLine = /\bfetch\s*\(|axios|XMLHttpRequest|new\s+WebSocket|EventSource/.test(line);
      for (const url of urls) {
        const host = hostFromUrl(url);
        if (!host) continue;
        if (isDepLine || CDN_HOSTS.has(host)) {
          const lib = libNameFromUrl(url);
          if (lib) deps.add(lib);
        } else if (isFetchLine) {
          services.add(host);
        }
      }
    }
  }
  for (const dep of deps) facts.push({ section: "dependencies", key: dep, text: dep });
  for (const host of services) {
    facts.push({ section: "services", key: host, text: `Calls ${host}` });
  }
  return facts;
}

/* ------------------------------- */
/* Apply pipeline (versions, locks) */
/* ------------------------------- */

function snapshot(memory: ProjectMemory, label: string): ProjectMemory {
  const version: MemoryVersion = {
    version: memory.version,
    label,
    entries: memory.entries,
    createdAt: Date.now(),
  };
  return {
    ...memory,
    version: memory.version + 1,
    history: [...memory.history, version].slice(-MAX_HISTORY),
    updatedAt: Date.now(),
  };
}

export interface ApplyResult {
  memory: ProjectMemory;
  added: number;
  updated: number;
  conflicts: number;
}

/**
 * Applies facts to memory. Dedupe on (section, key); unlocked entries update
 * in place; LOCKED entries with contradicting text become pending conflicts —
 * the entry itself is never touched. No change → same object (no version churn).
 */
export function applyBuildFacts(
  memory: ProjectMemory,
  facts: MemoryFact[],
  source: { buildId: string; prompt: string; files: string[] },
  label?: string,
): ApplyResult {
  const src: MemorySource = { ...source, prompt: source.prompt.slice(0, 200), at: Date.now() };
  let entries = memory.entries;
  let conflicts = memory.conflicts;
  let added = 0;
  let updated = 0;
  let newConflicts = 0;

  for (const fact of facts) {
    const text = fact.text.trim().slice(0, MAX_TEXT);
    if (!text) continue;
    const key = fact.key || normalizeKey(text);
    const existing = entries.find((e) => e.section === fact.section && e.key === key);
    if (!existing) {
      // also dedupe on identical normalized text within the section
      const dupText = entries.find((e) => e.section === fact.section && normalizeKey(e.text) === normalizeKey(text));
      if (dupText) continue;
      entries = [
        ...entries,
        { id: makeId("me"), section: fact.section, key, text, locked: false, auto: true, source: src, createdAt: Date.now(), updatedAt: Date.now() },
      ];
      added += 1;
      continue;
    }
    if (normalizeKey(existing.text) === normalizeKey(text)) continue; // identical — nothing to do
    if (existing.locked) {
      const already = conflicts.some((c) => c.entryId === existing.id && normalizeKey(c.incomingText) === normalizeKey(text));
      if (!already) {
        conflicts = [
          ...conflicts,
          { id: makeId("mc"), entryId: existing.id, section: existing.section, existingText: existing.text, incomingText: text, source: src },
        ];
        newConflicts += 1;
      }
      continue;
    }
    entries = entries.map((e) => (e.id === existing.id ? { ...e, text, source: src, updatedAt: Date.now() } : e));
    updated += 1;
  }

  if (added === 0 && updated === 0 && newConflicts === 0) {
    return { memory, added, updated, conflicts: 0 };
  }
  const next = snapshot(memory, label ?? `Build ${source.buildId}: ${source.prompt.slice(0, 60)}`);
  return {
    memory: { ...next, entries: entries.slice(-MAX_ENTRIES), conflicts },
    added,
    updated,
    conflicts: newConflicts,
  };
}

/** Explicit user resolution of a locked-entry contradiction. */
export function resolveMemoryConflict(
  memory: ProjectMemory,
  conflictId: string,
  decision: "keep" | "overwrite",
): ProjectMemory {
  const conflict = memory.conflicts.find((c) => c.id === conflictId);
  if (!conflict) return memory;
  if (decision === "keep") {
    return { ...memory, conflicts: memory.conflicts.filter((c) => c.id !== conflictId), updatedAt: Date.now() };
  }
  const next = snapshot(memory, `Conflict resolved — overwrote locked "${conflict.existingText.slice(0, 40)}"`);
  return {
    ...next,
    entries: next.entries.map((e) =>
      e.id === conflict.entryId ? { ...e, text: conflict.incomingText, source: conflict.source, updatedAt: Date.now() } : e,
    ),
    conflicts: next.conflicts.filter((c) => c.id !== conflictId),
  };
}

/**
 * Phase 5 (Long-Term Project Memory) — records something the user explicitly
 * turned down (a suggestion, a framework/library choice, a naming idea, etc.)
 * so AUN never re-suggests it in a later session. Always locked: a rejection
 * is a hard boundary, not a fact that should silently drift on the next build.
 * Idempotent — re-recording the same rejection is a no-op, not a duplicate.
 */
export function recordRejection(memory: ProjectMemory, text: string): ProjectMemory {
  const trimmed = text.trim().slice(0, MAX_TEXT);
  if (!trimmed) return memory;
  const key = normalizeKey(trimmed);
  if (memory.entries.some((e) => e.section === "rejected" && e.key === key)) return memory;
  const next = snapshot(memory, "Recorded an explicit rejection");
  const entry: MemoryEntry = { id: makeId("me"), section: "rejected", key, text: trimmed, locked: true, auto: true, createdAt: Date.now(), updatedAt: Date.now() };
  return {
    ...next,
    entries: [...next.entries, entry].slice(-MAX_ENTRIES),
  };
}

/**
 * Zero-AI-call heuristic (same philosophy as Phase 3's request planner): a
 * short, clearly negative reply to the assistant's immediately preceding
 * question/suggestion is treated as an explicit rejection worth remembering.
 * Deliberately conservative — only fires when the assistant actually asked/
 * offered something and the user's reply is short and unambiguous, so normal
 * "no, don't delete that file" mid-instructions are NOT misread as rejecting
 * the whole idea of the app.
 */
const NEGATIVE_REPLY = /^(no|nah|nope|not now|no thanks|no thank you|skip( that| it)?|never ?mind|don'?t (do|add|use) (that|it)|not interested|leave it|forget it)\.?!?$/i;

export function detectRejectionSignal(userText: string, lastAssistantText: string | undefined): string | null {
  if (!lastAssistantText) return null;
  const reply = userText.trim();
  if (reply.length === 0 || reply.length > 40) return null;
  if (!NEGATIVE_REPLY.test(reply)) return null;
  const asked = /\?\s*$/.test(lastAssistantText.trim()) || /\b(want me to|should i|would you like|shall i|do you want)\b/i.test(lastAssistantText);
  if (!asked) return null;
  const suggestion = lastAssistantText.trim().split(/\n/).pop() ?? lastAssistantText;
  return `Declined: ${suggestion.trim().slice(0, 180)}`;
}

/**
 * Critical Reliability Sprint — Priority 1 (Intent & Conversation Stability)
 * + Priority 4 (Memory Reliability), web mirror of expo's buildMemory.ts
 * recordFeedbackSignal. Call with the user's latest raw text BEFORE building
 * a prompt from memory. If the user is telling us a prior "fixed"/"done"
 * claim was wrong, or is redirecting the requirement, this durably records
 * an honest, LOCKED correction entry (never silently overwritten later) so
 * no future prompt built from memory can keep treating the stale claim or
 * the old requirement as current.
 */
export function recordFeedbackSignal(memory: ProjectMemory, userText: string): { memory: ProjectMemory; signal: "none" | "negative-feedback" | "requirement-override" } {
  // Phase 6 Sections 5-21 migration (Feedback + Failed Outcomes): dual-write
  // during migration — the original locked entry stays (existing behavior
  // preserved) and a parallel unified record is ALSO written through
  // recordUnifiedMemory, into the SAME store, never a second one.
  if (detectNegativeFeedback(userText)) {
    const next = snapshot(memory, "Recorded a negative-feedback correction");
    const entry: MemoryEntry = { id: makeId("me"), section: "bugs", key: normalizeKey(buildInvalidationNote(userText)), text: buildInvalidationNote(userText), locked: true, auto: true, createdAt: Date.now(), updatedAt: Date.now() };
    const withEntry = { ...next, entries: [...next.entries, entry].slice(-MAX_ENTRIES) };
    saveProjectMemory(withEntry);
    const withUnified = recordUnifiedMemory(withEntry.projectId, "failure", buildInvalidationNote(userText), "feedbackSignals.detectNegativeFeedback", 0.9);
    return { memory: withUnified, signal: "negative-feedback" };
  }
  if (detectRequirementOverride(userText)) {
    const next = snapshot(memory, "Recorded a requirement override");
    const entry: MemoryEntry = { id: makeId("me"), section: "decisions", key: normalizeKey(buildRequirementOverrideNote(userText)), text: buildRequirementOverrideNote(userText), locked: true, auto: true, createdAt: Date.now(), updatedAt: Date.now() };
    const withEntry = { ...next, entries: [...next.entries, entry].slice(-MAX_ENTRIES) };
    saveProjectMemory(withEntry);
    const withUnified = recordUnifiedMemory(withEntry.projectId, "feedback", buildRequirementOverrideNote(userText), "feedbackSignals.detectRequirementOverride", 0.85);
    return { memory: withUnified, signal: "requirement-override" };
  }
  return { memory, signal: "none" };
}

/* --------------------------- */
/* Manual edits (panel actions) */
/* --------------------------- */

export function addManualEntry(memory: ProjectMemory, section: MemorySection, text: string): ProjectMemory {
  const trimmed = text.trim().slice(0, MAX_TEXT);
  if (!trimmed) return memory;
  if (memory.entries.some((e) => e.section === section && normalizeKey(e.text) === normalizeKey(trimmed))) return memory;
  const next = snapshot(memory, `Added ${section} entry`);
  return {
    ...next,
    entries: [
      ...next.entries,
      { id: makeId("me"), section, key: normalizeKey(trimmed), text: trimmed, locked: false, auto: false, createdAt: Date.now(), updatedAt: Date.now() },
    ].slice(-MAX_ENTRIES),
  };
}

export function updateEntryText(memory: ProjectMemory, entryId: string, text: string): ProjectMemory {
  const trimmed = text.trim().slice(0, MAX_TEXT);
  const entry = memory.entries.find((e) => e.id === entryId);
  if (!entry || !trimmed || entry.text === trimmed) return memory;
  const next = snapshot(memory, `Edited ${entry.section} entry`);
  return {
    ...next,
    entries: next.entries.map((e) => (e.id === entryId ? { ...e, text: trimmed, auto: false, updatedAt: Date.now() } : e)),
  };
}

export function toggleEntryLock(memory: ProjectMemory, entryId: string): ProjectMemory {
  const entry = memory.entries.find((e) => e.id === entryId);
  if (!entry) return memory;
  const next = snapshot(memory, `${entry.locked ? "Unlocked" : "Locked"} ${entry.section} entry`);
  return {
    ...next,
    entries: next.entries.map((e) => (e.id === entryId ? { ...e, locked: !e.locked, updatedAt: Date.now() } : e)),
  };
}

/** Deleting a LOCKED entry requires force=true (the panel asks first). */
export function removeEntry(memory: ProjectMemory, entryId: string, force = false): ProjectMemory {
  const entry = memory.entries.find((e) => e.id === entryId);
  if (!entry) return memory;
  if (entry.locked && !force) return memory;
  const next = snapshot(memory, `Deleted ${entry.section} entry`);
  return {
    ...next,
    entries: next.entries.filter((e) => e.id !== entryId),
    conflicts: next.conflicts.filter((c) => c.entryId !== entryId),
  };
}

/* -------------------- */
/* Versions & rollback   */
/* -------------------- */

/** Restores a prior version's entries as a NEW version — history is never destroyed. */
export function rollbackMemoryTo(memory: ProjectMemory, version: number): ProjectMemory {
  const target = memory.history.find((v) => v.version === version);
  if (!target) return memory;
  const next = snapshot(memory, `Rollback to v${version}`);
  return { ...next, entries: target.entries, conflicts: [] };
}

/* ------------------------------ */
/* Relevance retrieval + injection */
/* ------------------------------ */

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "with", "it", "is", "be",
  "add", "make", "build", "create", "please", "app", "page", "that", "this", "my", "me",
]);

/** Very light stemming so "payments"/"payment", "features"/"feature" etc. still match — not
 * linguistically perfect, but enough to close the most common singular/plural gap. */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && (word.endsWith("es") || word.endsWith("ed"))) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function promptTokens(prompt: string): Set<string> {
  const tokens = new Set<string>();
  for (const t of prompt.toLowerCase().split(/[^a-z0-9@/.-]+/)) {
    if (t.length < 3 || STOPWORDS.has(t)) continue;
    tokens.add(t);
    tokens.add(stem(t));
  }
  return tokens;
}

/**
 * Picks ONLY the relevant entries: always-relevant sections (purpose,
 * constraints, protected) plus the best token-overlap matches from the rest,
 * capped by count and characters. Never the whole memory.
 */
export function relevantMemoryEntries(memory: ProjectMemory, prompt: string, maxEntries = 14, maxChars = 1800): MemoryEntry[] {
  if (memory.entries.length === 0) return [];
  const tokens = promptTokens(prompt);
  const always = memory.entries.filter((e) => ALWAYS_RELEVANT.includes(e.section));
  const rest = memory.entries.filter((e) => !ALWAYS_RELEVANT.includes(e.section));
  const scored = rest
    .map((e) => {
      const raw = `${e.key} ${e.text}`.toLowerCase().split(/[^a-z0-9@/.-]+/);
      // sub-tokenize dotted/slashed names so "chart.js" matches the prompt word "chart"
      const words = new Set<string>();
      for (const w of raw) {
        words.add(w);
        words.add(stem(w));
        for (const part of w.split(/[./-]+/)) {
          words.add(part);
          words.add(stem(part));
        }
      }
      let score = 0;
      for (const w of words) if (w.length >= 3 && tokens.has(w)) score += 1;
      // Phase 10: meaning-based bonus (concept groups + fuzzy phrase similarity)
      // on top of exact/stemmed word overlap — surfaces paraphrased or related
      // facts that share no literal word with the prompt. Additive only; never
      // replaces or overrides the word-overlap score above.
      score += semanticBonus(`${e.key} ${e.text}`, tokens, prompt);
      if (e.locked) score += 0.5; // user-pinned entries win ties
      return { e, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || b.e.updatedAt - a.e.updatedAt);

  const picked: MemoryEntry[] = [...always];
  let chars = picked.reduce((n, e) => n + e.text.length, 0);
  for (const { e } of scored) {
    if (picked.length >= maxEntries || chars + e.text.length > maxChars) break;
    picked.push(e);
    chars += e.text.length;
  }
  return picked;
}

/** Formats entries for prompt injection, grouped by section, with source refs. */
export function projectMemoryBlock(entries: MemoryEntry[]): string {
  if (entries.length === 0) return "";
  const bySection = new Map<MemorySection, MemoryEntry[]>();
  for (const e of entries) {
    const list = bySection.get(e.section) ?? [];
    list.push(e);
    bySection.set(e.section, list);
  }
  const lines: string[] = [];
  for (const section of MEMORY_SECTIONS) {
    const list = bySection.get(section);
    if (!list || list.length === 0) continue;
    lines.push(`${SECTION_LABELS[section]}:`);
    for (const e of list) {
      lines.push(`- ${e.text}${e.locked ? " [LOCKED — never violate]" : ""}`);
    }
  }
  return lines.join("\n");
}

/**
 * One-call helper for build call sites: load → retrieve relevant → format.
 * Retrieval depth comes from the live Brain Config (Phase 6) — a promoted
 * candidate genuinely changes how much memory is injected.
 *
 * Phase 6 (Persistent Project Memory 2.0) mandate wiring: every recalled
 * entry is revalidated against the FULL project timeline (and the live
 * prompt itself) before it's allowed to reach the model — an entry a later
 * entry or the current message explicitly overrides is retired, not
 * silently reused, and the surviving entries carry an explicit
 * active-influence directive rather than sitting as passive background
 * text. This is the real web-side counterpart to expo/lib/buildEngine.ts's
 * memoryReconciliation wiring — same module, same behavior.
 */
export function relevantMemoryBlockFor(projectId: string, prompt: string): string {
  const cfg = activeBrainConfig();
  const memory = loadProjectMemory(projectId);
  const recalled = relevantMemoryEntries(memory, prompt, cfg.memoryMaxEntries, cfg.memoryMaxChars);
  const reconciliation = revalidateRecalledMemory(recalled, memory.entries, prompt);
  const block = projectMemoryBlock(reconciliation.active);
  const directive = buildActiveMemoryDirective(reconciliation);
  return directive ? `${block}\n\n${directive}` : block;
}
