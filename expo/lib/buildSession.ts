/**
 * AUN Autonomous Conversation & Project Leadership Sprint — Section 17
 * (the user's own explicit "NOT optional" mandate): Canonical BuildSession.
 *
 * ONE durable, versioned, per-project record that is the single source of
 * truth for everything an active project currently is — not a second copy
 * of every subsystem's own data (that would violate "reuse, never
 * duplicate"), but a durable INDEX of REFERENCES into the real, already-real
 * systems this project has spent 8 phases building: the current goal
 * (goalMemoryStore.ts), architecture/design decisions (architectureReplacement.ts
 * + the unified "architecture" memory category), the website plan/sitemap
 * (websitePlanningEngine.ts), the task graph (agentTasks.ts's TaskGraph id),
 * agent state (agentSharedMemory.ts's session id), research/MCP/skill
 * decisions (researchMemory.ts / websiteAgentGovernance.ts), verification
 * state (the latest DomainVerdict/runtimeRunId), completion state
 * (websiteCompletionStandard.ts's last verdict), redesign history
 * (websiteRedesignLoop.ts's decisions), conversation ownership
 * (goalOwnership.ts), satisfaction history (userSatisfactionEngine.ts),
 * build progress/deployment state (deployTargets.ts), reconnect state, active
 * background jobs, and the latest checkpoint id (checkpoints.ts).
 *
 * Every field here is either a plain value snapshot (goal text, verdicts) or
 * an ID/reference into the system that actually owns that state — this
 * module is deliberately a thin, durable AGGREGATOR, not a second brain.
 * Every real subsystem keeps owning its own detailed data; BuildSession is
 * the one place that ties them together so reconnect/background-resume/
 * planner/agent/verification/deployment code can all read ONE object
 * instead of five different stores that could silently disagree.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";


export interface RejectedDirection {
  /** What was rejected — "architecture" | "design" | "requirement". */
  kind: "architecture" | "design" | "requirement";
  summary: string;
  rejectedAt: number;
}

export interface BuildSessionState {
  projectId: string;
  /** Bumped on every real mutation — lets callers detect a stale read. */
  version: number;
  updatedAt: number;

  // Goal / conversation ownership
  goalStatement: string | null;
  goalClosed: boolean;
  conversationOwner: "user" | "aun";

  // Requirements
  acceptedRequirements: string[];
  rejectedRequirements: string[];

  // Architecture / design
  currentArchitectureSummary: string | null;
  rejectedDirections: RejectedDirection[];

  // Website plan
  websiteArchetype: string | null;
  plannedPageCount: number | null;

  // Task graph / agents
  activeTaskGraphId: string | null;
  activeAgentSessionId: string | null;

  // Research / MCP / skills
  lastResearchQuery: string | null;
  selectedSkillIds: string[];

  // Verification / completion
  lastVerificationVerdict: "passed" | "failed" | "unverified" | null;
  lastRuntimeRunId: string | null;
  completionState: "not_started" | "in_progress" | "completed" | "blocked";

  // Satisfaction
  dissatisfactionCount: number;
  lastDissatisfactionAt: number | null;

  // Build / deployment
  lastCheckpointId: string | null;
  deploymentTarget: string | null;
  deploymentUrl: string | null;

  // Background jobs / reconnect
  activeBackgroundJobId: string | null;
  reconnectCount: number;

  // Research / MCP / tool decisions (Section 17 deepening): the most recent
  // real tool/MCP dispatch decision made for this project, plus a short
  // bounded history — never a duplicate of toolAuditLog.ts's own full log,
  // just the canonical session's own "what did we just decide and why" view.
  lastToolDecision: ToolDecisionRecord | null;
  toolDecisionHistory: ToolDecisionRecord[];

  // Parser / truncation recovery (mobile parity with web's buildSession.ts):
  // a provider reply cut off mid-`file:`/`patch:` block leaves a RECOVERABLE
  // state that must survive a reconnect, so recovery resumes automatically
  // instead of the user being shown a manual retry button.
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

/** Cap on the preserved raw output persisted for a resumable recovery. */
export const PRESERVED_RAW_LIMIT = 24000;

export interface ParserRecoveryRecord {
  jobId: string;
  kind: "file" | "patch";
  path: string | null;
  detectedAt: number;
  /** Honest status — never silently marked recovered without a real re-parse succeeding. */
  status: "detected" | "recovered" | "gave_up";
  /** How many bounded recovery attempts have run so far (same-provider + fallback). */
  attempts?: number;
  /** The provider the truncated output came from — retried FIRST on resume. */
  provider?: string | null;
  /** Preserved partial provider output (capped) so a reconnect can resume recovery. */
  preservedRaw?: string;
}

export interface ToolDecisionRecord {
  /** e.g. "server.tool" or "search_project". */
  tool: string;
  server: string | null;
  /** Other candidate tools/skills considered and not chosen this turn, if any. */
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

/** In-flight per-project lock so overlapping reads/writes never clobber each other. */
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

/**
 * Persists parser/truncation recovery state so a reconnect resumes the pending
 * recovery instead of restarting planning/generation or surfacing manual
 * recovery controls. AUN owns recovery — this is its durable record.
 */
export async function recordParserRecovery(
  projectId: string,
  record: Omit<ParserRecoveryRecord, "detectedAt"> & { detectedAt?: number },
): Promise<BuildSessionState> {
  return updateBuildSession(projectId, (s) => ({
    ...s,
    lastParserRecovery: { ...record, detectedAt: record.detectedAt ?? Date.now() },
  }));
}

/**
 * Real, atomic, canonical record of a single tool/MCP/research dispatch
 * decision — the selected tool, what was rejected in its favor, why it was
 * chosen, a bounded input summary, and the real outcome (success/failure/
 * retried/fallback). Capped history (20) so this never grows unbounded.
 */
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

/** Real, crash-safe load — a corrupt/missing record safely resolves to a fresh session, never throws. */
export async function loadBuildSession(projectId: string): Promise<BuildSessionState> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + projectId);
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
    await AsyncStorage.setItem(KEY_PREFIX + session.projectId, JSON.stringify(session));
  } catch {
    // best-effort — a storage failure here must never crash the caller's turn
  }
}

/**
 * ONE atomic read-modify-write entry point — every subsystem that needs to
 * update the session goes through this, never a direct save, so two
 * overlapping updates (e.g. a background job committing while the user
 * sends a new message) can never silently clobber each other (Section 17's
 * "atomic updates" + "no duplicate active sessions for the same project").
 */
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

/**
 * Real reconnect entry point (Section 17's "exact resume from the last
 * valid checkpoint" + cross-project isolation): loads THIS project's own
 * session only (keyed by projectId, never leaking another project's state),
 * bumps reconnectCount so callers can distinguish a fresh session from a
 * genuine resume, and returns the same object every other real subsystem
 * already reads/writes through.
 */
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
  // Parser/truncation recovery resume guidance (mobile parity with web): a
  // pending recovery must be CONTINUED automatically from the preserved output,
  // never restarted, and never handed back to the user as a manual retry.
  if (session.lastParserRecovery && session.lastParserRecovery.status !== "recovered") {
    const rec = session.lastParserRecovery;
    parts.push(
      `A provider reply was cut off mid-${rec.kind} block for ${rec.path ?? "an unknown file"} (${rec.attempts ?? 0} recovery attempt(s) so far). Resume that recovery from the preserved output — request only the missing continuation, do not restart planning or generation, and do not ask the user to retry.`,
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
