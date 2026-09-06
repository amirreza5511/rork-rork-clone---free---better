/**
 * AUN2 Phase 1 — Runtime Coordinator (Sections 5 & 9, web mirror).
 *
 * Web-side twin of expo/lib/runtimeCoordinator.ts — same ten-stage contract,
 * same persisted-per-stage semantics, same non-throwing/never-blocking rules.
 * Uses localStorage instead of AsyncStorage since that's this platform's real
 * persistence primitive (mirrors the pattern already used by web's
 * projectMemory.ts / decisionTimeline equivalents). This module does NOT
 * reimplement any pipeline stage — missionController, requestPlanner,
 * aiEngine's scheduling/execution, buildVerification, projectMemory, and
 * lessonExtraction remain the real implementations; this only proves they
 * fired, in order, for a given real request (Section 20 — Observability,
 * Section 15 — Recovery via immediate per-stage persistence).
 */
import { recordUnifiedMemory } from "./memoryUnification";

export const RUNTIME_STAGES = [
  "intake",
  "sanity_gate",
  "planning",
  "scheduling",
  "execution",
  "tool_use",
  "verification",
  "save",
  "memory_update",
  "learning",
] as const;
export type RuntimeStage = (typeof RUNTIME_STAGES)[number];

export type StageStatus = "ok" | "skipped" | "blocked" | "held";

export interface StageRecord {
  stage: RuntimeStage;
  at: number;
  detail: string;
  status: StageStatus;
}

export type RuntimeOutcome =
  | "completed"
  | "held_for_confirmation"
  | "held_for_clarification"
  | "held_for_approval"
  | "stopped"
  | "error";

export interface RuntimeRun {
  id: string;
  projectId: string;
  userText: string;
  startedAt: number;
  stages: StageRecord[];
  finishedAt: number | null;
  outcome: RuntimeOutcome | null;
}

const traceKeyFor = (projectId: string): string => `aun.runtime.trace.${projectId}`;
const MAX_RUNS_KEPT = 40;

function loadRuns(projectId: string): RuntimeRun[] {
  try {
    const raw = localStorage.getItem(traceKeyFor(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RuntimeRun[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRuns(projectId: string, runs: RuntimeRun[]): void {
  try {
    localStorage.setItem(traceKeyFor(projectId), JSON.stringify(runs.slice(-MAX_RUNS_KEPT)));
  } catch (err) {
    console.log("[runtimeCoordinator] failed to persist trace (run itself unaffected)", err);
  }
}

function makeRunId(): string {
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Section 21 (Runtime Security) input-side validation: rejects a malformed or
 * forged runId BEFORE it's ever used to search the trace store, instead of
 * only relying on the "not found" no-op fallback below. Every real run id this
 * coordinator issues matches this exact shape (see makeRunId above).
 */
function isValidRunId(runId: unknown): runId is string {
  return typeof runId === "string" && /^run_[a-z0-9]+_[a-z0-9]{6}$/.test(runId);
}

/**
 * Section 21 (Runtime Security) approval-gate-bypass proof: the ONLY two real
 * places a run is allowed to pause for the user are the sanity gate (before
 * generation) and the post-generation scope-drift check (verification) — both
 * enforced elsewhere in the app. This is the coordinator-level guard that
 * makes a THIRD, undocumented pause point structurally impossible: a "held"
 * status recorded against any other stage is a bug, not a new gate, so it is
 * rejected here rather than silently accepted into the durable trace.
 */
const STAGES_ALLOWED_TO_HOLD: ReadonlySet<RuntimeStage> = new Set(["sanity_gate", "verification"]);

/**
 * Section 9 (Coordinator) entry point — call ONCE per real user request, before any stage runs.
 * Section 21 (Runtime Security): userText is bounded before it's ever persisted — an
 * unexpectedly huge paste/prompt injection attempt can't bloat the trace store or be
 * replayed at full size; the run itself still sees the real, untruncated text elsewhere.
 */
export function startRuntimeRun(projectId: string, userText: string): string {
  const id = makeRunId();
  const safeText = typeof userText === "string" ? userText.slice(0, 4000) : "";
  const run: RuntimeRun = { id, projectId, userText: safeText, startedAt: Date.now(), stages: [], finishedAt: null, outcome: null };
  saveRuns(projectId, [...loadRuns(projectId), run]);
  return id;
}

/** Section 20 write path — never throws, never blocks the caller. */
/** Section 21 (Runtime Security): detail is bounded and coerced to a string so a stage
 * can never smuggle an oversized or non-string payload into the durable trace store. */
export function recordRuntimeStage(
  projectId: string,
  runId: string,
  stage: RuntimeStage,
  detail: string,
  status: StageStatus = "ok",
): void {
  detail = (typeof detail === "string" ? detail : String(detail ?? "")).slice(0, 2000);
  if (!isValidRunId(runId)) return; // Section 21: reject a malformed/forged id before any lookup
  // Section 21 (Runtime Security): a "held" pause is only real at sanity_gate or
  // verification — anywhere else it's coerced to "blocked" so a third,
  // undocumented pause point can never enter the durable trace as if it were
  // a legitimate approval gate.
  if (status === "held" && !STAGES_ALLOWED_TO_HOLD.has(stage)) status = "blocked";
  try {
    const runs = loadRuns(projectId);
    const idx = runs.findIndex((r) => r.id === runId);
    if (idx === -1) return; // run was never started or already pruned — never fabricate one here
    const next = [...runs];
    next[idx] = { ...next[idx], stages: [...next[idx].stages, { stage, at: Date.now(), detail, status }] };
    saveRuns(projectId, next);
    // Phase 6 Sections 5-21 migration (Runtime/Build Memory): the "save" stage
    // is the one real, unambiguous "a build/commit event happened" signal in
    // this coordinator — dual-write it as its own "runtime" category unified
    // record, additive only, never altering the trace itself above.
    if (stage === "save") recordUnifiedMemory(projectId, "runtime", detail, "runtimeCoordinator.recordRuntimeStage(save)", 0.7);
  } catch (err) {
    console.log("[runtimeCoordinator] recordRuntimeStage failed (pipeline unaffected)", err);
  }
}

/**
 * Section 15 (Recovery Engine): reads back any run left with `outcome: null`
 * (the app was closed/crashed mid-run) and honestly marks it "stopped" instead
 * of leaving it dangling forever or silently resuming as if nothing happened.
 * Only touches runs older than `staleAfterMs` so an ACTIVE in-flight run
 * (e.g. a background job still genuinely running) is never falsely closed.
 * Returns how many stale runs were reconciled, for the caller to log/report.
 */
export function reconcileStaleRuns(projectId: string, staleAfterMs = 10 * 60 * 1000): number {
  try {
    const runs = loadRuns(projectId);
    const cutoff = Date.now() - staleAfterMs;
    let count = 0;
    const next = runs.map((r) => {
      if (r.outcome === null && r.startedAt < cutoff) {
        count++;
        return { ...r, finishedAt: Date.now(), outcome: "stopped" as RuntimeOutcome };
      }
      return r;
    });
    if (count > 0) saveRuns(projectId, next);
    return count;
  } catch (err) {
    console.log("[runtimeCoordinator] reconcileStaleRuns failed (pipeline unaffected)", err);
    return 0;
  }
}

/** Marks a run finished with its honest final outcome — called exactly once, at the true end of the pipeline. */
export function finishRuntimeRun(projectId: string, runId: string, outcome: RuntimeOutcome): void {
  if (!isValidRunId(runId)) return; // Section 21: reject a malformed/forged id before any lookup
  try {
    const runs = loadRuns(projectId);
    const idx = runs.findIndex((r) => r.id === runId);
    if (idx === -1) return;
    const next = [...runs];
    next[idx] = { ...next[idx], finishedAt: Date.now(), outcome };
    saveRuns(projectId, next);
  } catch (err) {
    console.log("[runtimeCoordinator] finishRuntimeRun failed", err);
  }
}

export function getRuntimeRun(projectId: string, runId: string): RuntimeRun | null {
  return loadRuns(projectId).find((r) => r.id === runId) ?? null;
}

export function getRecentRuntimeRuns(projectId: string, limit = 10): RuntimeRun[] {
  return loadRuns(projectId).slice(-limit).reverse();
}

/**
 * Section 22 proof helper — true only when every recorded stage fired in
 * non-decreasing pipeline order for this run. A held/short-circuited run is
 * not expected to reach every stage — callers should only require full
 * ten-stage coverage when outcome is "completed".
 */
export function verifiesFullPipelineOrder(run: RuntimeRun): { ok: boolean; reason: string } {
  let lastIndex = -1;
  for (const s of run.stages) {
    const idx = RUNTIME_STAGES.indexOf(s.stage);
    if (idx < lastIndex) {
      return { ok: false, reason: `Stage "${s.stage}" fired out of order (after a later stage already ran)` };
    }
    lastIndex = idx;
  }
  return { ok: true, reason: "All recorded stages fired in non-decreasing pipeline order" };
}

/**
 * Section 12 (Tool Invocation Runtime) — the ONE shared evidence format every
 * tool-like call on this platform must use when recording its `tool_use`
 * stage, so two call sites can never silently diverge into two different
 * recording styles. Mirrored exactly in expo/lib/runtimeCoordinator.ts.
 */
export function formatToolInvocationEvidence(
  label: string,
  budget: { used: number; max: number; unit?: string },
): string {
  const unit = budget.unit ?? "call(s)";
  return `${label} (budget: ${budget.used}/${budget.max} ${unit} used)`;
}

/** Human-readable one-line-per-stage trace, for a debug/audit surface. */
export function formatRuntimeRun(run: RuntimeRun): string {
  const lines = run.stages.map((s, i) => `${i + 1}. [${s.stage}] ${s.status} — ${s.detail}`);
  const header = `Run ${run.id} — ${new Date(run.startedAt).toLocaleTimeString()} — "${run.userText.slice(0, 60)}"`;
  const footer = run.outcome ? `Outcome: ${run.outcome}` : "Outcome: (still in flight)";
  return [header, ...lines, footer].join("\n");
}
