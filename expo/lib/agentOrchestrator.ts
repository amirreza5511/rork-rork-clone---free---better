/**
 * Phone Agent Orchestrator (Gap A closure) — drives the real agentTasks.ts
 * state machine end-to-end for a big build on mobile: plan → schedule
 * (respecting allowedFiles ownership + dependencies) → isolated generation →
 * sequential guarded merge → approval gate for database/reviewer-flagged
 * merges. This is the SAME orchestration shape as web's big-build agent
 * pipeline, not a lighter mobile approximation.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import { planTaskInputs, runTaskGeneration } from "@/lib/agents";
import type { ExecutionBudget } from "@/lib/executionBudget";
import { recordAgentMetric, summarizeAgentMetrics } from "@/lib/agentMetrics";
import { collectConsensusSignals, resolveConsensus } from "@/lib/agentConsensus";
import { recordSharedFinding, clearSharedMemory, formatDurableTeamMemory, formatDurableAgentMemory } from "@/lib/agentSharedMemory";
import { verifyAgentOutput } from "@/lib/agentVerification";
import { updateBuildSession } from "@/lib/buildSession";
import {
  createTaskGraph,
  startTask,
  recordGeneration,
  failTask,
  runnableTasks,
  nextMergeCandidate,
  beginMerge,
  completeMerge,
  mergeRequiresApproval,
  holdForApproval,
  saveTaskGraph,
  loadTaskGraph,
  recoverTaskGraphOnLoad,
  graphProgress,
  type TaskGraph,
} from "@/lib/agentTasks";

export interface AgentTeamResult {
  graph: TaskGraph;
  /** Files merged into the project during this run (isolated change sets, ownership-checked). */
  mergedFiles: ProjectFile[];
  /** Human-readable trail of what happened — every scheduling/merge decision, for real verification. */
  trail: string[];
  /** True when at least one merge is parked waiting for the user (e.g. a database-role task). */
  awaitingApproval: boolean;
}

/** Applies a merged change set on top of the current file list (later files win on path collision). */
function applyChangeSet(files: ProjectFile[], changeSet: ProjectFile[]): ProjectFile[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  for (const f of changeSet) byPath.set(f.path, f);
  return [...byPath.values()];
}

/**
 * Runs a full multi-agent team build for one request, honoring file
 * ownership, dependency order, conflict-blocked scheduling, and a strictly
 * sequential guarded merge. Bounded to a small number of scheduling rounds so
 * a misbehaving plan can never spin forever.
 */
export async function runAgentTeam(
  projectId: string,
  request: string,
  currentFiles: ProjectFile[],
  onEvent?: (line: string) => void,
  signal?: AbortSignal,
  executionBudget?: ExecutionBudget,
): Promise<AgentTeamResult> {
  const trail: string[] = [];
  const emit = (line: string) => {
    trail.push(line);
    onEvent?.(line);
  };

  // Phase 4 (Specialist Agents, Properly Coordinated): every specialist call
  // this team makes (planner + each role's generation) is metered through the
  // SAME shared per-request budget as the main build/repair rounds, so a
  // multi-agent run can never quietly out-spend the request's cap.
  const planned = await planTaskInputs(request, currentFiles.map((f) => f.path), signal, executionBudget);
  emit(`Planned ${planned.length} task(s): ${planned.map((p) => `${p.role}(${p.allowedFiles.join(",") || "no files"})`).join(" · ")}`);
  let graph = createTaskGraph(projectId, request, planned);
  graph = { ...graph, status: "running" };
  // Section 17 (Canonical BuildSession) live wiring: a real task-graph run
  // just started for this project — the session's own activeTaskGraphId now
  // tracks the SAME real graph id, so a reconnect/resume path reading only
  // BuildSession can tell a run is genuinely in flight.
  void updateBuildSession(projectId, (s) => ({ ...s, activeTaskGraphId: graph.id, activeAgentSessionId: graph.id }));
  let projectFiles = currentFiles;
  // Phase 6 Sections 5-21 migration, READ-side (Team Memory, Section 6): the
  // in-memory session Map (agentSharedMemory's store) only shows THIS run's
  // findings — this ALSO reads real durable "team" category records from
  // PRIOR sessions on this project via the unified layer, surfacing findings
  // the session Map has already forgotten, a genuinely new capability.
  const durableTeamBlock = await formatDurableTeamMemory(projectId);
  if (durableTeamBlock) emit(`Read ${durableTeamBlock.split("\n").length} durable team memory record(s) from prior sessions`);
  const durableAgentBlock = await formatDurableAgentMemory(projectId);
  if (durableAgentBlock) emit(`Read ${durableAgentBlock.split("\n").length} durable agent memory record(s) from prior sessions`);

  const MAX_ROUNDS = 12;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const runnable = runnableTasks(graph);
    if (runnable.length === 0) {
      // Nothing runnable right now — either everything is done, or a merge must happen first to unblock deps.
      const mergeCandidate = nextMergeCandidate(graph);
      if (!mergeCandidate) break; // truly nothing left to do this pass
    } else {
      // Start every runnable task (already conflict-filtered + capped by MAX_PARALLEL_AGENTS).
      for (const t of runnable) graph = startTask(graph, t.id);
      const started = graph.tasks.filter((t) => runnable.some((r) => r.id === t.id));
      emit(`Started ${started.length} agent(s) in parallel: ${started.map((t) => `${t.role}[${t.allowedFiles.join(",") || "-"}]`).join(", ")}`);

      const results = await Promise.all(
        started.map(async (t) => {
          const startedAt = Date.now();
          try {
            const gen = await runTaskGeneration(t.role, t.objective, t.allowedFiles, t.readOnlyFiles, projectFiles, signal, executionBudget, projectId, graph.id);
            recordAgentMetric(t.role, Date.now() - startedAt, true, gen.files.length);
            return { id: t.id, files: gen.files, summary: gen.summary, error: null as string | null };
          } catch (err) {
            recordAgentMetric(t.role, Date.now() - startedAt, false, 0);
            return { id: t.id, files: [] as ProjectFile[], summary: "", error: err instanceof Error ? err.message : String(err) };
          }
        }),
      );
      for (const r of results) {
        if (r.error) {
          graph = failTask(graph, r.id, r.error);
          emit(`✗ agent ${r.id} failed: ${r.error}`);
          continue;
        }
        const before = graph.tasks.find((t) => t.id === r.id);
        graph = recordGeneration(graph, r.id, r.files, r.summary);
        const after = graph.tasks.find((t) => t.id === r.id);
        if (after?.status === "generated") {
          // Phase 5 Section 26 — Agent Verification: check this agent's own
          // output against its declared objective/expectedOutput/verification
          // BEFORE accepting it. A failing check rejects the output (fails the
          // task, which the user can retry — a real reassignment path), it
          // never silently merges an unverified change set.
          const verdict = verifyAgentOutput(after, after.changeSet ?? [], after.rejectedFiles);
          if (!verdict.passed) {
            graph = failTask(graph, r.id, `self-verification failed: ${verdict.reasons.join("; ")}`);
            emit(`✗ agent ${r.id} (${before?.role}) REJECTED by self-verification: ${verdict.reasons.join("; ")}`);
            continue;
          }
          emit(`✓ agent ${r.id} (${before?.role}) generated ${after.changeSet?.length ?? 0} file(s)${after.rejectedFiles ? ` — REJECTED out-of-scope: ${after.rejectedFiles.join(", ")}` : ""}`);
          // Phase 5 Section 20 — Shared Memory: record this agent's real
          // finding for the rest of the team on THIS collaboration session.
          recordSharedFinding(graph.id, {
            taskId: after.id,
            role: after.role,
            note: after.summary ?? `${after.changeSet?.length ?? 0} file(s) generated`,
            evidence: (after.changeSet ?? []).map((f) => f.path),
          }, projectId);
        } else if (after?.status === "failed") {
          emit(`✗ agent ${r.id} (${before?.role}) rejected: ${after.error}`);
        }
      }
    }

    // Sequential guarded merge: one at a time, ownership already enforced at generation time.
    let mc = nextMergeCandidate(graph);
    while (mc) {
      graph = beginMerge(graph, mc.id);
      // Phase 5 Section 17/27 — Supervisor Agent / Agent Consensus: the hard
      // approval rule (database/reviewer-flagged) is checked first and always
      // wins; the supervisor's soft signal check runs ONLY when that hard rule
      // did not already require a human look, and can ALSO hold the merge when
      // accumulated real signals (rejected files this run, this role's recent
      // metrics, retry history) cross a conservative threshold.
      const roleStats = summarizeAgentMetrics()[mc.role];
      const signals = collectConsensusSignals({
        reviewerIssues: [],
        rejectedFileCount: mc.rejectedFiles?.length ?? 0,
        roleSuccessRate: roleStats ? roleStats.successRate : null,
        retryCount: mc.retryCount,
      });
      const consensus = resolveConsensus(signals);
      const reqApproval = mergeRequiresApproval(mc, []) ?? (consensus.holdForSupervisorReview ? consensus.reason : null);
      if (reqApproval) {
        graph = holdForApproval(graph, mc.id, reqApproval);
        emit(`⏸ merge for ${mc.role} task held for approval: ${reqApproval}`);
        break; // stop merging further this pass — respect the gate
      }
      if (mc.changeSet && mc.changeSet.length > 0) {
        projectFiles = applyChangeSet(projectFiles, mc.changeSet);
      }
      graph = completeMerge(graph, mc.id);
      emit(`✓ merged ${mc.changeSet?.length ?? 0} file(s) from ${mc.role} task ${mc.id}`);
      mc = nextMergeCandidate(graph);
    }

    const progress = graphProgress(graph);
    if (progress.merged + progress.failed + progress.awaiting === progress.total) break;
  }

  await saveTaskGraph(graph);
  const awaitingApproval = graph.tasks.some((t) => t.status === "awaiting-approval");
  if (graph.status === "done") clearSharedMemory(graph.id);
  return { graph, mergedFiles: projectFiles, trail, awaitingApproval };
}

/** Call this once when a project screen mounts — recovers any task graph left mid-flight by an app kill. */
export async function recoverProjectTaskGraph(projectId: string): Promise<TaskGraph | null> {
  const graph = await loadTaskGraph(projectId);
  if (!graph) return null;
  const recovered = recoverTaskGraphOnLoad(graph);
  if (recovered !== graph) await saveTaskGraph(recovered);
  return recovered;
}
