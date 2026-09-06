/**
 * AUN Autonomous Conversation & Project Leadership Sprint — Section 17
 * (the user's own explicit "NOT optional" mandate): Canonical BuildSession.
 *
 * Web mirror of expo/lib/buildSession.ts — identical shape and logic, only
 * the storage backing differs (localStorage here, AsyncStorage there), the
 * same established platform convention used elsewhere in this codebase.
 *
 * ONE durable, versioned, per-project record that is the single source of
 * truth for everything an active project currently is — a durable INDEX of
 * REFERENCES into the real, already-real systems this project has already
 * built (goal memory, architecture/design decisions, website plan, task
 * graph, agent shared memory, research/MCP/skill decisions, verification
 * state, completion state, redesign history, satisfaction history, build
 * progress, deployment state, reconnect state, checkpoints) — never a
 * second copy of any of them.
 */

export interface RejectedDirection {
  kind: "architecture" | "design" | "requirement";
  summary: string;
  rejectedAt: number;
}

export interface BuildSessionState {
  projectId: string;
  version: number;
  updatedAt: number;

  goalStatement: string | null;
  goalClosed: boolean;
  conversationOwner: "user" | "aun";

  acceptedRequirements: string[];
  rejectedRequirements: string[];

  currentArchitectureSummary: string | null;
  rejectedDirections: RejectedDirection[];

  websiteArchetype: string | null;
  plannedPageCount: number | null;

  activeTaskGraphId: string | null;
  activeAgentSessionId: string | null;

  lastResearchQuery: string | null;
  selectedSkillIds: string[];

  lastVerificationVerdict: "passed" | "failed" | "unverified" | null;
  lastRuntimeRunId: string | null;
  completionState: "not_started" | "in_progress" | "completed" | "blocked";

  dissatisfactionCount: number;
  lastDissatisfactionAt: number | null;

  lastCheckpointId: string | null;
  deploymentTarget: string | null;
  deploymentUrl: string | null;

  activeBackgroundJobId: string | null;
  reconnectCount: number;

  lastToolDecision: ToolDecisionRecord | null;
  toolDecisionHistory: ToolDecisionRecord[];

  /**
   * Build Output Parse/Commit/Recovery pipeline fix (user-escalated): the last
   * detected truncated/incomplete provider output for this project, so a
   * reconnect can see "this job was mid-recovery" instead of only a generic
   * failed/finished state, and so this is durably indexed rather than only
   * living in a transient chat message.
   */
  lastParserRecovery: ParserRecoveryRecord | null;

  /**
   * AUN2 deliberation engine (requirement 6): the canonical decision authority's
   * own record. Every major decision persists its evidence, candidates,
   * critiques, rejected candidates, winner, reasons, confidence, budget usage
   * and verification outcome here — so a reconnect or a background job resumes
   * the SAME deliberation state instead of re-deciding from scratch.
   */
  lastDeliberation: DeliberationRecord | null;
  deliberationHistory: DeliberationRecord[];
}

/**
 * A durable, capped projection of a DeliberationTrace. Deliberately a
 * PROJECTION, not a second copy of the engine's types: it stores exactly what
 * requirement 6 names, at a size that is safe to persist on both platforms.
 */
export interface DeliberationRecord {
  domain: string;
  requestText: string;
  evidence: { kind: string; source: string; detail: string }[];
  candidates: { id: string; approach: string; assumptions: string[]; sacrifices: string[]; fromFirstPrinciples: boolean }[];
  critiques: { candidateId: string; dimension: string; severity: string; argument: string }[];
  rejected: { candidateId: string; approach: string; reason: string; vetoed: boolean }[];
  winningCandidateId: string | null;
  winningApproach: string | null;
  winningReason: string;
  confidence: number;
  source: string;
  budget: { modelCalls: number; approxTokens: number; elapsedMs: number; rounds: number; stoppedBy: string };
  invalidatedDirections: string[];
  unresolvedAmbiguity: string | null;
  /** Honest until a real verification actually runs — never pre-marked passed. */
  verificationOutcome: "passed" | "failed" | "unverified";
  decidedAt: number;
}

/** Caps so persistence can never grow unbounded on either platform. */
export const DELIBERATION_HISTORY_LIMIT = 12;
export const DELIBERATION_TEXT_LIMIT = 600;

export interface ParserRecoveryRecord {
  jobId: string;
  kind: "file" | "patch";
  path: string | null;
  detectedAt: number;
  /** Honest status — never silently marked "resolved" without a real re-parse succeeding. */
  status: "detected" | "recovered" | "gave_up";
  /** How many bounded recovery attempts have run so far (same-provider + fallback). */
  attempts?: number;
  /** The provider the truncated output came from — retried FIRST on resume. */
  provider?: string | null;
  /**
   * Preserved partial provider output (capped) so a RECONNECT can resume the
   * pending recovery instead of restarting the build or showing manual buttons.
   */
  preservedRaw?: string;
}

/** Cap on the preserved raw output persisted for a resumable recovery. */
export const PRESERVED_RAW_LIMIT = 24000;

export interface ToolDecisionRecord {
  tool: string;
  server: string | null;
  rejectedAlternatives: string[];
  reason: string;
  inputsSummary: string;
  outcome: "success" | "failure";
  failureReason: string | null;
  retried: boolean;
  fallbackUsed: boolean;
  timestamp: number;
}

const KEY_PREFIX = "aun.buildSession.v1.";

const projectLocks = new Map<string, Promise<unknown>>();
function withLock<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
  const prior = projectLocks.get(projectId) ?? Promise.resolve();
  const next = prior.then(fn, fn);
  projectLocks.set(
    projectId,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}

export function emptyBuildSession(projectId: string): BuildSessionState {
  return {
    projectId,
    version: 0,
    updatedAt: Date.now(),
    goalStatement: null,
    goalClosed: false,
    conversationOwner: "user",
    acceptedRequirements: [],
    rejectedRequirements: [],
    currentArchitectureSummary: null,
    rejectedDirections: [],
    websiteArchetype: null,
    plannedPageCount: null,
    activeTaskGraphId: null,
    activeAgentSessionId: null,
    lastResearchQuery: null,
    selectedSkillIds: [],
    lastVerificationVerdict: null,
    lastRuntimeRunId: null,
    completionState: "not_started",
    dissatisfactionCount: 0,
    lastDissatisfactionAt: null,
    lastCheckpointId: null,
    deploymentTarget: null,
    deploymentUrl: null,
    activeBackgroundJobId: null,
    reconnectCount: 0,
    lastToolDecision: null,
    toolDecisionHistory: [],
    lastParserRecovery: null,
    lastDeliberation: null,
    deliberationHistory: [],
  };
}

function capText(text: string): string {
  return text.length > DELIBERATION_TEXT_LIMIT ? `${text.slice(0, DELIBERATION_TEXT_LIMIT)}…` : text;
}

/**
 * Persists one real deliberation. Text fields are capped, but nothing that
 * requirement 6 names is dropped — evidence, candidates, critiques, rejected
 * candidates, winner, reasons, confidence, budget usage and the verification
 * outcome all survive a reload, a reconnect, and a background job handoff.
 */
export async function recordDeliberation(
  projectId: string,
  record: Omit<DeliberationRecord, "decidedAt">,
): Promise<BuildSessionState> {
  const stored: DeliberationRecord = {
    ...record,
    requestText: capText(record.requestText),
    evidence: record.evidence.map((e) => ({ ...e, detail: capText(e.detail) })),
    candidates: record.candidates.map((c) => ({ ...c, approach: capText(c.approach) })),
    critiques: record.critiques.map((c) => ({ ...c, argument: capText(c.argument) })),
    rejected: record.rejected.map((r) => ({ ...r, approach: capText(r.approach), reason: capText(r.reason) })),
    winningApproach: record.winningApproach ? capText(record.winningApproach) : null,
    winningReason: capText(record.winningReason),
    decidedAt: Date.now(),
  };
  return updateBuildSession(projectId, (s) => ({
    ...s,
    lastDeliberation: stored,
    deliberationHistory: [...s.deliberationHistory, stored].slice(-DELIBERATION_HISTORY_LIMIT),
  }));
}

/** Attaches a REAL verification outcome to the most recent deliberation. */
export async function recordDeliberationVerification(
  projectId: string,
  outcome: "passed" | "failed" | "unverified",
): Promise<BuildSessionState> {
  return updateBuildSession(projectId, (s) => {
    if (!s.lastDeliberation) return s;
    const updated: DeliberationRecord = { ...s.lastDeliberation, verificationOutcome: outcome };
    return {
      ...s,
      lastDeliberation: updated,
      deliberationHistory: s.deliberationHistory.map((d) => (d.decidedAt === updated.decidedAt ? updated : d)),
    };
  });
}

/** Records a real, honest truncated-block detection so reconnect/formatBuildSessionSummary can see it. */
export async function recordParserRecovery(projectId: string, record: Omit<ParserRecoveryRecord, "detectedAt">): Promise<BuildSessionState> {
  return updateBuildSession(projectId, (s) => ({ ...s, lastParserRecovery: { ...record, detectedAt: Date.now() } }));
}

export async function recordToolDecision(
  projectId: string,
  decision: Omit<ToolDecisionRecord, "timestamp">,
): Promise<BuildSessionState> {
  const record: ToolDecisionRecord = { ...decision, timestamp: Date.now() };
  return updateBuildSession(projectId, (s) => ({
    ...s,
    lastToolDecision: record,
    toolDecisionHistory: [...s.toolDecisionHistory, record].slice(-20),
  }));
}

export async function loadBuildSession(projectId: string): Promise<BuildSessionState> {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + projectId);
    if (!raw) return emptyBuildSession(projectId);
    const parsed = JSON.parse(raw) as Partial<BuildSessionState>;
    if (!parsed || parsed.projectId !== projectId) return emptyBuildSession(projectId);
    return { ...emptyBuildSession(projectId), ...parsed };
  } catch {
    return emptyBuildSession(projectId);
  }
}

async function saveBuildSession(session: BuildSessionState): Promise<void> {
  try {
    localStorage.setItem(KEY_PREFIX + session.projectId, JSON.stringify(session));
  } catch {
    // best-effort — a storage failure here must never crash the caller's turn
  }
}

export async function updateBuildSession(
  projectId: string,
  mutate: (session: BuildSessionState) => BuildSessionState,
): Promise<BuildSessionState> {
  return withLock(projectId, async () => {
    const current = await loadBuildSession(projectId);
    const next = mutate(current);
    const versioned: BuildSessionState = { ...next, projectId, version: current.version + 1, updatedAt: Date.now() };
    await saveBuildSession(versioned);
    return versioned;
  });
}

export async function resumeBuildSession(projectId: string): Promise<BuildSessionState> {
  return updateBuildSession(projectId, (s) => ({ ...s, reconnectCount: s.reconnectCount + 1 }));
}

export function formatBuildSessionSummary(session: BuildSessionState): string {
  const parts: string[] = [];
  if (session.goalStatement) {
    parts.push(`Goal: "${session.goalStatement.slice(0, 140)}"${session.goalClosed ? " (closed)" : ""}`);
  }
  if (session.rejectedDirections.length > 0) {
    const latest = session.rejectedDirections[session.rejectedDirections.length - 1];
    parts.push(`Last rejected ${latest.kind}: "${latest.summary.slice(0, 100)}" — do not reuse it.`);
  }
  if (session.websiteArchetype) {
    parts.push(`Website type: ${session.websiteArchetype}${session.plannedPageCount ? ` (${session.plannedPageCount} pages planned)` : ""}`);
  }
  if (session.completionState !== "not_started") {
    parts.push(`Completion state: ${session.completionState}`);
  }
  if (session.dissatisfactionCount > 0) {
    parts.push(`User has expressed dissatisfaction ${session.dissatisfactionCount} time(s) this project.`);
  }
  if (session.activeBackgroundJobId) {
    parts.push(`A background job (${session.activeBackgroundJobId}) is still active — resume it, never restart it.`);
  }
  if (session.reconnectCount > 0) {
    parts.push(`This is reconnect #${session.reconnectCount} — restore state exactly, do not start over.`);
  }
  if (session.lastParserRecovery && session.lastParserRecovery.status !== "recovered") {
    parts.push(
      `A truncated ${session.lastParserRecovery.kind} block for ${session.lastParserRecovery.path ?? "a file"} was detected on job ${session.lastParserRecovery.jobId} — this is a real recoverable truncation, not a resolved/empty reply; never re-show manual recovery buttons for this, resume/retry the SAME request instead.`,
    );
  }
  if (session.lastDeliberation) {
    const d = session.lastDeliberation;
    parts.push(
      `Last deliberated decision (${d.domain}, ${d.source}): chose "${(d.winningApproach ?? "(no candidate survived)").slice(0, 120)}" because ${d.winningReason.slice(0, 160)} — ${d.rejected.length} candidate(s) were rejected (${d.rejected
        .map((r) => r.approach.slice(0, 40))
        .slice(0, 3)
        .join(" | ")}). Do not re-decide this from scratch, and never revive a rejected candidate.`,
    );
  }
  return parts.length > 0 ? `BUILD SESSION (canonical, resumed): ${parts.join(" ")}` : "";
}
