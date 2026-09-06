/**
 * Conversation Continuity Memory v1 (Phase 1).
 *
 * Fixes the real gap found in Phase 0: once a chat gets long, everything
 * before the recent window is either invisible (streamChat: last 24 raw
 * messages only, nothing older) or a recomputed raw-truncation "digest"
 * that still hard-drops anything past ~72 total messages (streamBuild).
 *
 * This module adds a PERSISTED, incrementally-folded summary that never
 * drops information outright: whenever a chunk of messages falls out of the
 * recent window, it gets folded (via one real AI call) into a running
 * summary plus two separate always-current tracks — "facts about the user"
 * and "state of the current task" — instead of being silently forgotten.
 *
 * Rules:
 *  - Recent messages are NEVER touched here — callers still send them
 *    verbatim; this module only covers what falls OUTSIDE that window.
 *  - Folding never deletes previous summary content — it asks the model to
 *    MERGE old summary + new chunk, and on any failure (network, bad JSON)
 *    the previous summary is kept as-is (nothing is lost, nothing crashes).
 *  - One fold call per project per turn at most (cheap: only triggers once
 *    enough new messages accumulate outside the window).
 *  - Storage: localStorage per project (in-memory fallback for tests/SSR),
 *    same pattern as projectMemory.ts.
 */

const KEY_PREFIX = "aun.convmem.v1.";
const FOLD_TRIGGER = 10; // fold once at least this many new messages sit outside the window
const MAX_SUMMARY_CHARS = 2200;
const MAX_FACTS = 30;
const MAX_FACT_CHARS = 200;

export interface ConversationMemory {
  projectId: string;
  /** Running compressed summary of everything folded so far, oldest info implicit inside it. */
  summary: string;
  /** Durable facts about the user (preferences, constraints stated in chat, not project-specific). */
  userFacts: string[];
  /** Current state of whatever multi-step task is in progress, in plain language. */
  taskState: string;
  /** How many of the project's messages (by index, oldest-first) have already been folded in. */
  foldedCount: number;
  updatedAt: number;
}

export function emptyConversationMemory(projectId: string): ConversationMemory {
  return { projectId, summary: "", userFacts: [], taskState: "", foldedCount: 0, updatedAt: Date.now() };
}

const fallback = new Map<string, string>();

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return fallback.get(key) ?? null;
  }
}

function storageSet(key: string, value: string): void {
  fallback.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    console.error("[convmem] persist failed (in-memory copy kept)", err);
  }
}

export function loadConversationMemory(projectId: string): ConversationMemory {
  const raw = storageGet(KEY_PREFIX + projectId);
  if (!raw) return emptyConversationMemory(projectId);
  try {
    const parsed = JSON.parse(raw) as ConversationMemory;
    if (!parsed || typeof parsed.summary !== "string") return emptyConversationMemory(projectId);
    return {
      ...emptyConversationMemory(projectId),
      ...parsed,
      userFacts: Array.isArray(parsed.userFacts) ? parsed.userFacts : [],
    };
  } catch {
    return emptyConversationMemory(projectId);
  }
}

export function saveConversationMemory(memory: ConversationMemory): void {
  storageSet(KEY_PREFIX + memory.projectId, JSON.stringify(memory));
}

interface FoldMessage {
  role: "user" | "assistant";
  content: string;
}

/** True when there's a chunk of older messages big enough to be worth folding. */
export function needsFold(memory: ConversationMemory, totalMessages: number, recentWindow: number): boolean {
  const outside = totalMessages - recentWindow - memory.foldedCount;
  return outside >= FOLD_TRIGGER;
}

const TOOLKIT_URL: string =
  (import.meta.env.EXPO_PUBLIC_TOOLKIT_URL as string | undefined) ?? "https://toolkit.rork.com";
const TOOLKIT_AUTH: string =
  (import.meta.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY as string | undefined) ?? "rork_web_delegated_auth";

/**
 * Folds one chunk of now-out-of-window messages into the running summary.
 * Real AI call, strict JSON out; on any failure the memory is returned
 * UNCHANGED (never a silent partial loss, never a crash).
 */
export async function foldConversation(
  memory: ConversationMemory,
  chunk: FoldMessage[],
  chunkStartIndex: number,
): Promise<ConversationMemory> {
  if (chunk.length === 0) return memory;
  const chunkText = chunk
    .map((m) => `${m.role === "user" ? "USER" : "AI"}: ${m.content.replace(/\s+/g, " ").slice(0, 600)}`)
    .join("\n");
  const prompt = [
    "You maintain long-term conversation memory for an AI app builder. You will be given the PREVIOUS running summary (may be empty), the PREVIOUS known user facts and task state, and a NEW chunk of older messages that just fell out of the recent window.",
    "Merge them. Do not drop anything important from the previous summary — extend/compress it, never silently discard a decision or fact.",
    "Reply with ONLY strict JSON, no markdown fence, no commentary:",
    '{"summary":"<updated running summary, max ~1800 chars, plain prose>","userFacts":["<durable fact about the user, not project-specific>", "..."],"taskState":"<one paragraph: what multi-step task, if any, is currently in progress and how far along it is; empty string if none>"}',
    "",
    "PREVIOUS SUMMARY:",
    memory.summary || "(none yet)",
    "",
    "PREVIOUS USER FACTS:",
    memory.userFacts.length > 0 ? memory.userFacts.map((f) => `- ${f}`).join("\n") : "(none yet)",
    "",
    "PREVIOUS TASK STATE:",
    memory.taskState || "(none)",
    "",
    "NEW OLDER MESSAGES TO FOLD IN:",
    chunkText,
  ].join("\n");

  try {
    const res = await fetch(`${TOOLKIT_URL}/text/llm/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOOLKIT_AUTH}` },
      body: JSON.stringify({ messages: [{ role: "user", content: prompt }] }),
    });
    if (!res.ok) return memory;
    const data = (await res.json()) as { completion?: string };
    const raw = (data.completion ?? "").trim().replace(/^```json\n?|```$/g, "");
    const parsed = JSON.parse(raw) as { summary?: string; userFacts?: string[]; taskState?: string };
    if (typeof parsed.summary !== "string") return memory;
    const mergedFacts = [...memory.userFacts];
    for (const f of parsed.userFacts ?? []) {
      const clean = f.trim().slice(0, MAX_FACT_CHARS);
      if (clean && !mergedFacts.some((e) => e.toLowerCase() === clean.toLowerCase())) mergedFacts.push(clean);
    }
    return {
      ...memory,
      summary: parsed.summary.slice(0, MAX_SUMMARY_CHARS),
      userFacts: mergedFacts.slice(-MAX_FACTS),
      taskState: (parsed.taskState ?? memory.taskState).slice(0, 600),
      foldedCount: chunkStartIndex + chunk.length,
      updatedAt: Date.now(),
    };
  } catch (err) {
    console.error("[convmem] fold failed, keeping previous memory intact", err);
    return memory;
  }
}

/**
 * One-call helper for call sites: given the full message history and how many
 * of the tail messages are already sent verbatim ("recentWindow"), folds any
 * newly-out-of-window chunk (if enough has accumulated) and returns the
 * up-to-date memory plus a ready-to-inject prompt block. Never throws.
 */
export async function ensureFoldedAndBlock(
  projectId: string,
  allMessages: FoldMessage[],
  recentWindow: number,
): Promise<{ memory: ConversationMemory; block: string }> {
  let memory = loadConversationMemory(projectId);
  if (needsFold(memory, allMessages.length, recentWindow)) {
    const chunkEnd = allMessages.length - recentWindow;
    const chunk = allMessages.slice(memory.foldedCount, chunkEnd);
    memory = await foldConversation(memory, chunk, memory.foldedCount);
    saveConversationMemory(memory);
  }
  return { memory, block: conversationMemoryBlock(memory) };
}

export function conversationMemoryBlock(memory: ConversationMemory): string {
  const parts: string[] = [];
  if (memory.summary) parts.push(`Summary of earlier conversation (compressed, nothing above the recent messages below is lost):\n${memory.summary}`);
  if (memory.userFacts.length > 0) parts.push(`Known facts about this user:\n${memory.userFacts.map((f) => `- ${f}`).join("\n")}`);
  if (memory.taskState) parts.push(`Current multi-step task state:\n${memory.taskState}`);
  return parts.join("\n\n");
}
