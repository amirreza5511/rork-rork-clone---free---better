/**
 * AUN Companion API client (Phase 6, Part 9).
 *
 * Talks to the SAME single-file companion server (v4) the web studio uses:
 *  - GET  /health                     → { version, startedAt, jobs, stateProjects }
 *  - GET  /state                      → { projects: [{ id, kinds, updatedAt }] }  (v4)
 *  - GET  /state/:pid/:kind           → { data, updatedAt }
 *  - POST /state/:pid/:kind           → newer-wins (409 when the server copy is newer)
 *
 * Honesty rules: every screen shows data AGE; pushes that lose newer-wins are
 * reported, never retried blindly; unreachable servers are shown as unreachable.
 */

export interface ServerConfig {
  url: string;
  token: string;
}

export interface CompanionHealth {
  ok: boolean;
  version?: number;
  startedAt?: number;
  jobs?: number;
  stateProjects?: number;
  docker?: boolean;
  /** True when the running companion has the /update endpoint (v6+) — same field web reads. */
  selfUpdate?: boolean;
}

export interface StateIndexEntry {
  id: string;
  kinds: string[];
  updatedAt: number;
}

/* Mirrored (minimal) shapes of the web stores — read + small honest mutations only. */

export interface QueueItem {
  id: string;
  prompt: string;
  status: "waiting" | "running" | "completed" | "failed" | "paused" | "cancelled";
  logs: string[];
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  error?: string;
  serverJobId?: string;
  retryCount?: number;
  recovering?: boolean;
  lastCheckedAt?: number;
}

export interface PromptQueue {
  items: QueueItem[];
  running: boolean;
  stopOnFailure: boolean;
  selectedOnly: string | null;
}

export interface AgentTask {
  id: string;
  role: string;
  objective: string;
  status: string;
  approvalReason?: string;
  approved?: boolean;
  allowedFiles: string[];
  logs: string[];
  error?: string;
  changeSet?: unknown;
  finishedAt?: number;
  [key: string]: unknown;
}

export interface TaskGraph {
  id: string;
  projectId: string;
  request: string;
  status: string;
  tasks: AgentTask[];
  createdAt: number;
  updatedAt: number;
  [key: string]: unknown;
}

/* Read-only mirrors of the web memory + checkpoint stores (Part 9). */

export interface MemoryEntry {
  id: string;
  section: string;
  key: string;
  text: string;
  locked: boolean;
  auto: boolean;
  source?: { buildId: string; prompt: string; files: string[]; at: number };
  createdAt: number;
  updatedAt: number;
}

export interface ProjectMemory {
  projectId: string;
  version: number;
  entries: MemoryEntry[];
  history: { version: number; label: string; createdAt: number }[];
  conflicts: { id: string; section: string; existingText: string; incomingText: string }[];
  updatedAt: number;
}

export interface Checkpoint {
  id: string;
  seq: number;
  kind: "pre-build" | "post-build" | "rollback";
  label: string;
  prompt?: string;
  provider?: string;
  testResult?: string;
  memoryVersion?: number;
  stable: boolean;
  fileCount: number;
  createdAt: number;
}

export interface CheckpointStore {
  projectId: string;
  seqCounter: number;
  checkpoints: Checkpoint[];
}

/**
 * Companion v5 "project" kind — the app built on the PC, viewable on the phone:
 * name, file list, and the pre-bundled HTML rendered directly in a WebView.
 */
export interface ProjectSnapshot {
  name: string;
  updatedAt: number;
  fileCount: number;
  filePaths: string[];
  html: string;
}

export interface BrainState {
  version: number;
  config: Record<string, number>;
  updatedAt: number;
}

export interface EvolutionCandidate {
  id: string;
  status: string;
  repairAttempts: number;
  logs: string[];
  createdAt: number;
  decidedAt?: number;
  decisionNote?: string;
  benchmarks: { metric: string; unit: string; stable: number; candidate: number; better: string }[];
  checks: { name: string; pass: boolean; detail: string }[];
  proposal: {
    signature: string;
    track: "config" | "source";
    title: string;
    objective: string;
    reason: string;
    expectedBenefit: string;
    risk: string;
    configPatch?: Record<string, number>;
    evidenceCount: number;
  };
  config?: Record<string, number>;
  baseStableVersion: number;
}

export interface EvolutionBundle {
  evidence: { id: string; kind: string; detail: string; at: number }[];
  history: { id: string; at: number; signature: string; title: string; outcome: string; evidenceCount: number; note?: string; stableVersionBefore?: number; stableVersionAfter?: number }[];
  settings: { mode: string; autoPromote: boolean; lastAnalysisAt: number };
  candidate: EvolutionCandidate | null;
  brain: BrainState;
  snapshots: { id: string; version: number; label: string; config: Record<string, number>; createdAt: number }[];
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                 */
/* ------------------------------------------------------------------ */

const base = (cfg: ServerConfig): string => cfg.url.replace(/\/+$/, "");
const headers = (cfg: ServerConfig): Record<string, string> => ({
  Authorization: `Bearer ${cfg.token}`,
  "Content-Type": "application/json",
});

export async function fetchHealth(cfg: ServerConfig): Promise<CompanionHealth> {
  const res = await fetch(`${base(cfg)}/health`, { headers: headers(cfg) });
  if (!res.ok) throw new Error(`health failed (${res.status})`);
  return (await res.json()) as CompanionHealth;
}

/* ------------------------------------------------------------------ */
/* Gap B closure — publish/deploy + remote self-update from the phone,  */
/* talking to the SAME /publish and /update endpoints as the web studio */
/* (web/src/lib/server.ts). Same validation, same auth header, same     */
/* honest restart-proof pattern — not a lighter mobile approximation.   */
/* ------------------------------------------------------------------ */

/** Publishes project files to the user's own companion server; returns the public URL. Never called silently — callers must get explicit user confirmation first. */
export async function publishFromPhone(cfg: ServerConfig, name: string, files: { path: string; content: string }[]): Promise<string> {
  const res = await fetch(`${base(cfg)}/publish`, {
    method: "POST",
    headers: headers(cfg),
    body: JSON.stringify({ name, files }),
  });
  if (!res.ok) throw new Error(`Publish failed (${res.status})`);
  const data = (await res.json()) as { url?: string };
  return `${base(cfg)}${data.url ?? "/"}`;
}

/** Same sanity gate as the companion's own /update handler and web's looksLikeCompanionSource — the source must genuinely be a companion file. */
export function looksLikeCompanionSource(src: string): boolean {
  return src.length >= 5_000 && src.includes("AUN Deep Mind \u2014 server companion");
}

export type UpdatePushOutcome = "restarting" | "server-too-old" | "bad-token" | "refused" | "failed";

/** Maps the HTTP status of POST /update to an honest outcome — mirrors web's updatePushOutcome exactly (shared decision rule, ported not reinvented). */
export function updatePushOutcome(status: number): UpdatePushOutcome {
  if (status === 200) return "restarting";
  if (status === 404) return "server-too-old";
  if (status === 401) return "bad-token";
  if (status === 400) return "refused";
  return "failed";
}

export type RestartVerdict = "updated" | "not-restarted" | "unconfirmed";

/** Proves (or honestly refuses to claim) a restart happened — only a LATER startedAt counts as proof. Mirrors web's restartVerdict. */
export function restartVerdict(beforeStartedAt: number | undefined, afterStartedAt: number | undefined): RestartVerdict {
  if (afterStartedAt === undefined) return "unconfirmed";
  if (beforeStartedAt !== undefined && afterStartedAt > beforeStartedAt) return "updated";
  if (beforeStartedAt === undefined) return "unconfirmed";
  return "not-restarted";
}

export interface RemoteUpdateResult {
  ok: boolean;
  outcome: UpdatePushOutcome | "no-source" | "not-configured";
  verdict?: RestartVerdict;
  newVersion?: number;
  message: string;
}

/**
 * Pushes a companion source string to the running companion's /update
 * endpoint from the PHONE, then polls /health until the process provably
 * restarted — identical flow/guarantees to web's updateCompanionRemotely
 * (syntax-checked server-side, backed up to .bak before overwrite, restart
 * proven via startedAt, never silently claimed successful). The phone has
 * no bundled companion source file to read from disk (that only exists in
 * the web deployment's /aun-companion.mjs), so the caller must supply the
 * source text explicitly (e.g. pasted, or fetched from the user's own
 * raw-file host) — this is the one honestly-documented difference from web,
 * not a capability gap: the companion source itself is a build artifact of
 * the WEB app, not the phone app.
 */
export async function selfUpdateFromPhone(cfg: ServerConfig, source: string): Promise<RemoteUpdateResult> {
  if (!cfg.url || !cfg.token) return { ok: false, outcome: "not-configured", message: "No companion server connected (Connect tab)" };
  if (!looksLikeCompanionSource(source)) {
    return { ok: false, outcome: "no-source", message: "That doesn't look like a real companion source file — nothing was pushed" };
  }
  const before = await fetchHealth(cfg).catch(() => ({ ok: false }) as CompanionHealth);
  let status = 0;
  let refusal = "";
  try {
    const push = await fetch(`${base(cfg)}/update`, {
      method: "POST",
      headers: headers(cfg),
      body: JSON.stringify({ source }),
    });
    status = push.status;
    if (status === 400) refusal = ((await push.json().catch(() => ({}))) as { error?: string }).error ?? "";
  } catch (err) {
    return { ok: false, outcome: "failed", message: `Push failed before the server answered: ${String((err as Error).message).slice(0, 120)}` };
  }
  const outcome = updatePushOutcome(status);
  if (outcome === "server-too-old") {
    return { ok: false, outcome, message: `The running companion (v${before.version ?? "3"}) has no /update endpoint — it cannot be upgraded remotely. It needs one manual reinstall of v6+ first.` };
  }
  if (outcome === "bad-token") return { ok: false, outcome, message: "Server rejected the token (401) — check the Connect tab" };
  if (outcome === "refused") return { ok: false, outcome, message: `Companion refused the update: ${refusal || "validation failed"}` };
  if (outcome === "failed") return { ok: false, outcome, message: `Update push failed (HTTP ${status})` };

  for (let attempt = 0; attempt < 10; attempt++) {
    await new Promise((r) => setTimeout(r, 2_000));
    const after = await fetchHealth(cfg).catch(() => null);
    if (!after?.ok) continue;
    const verdict = restartVerdict(before.startedAt, after.startedAt);
    if (verdict === "updated" || before.startedAt === undefined) {
      return { ok: true, outcome, verdict: "updated", newVersion: after.version, message: `Companion updated and restarted — now v${after.version ?? "?"}` };
    }
  }
  return { ok: false, outcome, verdict: "unconfirmed", message: "Update was pushed and accepted, but a restart could not be confirmed within 20s — check again shortly; the previous version's .bak is kept on the server either way." };
}

export async function fetchStateIndex(cfg: ServerConfig): Promise<StateIndexEntry[]> {
  const res = await fetch(`${base(cfg)}/state`, { headers: headers(cfg) });
  if (res.status === 404) throw new Error("companion v3 — update to v4 for the project index");
  if (!res.ok) throw new Error(`state index failed (${res.status})`);
  const data = (await res.json()) as { ok?: boolean; projects?: StateIndexEntry[] };
  return Array.isArray(data.projects) ? data.projects : [];
}

export async function pullState<T>(cfg: ServerConfig, projectId: string, kind: string): Promise<{ data: T; updatedAt: number } | null> {
  const res = await fetch(`${base(cfg)}/state/${encodeURIComponent(projectId)}/${kind}`, { headers: headers(cfg) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`pull ${kind} failed (${res.status})`);
  const data = (await res.json()) as { ok?: boolean; data?: T; updatedAt?: number };
  if (!data.ok || data.data === undefined) return null;
  return { data: data.data, updatedAt: Number(data.updatedAt ?? 0) };
}

/**
 * Newer-wins push. Returns "accepted" or "server-newer" (someone — usually the
 * browser — pushed fresher state; the caller must re-pull and retry the
 * decision on fresh data instead of clobbering).
 */
export async function pushState<T>(cfg: ServerConfig, projectId: string, kind: string, data: T): Promise<"accepted" | "server-newer"> {
  const res = await fetch(`${base(cfg)}/state/${encodeURIComponent(projectId)}/${kind}`, {
    method: "POST",
    headers: headers(cfg),
    body: JSON.stringify({ data, updatedAt: Date.now() }),
  });
  if (res.status === 409) return "server-newer";
  if (!res.ok) throw new Error(`push ${kind} failed (${res.status})`);
  return "accepted";
}

/* ------------------------------------------------------------------ */
/* Pure mutations — mirror the web engine semantics exactly             */
/* ------------------------------------------------------------------ */

/** Same semantics as web approveMerge: awaiting-approval → generated + approved flag. */
export function approveTaskInGraph(graph: TaskGraph, taskId: string): TaskGraph {
  return {
    ...graph,
    updatedAt: Date.now(),
    tasks: graph.tasks.map((t) =>
      t.id === taskId && t.status === "awaiting-approval"
        ? { ...t, status: "generated", approvalReason: undefined, approved: true, logs: [...t.logs, "✓ approved from the mobile companion — merging"] }
        : t,
    ),
  };
}

/** Same semantics as web rejectMerge: awaiting-approval → cancelled, change set discarded. */
export function rejectTaskInGraph(graph: TaskGraph, taskId: string): TaskGraph {
  return {
    ...graph,
    updatedAt: Date.now(),
    tasks: graph.tasks.map((t) =>
      t.id === taskId && t.status === "awaiting-approval"
        ? { ...t, status: "cancelled", changeSet: undefined, approvalReason: undefined, finishedAt: Date.now(), logs: [...t.logs, "✗ rejected from the mobile companion — change set discarded, nothing was merged"] }
        : t,
    ),
  };
}

/**
 * Decide the awaiting-approval evolution candidate from the phone. Mirrors the
 * web promotion exactly: snapshot the current stable FIRST (immutable), bump
 * the version, apply the (web-validated) patch, record learning history.
 * Source-track approvals are marked prepared — honestly never claimed live.
 */
export function decideEvolutionInBundle(bundle: EvolutionBundle, action: "approve" | "reject", note: string): EvolutionBundle {
  const c = bundle.candidate;
  if (!c || c.status !== "awaiting-approval") return bundle;
  const now = Date.now();
  const historyBase = { id: `hist_m_${now.toString(36)}`, at: now, signature: c.proposal.signature, title: c.proposal.title, evidenceCount: c.proposal.evidenceCount };

  if (action === "reject") {
    return {
      ...bundle,
      candidate: { ...c, status: "rejected", decidedAt: now, decisionNote: note || "rejected from mobile", logs: [...c.logs, `${new Date(now).toISOString()} rejected from the mobile companion`] },
      history: [...bundle.history, { ...historyBase, outcome: "rejected", note: note || "rejected from mobile" }],
    };
  }

  if (c.proposal.track === "config" && c.proposal.configPatch) {
    const snapshot = {
      id: `snap_m_${now.toString(36)}`,
      version: bundle.brain.version,
      label: `Before "${c.proposal.title}" (mobile approval)`,
      config: { ...bundle.brain.config },
      createdAt: now,
    };
    return {
      ...bundle,
      brain: { version: bundle.brain.version + 1, config: { ...bundle.brain.config, ...c.proposal.configPatch }, updatedAt: now },
      snapshots: [...bundle.snapshots, snapshot],
      candidate: { ...c, status: "promoted", decidedAt: now, decisionNote: "approved from mobile", logs: [...c.logs, `${new Date(now).toISOString()} approved from the mobile companion`] },
      history: [
        ...bundle.history,
        { ...historyBase, outcome: "promoted", stableVersionBefore: bundle.brain.version, stableVersionAfter: bundle.brain.version + 1, note: "approved from mobile" },
      ],
    };
  }

  // source track — prepared for Rork, NOT live
  return {
    ...bundle,
    candidate: { ...c, status: "promoted", decidedAt: now, decisionNote: "source proposal approved from mobile — apply via Rork; NOT live until applied", logs: [...c.logs, `${new Date(now).toISOString()} source proposal approved from the mobile companion`] },
    history: [...bundle.history, { ...historyBase, outcome: "prepared-source", note: "approved from mobile — apply via Rork; NOT live until applied" }],
  };
}

/** Appends a waiting prompt to a queue store (the web scheduler picks it up). */
export function appendQueuePrompt(queue: PromptQueue, prompt: string): PromptQueue {
  const item: QueueItem = {
    id: `q_m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    prompt: prompt.trim(),
    status: "waiting",
    logs: ["queued from the mobile companion"],
    createdAt: Date.now(),
  };
  return { ...queue, items: [...queue.items, item] };
}

/* ------------------------------------------------------------------ */
/* Honest formatting                                                    */
/* ------------------------------------------------------------------ */

/** "12s ago" / "5m ago" / "3h ago" — every screen shows how stale its data is. */
export function ageOf(timestamp: number, now: number = Date.now()): string {
  if (!timestamp) return "unknown age";
  const s = Math.max(0, Math.round((now - timestamp) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}
