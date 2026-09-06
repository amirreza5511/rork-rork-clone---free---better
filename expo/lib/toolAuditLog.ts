/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 36 — Tool Audit Log.
 *
 * Before this file, tool calls were NOT recorded as durable, queryable audit
 * entries. `runtimeCoordinator.ts`'s `tool_use` stage (Phase 1) records that
 * A tool call happened as part of the ten-stage run trace — real, reusable
 * groundwork — but it does not capture per-call detail (which server, which
 * tool, what args, what result). This module adds that missing per-call
 * detail as a real durable log, distinct from (and complementary to)
 * `toolMetrics.ts`'s in-memory aggregate stats.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface ToolAuditEntry {
  at: number;
  server: string;
  tool: string;
  /** Args are stringified and truncated — never store secrets verbatim beyond what the call itself already sent. */
  argsSummary: string;
  outcome: "success" | "failure";
  detail: string;
}

const STORAGE_KEY = "aun.toolAuditLog.v1";
const MAX_ENTRIES = 500;

async function loadLog(): Promise<ToolAuditEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ToolAuditEntry[]) : [];
  } catch {
    return [];
  }
}

/** Durably records one real tool call — what it did, and its outcome — capped at MAX_ENTRIES (oldest dropped first). */
export async function recordToolAuditEntry(entry: Omit<ToolAuditEntry, "at">): Promise<void> {
  try {
    const log = await loadLog();
    log.push({ ...entry, at: Date.now() });
    const trimmed = log.length > MAX_ENTRIES ? log.slice(log.length - MAX_ENTRIES) : log;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Best-effort audit trail — never let a logging failure break the real tool call.
  }
}

/** Returns the most recent N real audit entries, newest first. */
export async function getRecentToolAuditEntries(limit = 20): Promise<ToolAuditEntry[]> {
  const log = await loadLog();
  return log.slice(-limit).reverse();
}

export function formatToolAuditEntry(entry: ToolAuditEntry): string {
  const when = new Date(entry.at).toLocaleTimeString();
  return `[${when}] ${entry.server}.${entry.tool} (${entry.outcome}) — ${entry.detail}`;
}
