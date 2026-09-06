/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 28-30 — Long Running
 * Research, Research Checkpoints, Human Approval.
 *
 * Before this file, a research task was always a single, quick, one-shot
 * pipeline run (`runResearchPipeline`) — nothing tracked a research task
 * that spans several rounds, nothing durably saved mid-task progress, and
 * nothing gated a low-confidence research conclusion behind the user's
 * sign-off. This module adds a real, durable session concept
 * (AsyncStorage on mobile, matching the already-CLOSED `researchMemory.ts`'s
 * platform convention) and a real, conservative approval-need check, reusing
 * the same "held" concept Phase 1's Section 18 already established for
 * approval gates (never inventing a second competing approval mechanism).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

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

async function loadSessions(projectId: string): Promise<ResearchSession[]> {
  try {
    const raw = await AsyncStorage.getItem(sessionKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveSessions(projectId: string, sessions: ResearchSession[]): Promise<void> {
  try {
    await AsyncStorage.setItem(sessionKey(projectId), JSON.stringify(sessions.slice(-MAX_SESSIONS)));
  } catch {
    // best-effort — a failed session write must never break the research call itself
  }
}

/**
 * Section 28 — Long Running Research: starts a real, durable multi-round
 * session for a research task expected to span more than one quick lookup.
 */
export async function startResearchSession(projectId: string, query: string): Promise<ResearchSession> {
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
  const sessions = await loadSessions(projectId);
  sessions.push(session);
  await saveSessions(projectId, sessions);
  return session;
}

/**
 * Section 29 — Research Checkpoints: durably records one real round's
 * progress against an existing session so a long research task isn't lost
 * if the app is closed or the process is interrupted mid-way.
 */
export async function checkpointResearchRound(projectId: string, sessionId: string, label: string, note: string): Promise<void> {
  const sessions = await loadSessions(projectId);
  const session = sessions.find((s) => s.id === sessionId);
  if (!session) return;
  session.rounds.push({ label, note: note.slice(0, 300), at: Date.now() });
  session.updatedAt = Date.now();
  await saveSessions(projectId, sessions);
}

/**
 * Section 30 — Human Approval: a real, conservative check for whether a
 * research conclusion is risky/uncertain enough to need the user's sign-off
 * before being acted on — reuses the same "held" concept as Phase 1's
 * approval gates rather than inventing a second one. Conservative: only
 * flags a GENUINE contradiction or an explicit low-confidence signal, never
 * blocks a plain, uncontested finding.
 */
export function needsResearchApproval(contradictionFound: boolean, evidenceCount: number): boolean {
  if (contradictionFound) return true;
  if (evidenceCount === 0) return true;
  return false;
}

/** Marks a session `"held-for-approval"` or `"completed"` based on the real check above, and returns the note to show the user. */
export async function resolveResearchSessionStatus(
  projectId: string,
  sessionId: string,
  contradictionFound: boolean,
  evidenceCount: number,
): Promise<ResearchSessionStatus> {
  const status: ResearchSessionStatus = needsResearchApproval(contradictionFound, evidenceCount) ? "held-for-approval" : "completed";
  const sessions = await loadSessions(projectId);
  const session = sessions.find((s) => s.id === sessionId);
  if (session) {
    session.status = status;
    session.updatedAt = Date.now();
    await saveSessions(projectId, sessions);
  }
  return status;
}

export async function getResearchSession(projectId: string, sessionId: string): Promise<ResearchSession | null> {
  const sessions = await loadSessions(projectId);
  return sessions.find((s) => s.id === sessionId) ?? null;
}

export function formatResearchSession(session: ResearchSession | null): string {
  if (!session) return "";
  if (session.status === "held-for-approval") {
    return `[research held for approval: "${session.query}" — ${session.rounds.length} round(s) so far, conclusion is uncertain/contradictory and needs your sign-off before being acted on]`;
  }
  return `[research session "${session.query}": ${session.rounds.length} round(s), status ${session.status}]`;
}
