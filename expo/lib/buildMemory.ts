import AsyncStorage from "@react-native-async-storage/async-storage";
import { semanticBonus } from "@/lib/semanticMatch";
import { detectNegativeFeedback, detectRequirementOverride, buildInvalidationNote, buildRequirementOverrideNote } from "@/lib/feedbackSignals";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { redactSensitiveMemoryText, checkMemoryPermission, recordMemoryAuditEntry } from "@/lib/memoryGovernance";

/**
 * Phone-side project memory — same shape/semantics as the web studio's
 * projectMemory store (structured facts recorded per project), persisted to
 * AsyncStorage so it survives app restarts and is shared across every chat
 * for that project.
 */
export interface MemoryEntry {
  id: string;
  section: "decisions" | "features" | "bugs" | "constraints" | "purpose" | "rejected";
  text: string;
  createdAt: number;
}

/**
 * Phase 6, Section 27 (Memory Versioning) — mobile mirror of web's
 * MemoryVersion. A snapshot of `entries` taken BEFORE each change, so a
 * prior state can be inspected or rolled back to, with a full replacement
 * lineage (a rollback creates a NEW version, it never destroys history).
 */
export interface MemoryVersion {
  version: number;
  label: string;
  entries: MemoryEntry[];
  createdAt: number;
}

export interface ProjectMemory {
  projectId: string;
  version: number;
  entries: MemoryEntry[];
  /** Snapshots taken BEFORE each change, newest last, capped. */
  history: MemoryVersion[];
  updatedAt: number;
}

const MAX_HISTORY = 15;

const keyFor = (projectId: string): string => `aun.build.memory.${projectId}`;

/**
 * Concurrent async read-modify-write calls against the SAME project (e.g. two
 * dual-write categories firing off `addMemoryEntry` back to back without an
 * awaited gap between them) can otherwise interleave: both load the same
 * pre-write snapshot, and whichever save finishes last silently clobbers the
 * other's entry (a real lost-update bug, not a test artifact — found via a
 * concurrent-writes stress test, the same class of bug already fixed once in
 * runtimeCoordinator.ts). Every read-modify-write below now goes through this
 * tiny per-project queue so overlapping calls serialize instead of
 * interleaving, without blocking calls against DIFFERENT projects.
 */
const projectQueues = new Map<string, Promise<unknown>>();
function withProjectLock<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
  const prior = projectQueues.get(projectId) ?? Promise.resolve();
  const next = prior.then(fn, fn);
  projectQueues.set(projectId, next.catch(() => undefined));
  return next;
}

export async function loadMemory(projectId: string): Promise<ProjectMemory> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(projectId));
    if (!raw) return { projectId, version: 0, entries: [], history: [], updatedAt: 0 };
    const parsed = JSON.parse(raw) as ProjectMemory;
    return {
      projectId,
      version: parsed.version ?? 0,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      updatedAt: parsed.updatedAt ?? 0,
    };
  } catch (err) {
    console.log("[buildMemory] load failed", err);
    return { projectId, version: 0, entries: [], history: [], updatedAt: 0 };
  }
}

/**
 * Phase 6, Sections 29-34 (Memory Governance) — the ONE real save chokepoint
 * every write path (addMemoryEntry, rollbackMemoryTo, recordRejection,
 * recordFeedbackSignal) already funnels through, so wiring governance here
 * once covers every real production write, rather than repeating the same
 * checks at each caller. No memory write reaches AsyncStorage without first
 * passing a permission check and a redaction pass.
 */
export async function saveMemory(memory: ProjectMemory): Promise<void> {
  const permission = checkMemoryPermission("write", memory.projectId);
  if (!permission.allowed) {
    void recordMemoryAuditEntry(memory.projectId || "unknown", "permission_denied", permission.reason ?? "write denied");
    return;
  }
  let redactedAny = false;
  const safeEntries = memory.entries.map((e) => {
    const { text, redacted } = redactSensitiveMemoryText(e.text);
    if (redacted) redactedAny = true;
    return redacted ? { ...e, text } : e;
  });
  if (redactedAny) void recordMemoryAuditEntry(memory.projectId, "redaction", "sensitive text redacted before persisting");
  const safeMemory: ProjectMemory = { ...memory, entries: safeEntries };
  try {
    await AsyncStorage.setItem(keyFor(memory.projectId), JSON.stringify({ ...safeMemory, updatedAt: Date.now() }));
  } catch (err) {
    console.log("[buildMemory] save failed", err);
  }
}

/**
 * Phase 6, Section 27 (Memory Versioning) — snapshots the CURRENT entries
 * (before applying a change) into `history`, capped at MAX_HISTORY, and
 * bumps `version`. Called right before every real mutation below.
 */
function snapshot(current: ProjectMemory, label: string): ProjectMemory {
  const version: MemoryVersion = { version: current.version, label, entries: current.entries, createdAt: Date.now() };
  return { ...current, version: current.version + 1, history: [...current.history, version].slice(-MAX_HISTORY) };
}

export async function addMemoryEntry(projectId: string, section: MemoryEntry["section"], text: string): Promise<ProjectMemory> {
  return withProjectLock(projectId, async () => {
    const current = await loadMemory(projectId);
    const entry: MemoryEntry = { id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, section, text, createdAt: Date.now() };
    const snapped = snapshot(current, `Add ${section} entry`);
    const next: ProjectMemory = { ...snapped, entries: [...current.entries, entry] };
    await saveMemory(next);
    return next;
  });
}

/** Restores a prior version's entries as a NEW version — history is never destroyed, real rollback lineage. */
export async function rollbackMemoryTo(projectId: string, version: number): Promise<ProjectMemory> {
  return withProjectLock(projectId, async () => {
    const current = await loadMemory(projectId);
    const target = current.history.find((v) => v.version === version);
    if (!target) return current;
    const snapped = snapshot(current, `Rollback to v${version}`);
    const next: ProjectMemory = { ...snapped, entries: target.entries };
    await saveMemory(next);
    return next;
  });
}

/** Section 27 (Version Inspection) — read-only lookup of a specific past version's entries, or the full history list. */
export function inspectMemoryVersion(memory: ProjectMemory, version: number): MemoryVersion | null {
  return memory.history.find((v) => v.version === version) ?? null;
}

/**
 * Phase 5 (Long-Term Project Memory), mobile mirror of the web "rejected"
 * section — records something the user explicitly turned down so AUN never
 * re-suggests it in a later session. Idempotent on identical text.
 */
export async function recordRejection(projectId: string, text: string): Promise<ProjectMemory> {
  const trimmed = text.trim();
  if (!trimmed) return loadMemory(projectId);
  const current = await loadMemory(projectId);
  if (current.entries.some((e) => e.section === "rejected" && e.text.trim().toLowerCase() === trimmed.toLowerCase())) return current;
  return addMemoryEntry(projectId, "rejected", trimmed);
}

/**
 * Zero-AI-call heuristic (mirrors web/src/lib/projectMemory.ts) — a short,
 * clearly negative reply to the assistant's immediately preceding question/
 * suggestion is treated as an explicit rejection worth remembering.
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
 * Keyword-overlap relevance (cheap, local, no fabricated ranking) plus a
 * Phase 10 meaning-based bonus layered on top — catches paraphrased/related
 * facts that share no literal word with the prompt. Additive only, never
 * replaces the word-overlap score.
 */
export function relevantEntries(memory: ProjectMemory, prompt: string, max = 10): MemoryEntry[] {
  const words = new Set(prompt.toLowerCase().split(/[^a-z0-9\u0600-\u06FF]+/i).filter((w) => w.length > 2));
  const scored = memory.entries.map((e) => {
    const eWords = e.text.toLowerCase().split(/[^a-z0-9\u0600-\u06FF]+/i);
    const overlap = eWords.filter((w) => words.has(w)).length;
    const score = overlap + semanticBonus(e.text, words, prompt);
    return { e, score };
  });
  return scored
    .sort((a, b) => b.score - a.score || b.e.createdAt - a.e.createdAt)
    .slice(0, max)
    .map((s) => s.e)
    .filter((e, i, arr) => scored.find((s) => s.e.id === e.id)!.score > 0 || i < 3);
}

/**
 * Critical Reliability Sprint — Priority 1 (Intent & Conversation Stability)
 * + Priority 4 (Memory Reliability). Call with the user's latest raw text
 * BEFORE building a prompt from memory. If the user is telling us a prior
 * "fixed"/"done" claim was wrong, or is redirecting the requirement, this
 * durably records an honest correction entry so no future prompt built from
 * memory can silently keep treating the stale claim as true. Never throws.
 */
export async function recordFeedbackSignal(projectId: string, userText: string): Promise<"none" | "negative-feedback" | "requirement-override"> {
  try {
    if (detectNegativeFeedback(userText)) {
      // Phase 6 Sections 5-21 migration (Feedback + Failed Outcomes): dual-write
      // during migration — the original addMemoryEntry call stays (existing
      // behavior preserved) and a parallel unified record is written through
      // recordUnifiedMemory (category "failure") carrying real confidence/
      // source/timestamp, into the SAME store, never a second one.
      await addMemoryEntry(projectId, "bugs", buildInvalidationNote(userText));
      await recordUnifiedMemory(projectId, "failure", buildInvalidationNote(userText), "feedbackSignals.detectNegativeFeedback", 0.9);
      return "negative-feedback";
    }
    if (detectRequirementOverride(userText)) {
      await addMemoryEntry(projectId, "decisions", buildRequirementOverrideNote(userText));
      await recordUnifiedMemory(projectId, "feedback", buildRequirementOverrideNote(userText), "feedbackSignals.detectRequirementOverride", 0.85);
      return "requirement-override";
    }
    return "none";
  } catch (err) {
    console.log("[buildMemory] recordFeedbackSignal failed", err);
    return "none";
  }
}

export function memoryPromptBlock(entries: MemoryEntry[]): string {
  if (entries.length === 0) return "";
  // Phase 5 fix: "rejected" entries were rendered identically to every other
  // section ("[rejected] text") with no directive strength — nothing told the
  // model not to re-suggest it. Web's projectMemoryBlock already labels this
  // section explicitly; mirror that here instead of a bare tag.
  return entries
    .map((e) => (e.section === "rejected" ? `[REJECTED — do NOT re-suggest this] ${e.text}` : `[${e.section}] ${e.text}`))
    .join("\n");
}
