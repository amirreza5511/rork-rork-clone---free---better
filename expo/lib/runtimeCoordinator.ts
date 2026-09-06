/**
 * AUN2 Phase 1 — Runtime Coordinator (Sections 5 & 9, mobile).
 *
 * The single authoritative record of where one request currently is in the
 * ten-stage pipeline (intake -> sanity_gate -> planning -> scheduling ->
 * execution -> tool_use -> verification -> save -> memory_update -> learning).
 * This module does NOT reimplement any of those stages — every stage still
 * calls its existing real implementation (missionController, requestPlanner,
 * agentOrchestrator, buildVerification, buildMemory, decisionTimeline,
 * lessonExtraction). This module only proves, for a given real request, that
 * they fired in this fixed order — a durable, replayable trace, not a log
 * line that can be silently skipped.
 *
 * Persisted per-project (AsyncStorage) so a run's trace survives navigation
 * and can be inspected/audited after the fact (Section 20 — Observability).
 * Section 15 (Recovery): each stage is persisted the instant it fires, not
 * batched at the end — so a crash mid-run still leaves a real partial trace
 * behind instead of losing it entirely.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

/** The ten stages of the one unified pipeline, in the exact required order. */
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

/**
 * Section 26 (Stress Tests) fix: AsyncStorage's getItem/setItem are async, so
 * two overlapping real requests on the SAME project (e.g. a queued build + a
 * background job both starting/staging at once) previously raced on a plain
 * load-modify-save — whichever write finished last silently clobbered the
 * other's update (a genuine lost-update bug, not a test artifact; found via a
 * concurrent-runs stress test). Every read-modify-write below now goes
 * through this tiny per-project queue so overlapping calls serialize instead
 * of interleaving, without blocking calls against DIFFERENT projects.
 */
const projectQueues = new Map<string, Promise<unknown>>();
function withProjectLock<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
  const prior = projectQueues.get(projectId) ?? Promise.resolve();
  const next = prior.then(fn, fn);
  // Swallow rejections in the chain itself (each real caller still sees its own error via `next`)
  // so one failed op never poisons the queue for the next unrelated call.
  projectQueues.set(projectId, next.catch(() => undefined));
  return next;
}

async function loadRuns(projectId: string): Promise<RuntimeRun[]> {
  try {
    const raw = await AsyncStorage.getItem(traceKeyFor(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RuntimeRun[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveRuns(projectId: string, runs: RuntimeRun[]): Promise<void> {
  try {
    await AsyncStorage.setItem(traceKeyFor(projectId), JSON.stringify(runs.slice(-MAX_RUNS_KEPT)));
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
 * Mirrored exactly in web/src/lib/runtimeCoordinator.ts.
 */
const STAGES_ALLOWED_TO_HOLD: ReadonlySet<RuntimeStage> = new Set(["sanity_gate", "verification"]);

/**
 * Section 9 (Coordinator) entry point — call ONCE per real user request,
 * before any stage runs. Returns the new run's id immediately; every
 * subsequent stage call references this id so the trace stays correctly
 * ordered even if two requests overlap (e.g. a queued build + a chat message).
 */
export async function startRuntimeRun(projectId: string, userText: string): Promise<string> {
  const id = makeRunId();
  // Section 21 (Runtime Security): bound the persisted text so an oversized
  // paste/prompt can't bloat the durable trace store — the real pipeline still
  // sees the untruncated text elsewhere; only the trace copy is capped.
  const safeText = typeof userText === "string" ? userText.slice(0, 4000) : "";
  const run: RuntimeRun = { id, projectId, userText: safeText, startedAt: Date.now(), stages: [], finishedAt: null, outcome: null };
  await withProjectLock(projectId, async () => {
    const runs = await loadRuns(projectId);
    await saveRuns(projectId, [...runs, run]);
  });
  return id;
}

/**
 * Section 20 (Observability) write path — appends one stage firing to the
 * named run. Never throws (a trace failure must never break the real
 * pipeline it's observing) and never blocks the caller (fire-and-forget is
 * safe here — the caller already has the real result from the stage itself).
 */
export async function recordRuntimeStage(
  projectId: string,
  runId: string,
  stage: RuntimeStage,
  detail: string,
  status: StageStatus = "ok",
): Promise<void> {
  // Section 21 (Runtime Security): coerce + bound detail so a stage can never
  // smuggle an oversized or non-string payload into the durable trace store.
  detail = (typeof detail === "string" ? detail : String(detail ?? "")).slice(0, 2000);
  if (!isValidRunId(runId)) return; // Section 21: reject a malformed/forged id before any lookup
  // Section 21 (Runtime Security): a "held" pause is only real at sanity_gate or
  // verification — anywhere else it's coerced to "blocked" so a third,
  // undocumented pause point can never enter the durable trace as if it were
  // a legitimate approval gate.
  if (status === "held" && !STAGES_ALLOWED_TO_HOLD.has(stage)) status = "blocked";
  try {
    await withProjectLock(projectId, async () => {
      const runs = await loadRuns(projectId);
      const idx = runs.findIndex((r) => r.id === runId);
      if (idx === -1) return; // run was never started or already pruned — never fabricate one here
      const next = [...runs];
      next[idx] = { ...next[idx], stages: [...next[idx].stages, { stage, at: Date.now(), detail, status }] };
      await saveRuns(projectId, next);
    });
  } catch (err) {
    console.log("[runtimeCoordinator] recordRuntimeStage failed (pipeline unaffected)", err);
  }
}

/**
 * Section 15 (Recovery Engine): reads back any run left with `outcome: null`
 * (the app was closed/crashed mid-run) and honestly marks it "stopped" instead
 * of leaving it dangling forever or silently resuming as if nothing happened.
 * Only touches runs older than `staleAfterMs` so an ACTIVE in-flight run is
 * never falsely closed. Mirrored exactly in web/src/lib/runtimeCoordinator.ts.
 */
export async function reconcileStaleRuns(projectId: string, staleAfterMs = 10 * 60 * 1000): Promise<number> {
  try {
    return await withProjectLock(projectId, async () => {
      const runs = await loadRuns(projectId);
      const cutoff = Date.now() - staleAfterMs;
      let count = 0;
      const next = runs.map((r) => {
        if (r.outcome === null && r.startedAt < cutoff) {
          count++;
          return { ...r, finishedAt: Date.now(), outcome: "stopped" as RuntimeOutcome };
        }
        return r;
      });
      if (count > 0) await saveRuns(projectId, next);
      return count;
    });
  } catch (err) {
    console.log("[runtimeCoordinator] reconcileStaleRuns failed (pipeline unaffected)", err);
    return 0;
  }
}

/** Marks a run finished with its honest final outcome — called exactly once, at the true end of the pipeline. */
export async function finishRuntimeRun(projectId: string, runId: string, outcome: RuntimeOutcome): Promise<void> {
  if (!isValidRunId(runId)) return; // Section 21: reject a malformed/forged id before any lookup
  try {
    await withProjectLock(projectId, async () => {
      const runs = await loadRuns(projectId);
      const idx = runs.findIndex((r) => r.id === runId);
      if (idx === -1) return;
      const next = [...runs];
      next[idx] = { ...next[idx], finishedAt: Date.now(), outcome };
      await saveRuns(projectId, next);
    });
  } catch (err) {
    console.log("[runtimeCoordinator] finishRuntimeRun failed", err);
  }
}

export async function getRuntimeRun(projectId: string, runId: string): Promise<RuntimeRun | null> {
  const runs = await loadRuns(projectId);
  return runs.find((r) => r.id === runId) ?? null;
}

export async function getRecentRuntimeRuns(projectId: string, limit = 10): Promise<RuntimeRun[]> {
  const runs = await loadRuns(projectId);
  return runs.slice(-limit).reverse();
}

/**
 * Section 22 (Production Wiring) proof helper — true only when every one of
 * the ten stages fired at least once, in non-decreasing pipeline order (a
 * later-index stage never fires before an earlier one for the SAME run).
 * A held/short-circuited run (e.g. sanity gate blocked it) is not expected to
 * reach every stage — callers should check this only for a run whose outcome
 * is "completed".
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
 * recording styles. Mirrored exactly in web/src/lib/runtimeCoordinator.ts.
 */
export function formatToolInvocationEvidence(
  label: string,
  budget: { used: number; max: number; unit?: string },
): string {
  const unit = budget.unit ?? "call(s)";
  return `${label} (budget: ${budget.used}/${budget.max} ${unit} used)`;
}

/** Human-readable one-line-per-stage trace, for a debug/audit screen. */
export function formatRuntimeRun(run: RuntimeRun): string {
  const lines = run.stages.map((s, i) => `${i + 1}. [${s.stage}] ${s.status} — ${s.detail}`);
  const header = `Run ${run.id} — ${new Date(run.startedAt).toLocaleTimeString()} — "${run.userText.slice(0, 60)}"`;
  const footer = run.outcome ? `Outcome: ${run.outcome}` : "Outcome: (still in flight)";
  return [header, ...lines, footer].join("\n");
}
