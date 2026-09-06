/**
 * Phase 5 Section 20 — Shared Memory. A real, session-scoped memory shared by
 * every agent on ONE collaboration run (one TaskGraph), distinct from the
 * per-turn chat memory (buildMemory.ts) and the Project Brain (structural
 * context, Section 19 — already CLOSED). Every specialist can read what
 * previous agents on the SAME team actually found/did, reference each
 * other's evidence, and write its own finding back for the next agent —
 * not a separate, unread stream.
 */
import type { TaskRole } from "@/lib/agentTasks";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { recordTeamNote } from "@/lib/teamMemory";
import { loadProjectMemory } from "@/lib/projectMemory";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";

export interface SharedFinding {
  taskId: string;
  role: TaskRole;
  /** One-line real finding/decision this agent wants the rest of the team to see. */
  note: string;
  /** Concrete evidence backing the note — file paths touched, rejected files, etc. */
  evidence: string[];
  createdAt: number;
}

const store = new Map<string, SharedFinding[]>();

/**
 * Records one agent's finding into the shared memory for this collaboration
 * session (graphId). Phase 6 Sections 5-21 migration (Agent Memory): when a
 * projectId is provided, this ALSO dual-writes a durable unified record
 * (category "agent") through recordUnifiedMemory so a finding survives past
 * this in-memory session, into the SAME persisted store every other memory
 * lives in — the session Map itself stays unchanged (existing behavior
 * preserved) so every pre-existing call site without a projectId keeps
 * working exactly as before.
 */
export function recordSharedFinding(graphId: string, finding: Omit<SharedFinding, "createdAt">, projectId?: string): void {
  const list = store.get(graphId) ?? [];
  list.push({ ...finding, note: finding.note.trim().slice(0, 200), evidence: finding.evidence.slice(0, 10), createdAt: Date.now() });
  store.set(graphId, list.slice(-40));
  if (projectId) {
    recordUnifiedMemory(projectId, "agent", `[${finding.role}] ${finding.note.trim().slice(0, 200)}`, `agentSharedMemory:${finding.taskId}`, 0.7);
    recordTeamNote(projectId, `[${finding.role}] ${finding.note.trim().slice(0, 200)}`, `agentSharedMemory:${finding.taskId}`);
  }
}

/** All findings recorded so far in this session, oldest first. */
export function getSharedFindings(graphId: string): SharedFinding[] {
  return store.get(graphId) ?? [];
}

/** Renders the shared memory as a prompt block every new agent's generation call can read. */
export function formatSharedMemory(graphId: string): string {
  const findings = getSharedFindings(graphId);
  if (findings.length === 0) return "";
  return findings
    .map((f) => `- [${f.role}] ${f.note}${f.evidence.length > 0 ? ` (evidence: ${f.evidence.join(", ")})` : ""}`)
    .join("\n");
}

/**
 * Phase 6 Sections 5-21 migration, READ-side (Team Memory, Section 6): mirrors
 * expo's formatDurableTeamMemory — reads real durable "team" category records
 * back via getCategoryRecords, surfacing findings from PRIOR sessions on this
 * same project that the in-memory session Map has already forgotten.
 */
export function formatDurableTeamMemory(projectId: string, max = 5): string {
  const memory = loadProjectMemory(projectId);
  const records = getCanonicalMemoryRecords(memory, projectId, "team").slice(0, max);
  if (records.length === 0) return "";
  return records.map((r) => `- ${r.text}`).join("\n");
}

/**
 * Phase 6 Sections 5-21 migration, READ-side (Agent Memory, Section 7): mirrors
 * expo's formatDurableAgentMemory — same no-keyed-lookup shape as Team Memory,
 * straightforwardly read-migratable.
 */
export function formatDurableAgentMemory(projectId: string, max = 5): string {
  const memory = loadProjectMemory(projectId);
  const records = getCanonicalMemoryRecords(memory, projectId, "agent").slice(0, max);
  if (records.length === 0) return "";
  return records.map((r) => `- ${r.text}`).join("\n");
}

/** Clears a session's shared memory — call when a TaskGraph finishes/is discarded. */
export function clearSharedMemory(graphId: string): void {
  store.delete(graphId);
}
