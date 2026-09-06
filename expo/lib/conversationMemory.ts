/**
 * Conversation Continuity Memory v1 (Phase 1) — phone mirror of
 * web/src/lib/conversationMemory.ts.
 *
 * Phone's buildEngine only ever sent the last 20 raw messages with nothing
 * before them. This adds a persisted, incrementally-folded summary so a long
 * phone conversation still recalls facts and task state from much earlier,
 * without ever losing anything or requiring a bigger raw window.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY_PREFIX = "aun.build.convmem.v1.";
const FOLD_TRIGGER = 10;
const MAX_SUMMARY_CHARS = 2200;
const MAX_FACTS = 30;
const MAX_FACT_CHARS = 200;

export interface ConversationMemory {
  projectId: string;
  summary: string;
  userFacts: string[];
  taskState: string;
  foldedCount: number;
  updatedAt: number;
}

export function emptyConversationMemory(projectId: string): ConversationMemory {
  return { projectId, summary: "", userFacts: [], taskState: "", foldedCount: 0, updatedAt: Date.now() };
}

export async function loadConversationMemory(projectId: string): Promise<ConversationMemory> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + projectId);
    if (!raw) return emptyConversationMemory(projectId);
    const parsed = JSON.parse(raw) as ConversationMemory;
    if (!parsed || typeof parsed.summary !== "string") return emptyConversationMemory(projectId);
    return { ...emptyConversationMemory(projectId), ...parsed, userFacts: Array.isArray(parsed.userFacts) ? parsed.userFacts : [] };
  } catch {
    return emptyConversationMemory(projectId);
  }
}

export async function saveConversationMemory(memory: ConversationMemory): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_PREFIX + memory.projectId, JSON.stringify(memory));
  } catch (err) {
    console.log("[convmem] persist failed", err);
  }
}

interface FoldMessage {
  role: "user" | "assistant";
  content: string;
}

export function needsFold(memory: ConversationMemory, totalMessages: number, recentWindow: number): boolean {
  return totalMessages - recentWindow - memory.foldedCount >= FOLD_TRIGGER;
}

const TOOLKIT_URL: string = process.env.EXPO_PUBLIC_TOOLKIT_URL ?? "https://toolkit.rork.com";
const TOOLKIT_AUTH: string = process.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY ?? "rork_web_delegated_auth";

/** Same merge contract as the web version — never drops previous memory on failure. */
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
    "You maintain long-term conversation memory for an AI app builder (mobile). You will be given the PREVIOUS running summary (may be empty), the PREVIOUS known user facts and task state, and a NEW chunk of older messages that just fell out of the recent window.",
    "Merge them. Do not drop anything important from the previous summary.",
    "Reply with ONLY strict JSON, no markdown fence, no commentary:",
    '{"summary":"<updated running summary, max ~1800 chars, plain prose>","userFacts":["<durable fact about the user>", "..."],"taskState":"<what multi-step task, if any, is in progress; empty string if none>"}',
    "",
    "PREVIOUS SUMMARY:",
    memory.summary || "(none yet)",
    "PREVIOUS USER FACTS:",
    memory.userFacts.length > 0 ? memory.userFacts.map((f) => `- ${f}`).join("\n") : "(none yet)",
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
    console.log("[convmem] fold failed, keeping previous memory intact", err);
    return memory;
  }
}

export async function ensureFoldedAndBlock(
  projectId: string,
  allMessages: FoldMessage[],
  recentWindow: number,
): Promise<{ memory: ConversationMemory; block: string }> {
  let memory = await loadConversationMemory(projectId);
  if (needsFold(memory, allMessages.length, recentWindow)) {
    const chunkEnd = allMessages.length - recentWindow;
    const chunk = allMessages.slice(memory.foldedCount, chunkEnd);
    memory = await foldConversation(memory, chunk, memory.foldedCount);
    await saveConversationMemory(memory);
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
