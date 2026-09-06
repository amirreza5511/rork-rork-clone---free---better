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
import { loadMemory } from "@/lib/buildMemory";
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
    void recordUnifiedMemory(projectId, "agent", `[${finding.role}] ${finding.note.trim().slice(0, 200)}`, `agentSharedMemory:${finding.taskId}`, 0.7);
    // Phase 6 Sections 5-21 migration (Team Memory, Section 6): the SAME
    // real event — one team member's finding — is also durably recorded
    // under the distinct "team" category, since a finding shared with the
    // whole collaboration session IS team-level memory, not a private note.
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
 * Phase 6 Sections 5-21 migration, READ-side (Team Memory, Section 6): the
 * SAME session-scoped store (`formatSharedMemory`) only ever shows findings
 * from THIS one collaboration run, cleared the moment the TaskGraph finishes
 * — a genuinely different, narrower scope than a durable, cross-session
 * team memory. This reads the real durable "team" category records back via
 * `getCategoryRecords`, surfacing findings from PRIOR sessions on this same
 * project that the in-memory session Map has already forgotten — a real,
 * previously-impossible capability, not a duplicate of `formatSharedMemory`.
 */
export async function formatDurableTeamMemory(projectId: string, max = 5): Promise<string> {
  const memory = await loadMemory(projectId);
  const records = (await getCanonicalMemoryRecords(memory, projectId, "team")).slice(0, max);
  if (records.length === 0) return "";
  return records.map((r) => `- ${r.text}`).join("\n");
}

/**
 * Phase 6 Sections 5-21 migration, READ-side (Agent Memory, Section 7): same
 * shape as Team Memory (Section 6) — `recordSharedFinding` already dual-writes
 * a durable "agent" category record with no keyed/TTL lookup requirement, so
 * it is straightforwardly read-migratable exactly like Preference/Team. Reads
 * real durable "agent" category records back via getCategoryRecords, giving
 * every NEW agent a genuine cross-session view of past specialist findings
 * on this project, beyond what the current session's Map can show.
 */
export async function formatDurableAgentMemory(projectId: string, max = 5): Promise<string> {
  const memory = await loadMemory(projectId);
  const records = (await getCanonicalMemoryRecords(memory, projectId, "agent")).slice(0, max);
  if (records.length === 0) return "";
  return records.map((r) => `- ${r.text}`).join("\n");
}

/** Clears a session's shared memory — call when a TaskGraph finishes/is discarded. */
export function clearSharedMemory(graphId: string): void {
  store.delete(graphId);
}
