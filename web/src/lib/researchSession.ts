/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 28-30 — Long Running
 * Research, Research Checkpoints, Human Approval. Web mirror: uses
 * localStorage (synchronous) matching this platform's existing storage
 * convention (same pattern as `researchMemory.ts`'s own web/mobile split).
 */

export type ResearchSessionStatus = "in-progress" | "held-for-approval" | "completed" | "abandoned";

export interface ResearchSessionRound {
  label: string;
  note: string;
  at: number;
}

export interface ResearchSession {
  id: string;
  projectId: string;
  query: string;
  status: ResearchSessionStatus;
  rounds: ResearchSessionRound[];
  startedAt: number;
  updatedAt: number;
}

const KEY_PREFIX = "aun2_research_session_";
const MAX_SESSIONS = 20;

function sessionKey(projectId: string): string {
  return `${KEY_PREFIX}${projectId}`;
}

function loadSessions(projectId: string): ResearchSession[] {
  try {
    const raw = localStorage.getItem(sessionKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSessions(projectId: string, sessions: ResearchSession[]): void {
  try {
    localStorage.setItem(sessionKey(projectId), JSON.stringify(sessions.slice(-MAX_SESSIONS)));
  } catch {
    // best-effort — a failed session write must never break the research call itself
  }
}

export function startResearchSession(projectId: string, query: string): ResearchSession {
  const now = Date.now();
  const session: ResearchSession = {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    projectId,
    query,
    status: "in-progress",
    rounds: [],
    startedAt: now,
    updatedAt: now,
  };
  const sessions = loadSessions(projectId);
  sessions.push(session);
  saveSessions(projectId, sessions);
  return session;
}

export function checkpointResearchRound(projectId: string, sessionId: string, label: string, note: string): void {
  const sessions = loadSessions(projectId);
  const session = sessions.find((s) => s.id === sessionId);
  if (!session) return;
  session.rounds.push({ label, note: note.slice(0, 300), at: Date.now() });
  session.updatedAt = Date.now();
  saveSessions(projectId, sessions);
}

export function needsResearchApproval(contradictionFound: boolean, evidenceCount: number): boolean {
  if (contradictionFound) return true;
  if (evidenceCount === 0) return true;
  return false;
}

export function resolveResearchSessionStatus(
  projectId: string,
  sessionId: string,
  contradictionFound: boolean,
  evidenceCount: number,
): ResearchSessionStatus {
  const status: ResearchSessionStatus = needsResearchApproval(contradictionFound, evidenceCount) ? "held-for-approval" : "completed";
  const sessions = loadSessions(projectId);
  const session = sessions.find((s) => s.id === sessionId);
  if (session) {
    session.status = status;
    session.updatedAt = Date.now();
    saveSessions(projectId, sessions);
  }
  return status;
}

export function getResearchSession(projectId: string, sessionId: string): ResearchSession | null {
  const sessions = loadSessions(projectId);
  return sessions.find((s) => s.id === sessionId) ?? null;
}

export function formatResearchSession(session: ResearchSession | null): string {
  if (!session) return "";
  if (session.status === "held-for-approval") {
    return `[research held for approval: "${session.query}" — ${session.rounds.length} round(s) so far, conclusion is uncertain/contradictory and needs your sign-off before being acted on]`;
  }
  return `[research session "${session.query}": ${session.rounds.length} round(s), status ${session.status}]`;
}
