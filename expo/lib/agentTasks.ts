/**
 * Phone Agent Tasks (Gap A closure) — pure task-graph engine, ported 1:1 from
 * web/src/lib/agentTasks.ts so mobile orchestration has the SAME real
 * ownership model, not a lighter approximation:
 *  - each task declares objective, dependencies, allowed files, read-only files
 *  - tasks touching the SAME files run sequentially; up to MAX_PARALLEL_AGENTS
 *    non-conflicting generations run "in parallel" (mobile runs them with
 *    Promise.all within a scheduling pass, same conflict rule as web)
 *  - merges are ALWAYS one at a time (nextMergeCandidate is null while any
 *    task is merging)
 *  - agents work in ISOLATED change sets — nothing touches the project until
 *    merge time; out-of-scope files are REJECTED at generation time
 *  - a failed required task blocks its dependents (transitively); failed
 *    tasks retry independently and retrying unblocks dependents
 *  - database-role merges (and reviewer-flagged merges) require explicit
 *    user approval — same rule as web
 *  - reload/app-kill recovery is honest: mirrors web's recoverTaskGraphOnLoad
 *  - duplicate prevention: state transitions are no-ops from wrong states
 *
 * This file is intentionally a byte-for-byte logic port (not a "mobile-lite"
 * reinterpretation) — there is no platform restriction that justifies a
 * weaker model on the phone; AsyncStorage replaces localStorage for persistence.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ProjectFile } from "@/lib/buildProjects";

export type TaskRole =
  | "researcher"
  | "frontend"
  | "backend"
  | "database"
  | "tester"
  | "debugger"
  | "reviewer"
  | "architect"
  | "api"
  | "devops"
  | "security"
  | "documentation"
  | "visual_critic"
  | "browser_verifier"
  | "creative_director"
  | "brand_strategy"
  | "ux_research"
  | "information_architecture"
  | "ui_design"
  | "experience_3d"
  | "motion_design"
  | "accessibility"
  | "seo"
  | "performance"
  | "content_strategy"
  | "copywriting"
  | "qa"
  | "deployment";

export const TASK_ROLES: TaskRole[] = [
  "researcher",
  "frontend",
  "backend",
  "database",
  "tester",
  "debugger",
  "reviewer",
  "architect",
  "api",
  "devops",
  "security",
  "documentation",
  "visual_critic",
  "browser_verifier",
  "creative_director",
  "brand_strategy",
  "ux_research",
  "information_architecture",
  "ui_design",
  "experience_3d",
  "motion_design",
  "accessibility",
  "seo",
  "performance",
  "content_strategy",
  "copywriting",
  "qa",
  "deployment",
];

/** Roles that only produce a report/advisory (no file ownership required) — same rule as researcher/reviewer/tester. */
const ADVISORY_ROLES: TaskRole[] = [
  "researcher",
  "reviewer",
  "tester",
  "architect",
  "security",
  "visual_critic",
  "browser_verifier",
  "creative_director",
  "brand_strategy",
  "ux_research",
  "information_architecture",
  "accessibility",
  "seo",
  "performance",
  "content_strategy",
  "copywriting",
  "qa",
];

export type TaskStatus =
  | "pending"
  | "running"
  | "generated"
  | "awaiting-approval"
  | "merging"
  | "merged"
  | "failed"
  | "blocked"
  | "cancelled";

export interface AgentTask {
  id: string;
  role: TaskRole;
  objective: string;
  dependsOn: string[];
  /** Files this task may CREATE or MODIFY — its isolated change set is clamped to these. */
  allowedFiles: string[];
  /** Files the agent may read for context but must never output. */
  readOnlyFiles: string[];
  expectedOutput: string;
  verification: string;
  status: TaskStatus;
  retryCount: number;
  /** Isolated change set — applied to the project ONLY at merge time. */
  changeSet?: ProjectFile[];
  /** One-line structured result from the agent (no free-form chatter). */
  summary?: string;
  /** Out-of-scope files the agent tried to write — rejected, kept as evidence. */
  rejectedFiles?: string[];
  /** Set when a verified merge is waiting for the user's explicit approval. */
  approvalReason?: string;
  /** True after the user explicitly approved this merge — the approval gate is skipped on the re-merge. */
  approved?: boolean;
  logs: string[];
  error?: string;
  startedAt?: number;
  finishedAt?: number;
}

export interface TaskGraph {
  id: string;
  projectId: string;
  request: string;
  status: "draft" | "running" | "paused" | "done";
  tasks: AgentTask[];
  createdAt: number;
  updatedAt: number;
}

/** Parallel-generation cap — the ONLY exception to one-workspace-owner (merges stay sequential). */
export const MAX_PARALLEL_AGENTS = 2;

let idCounter = 0;
function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

function now(): number {
  return Date.now();
}

function touch(graph: TaskGraph, tasks: AgentTask[]): TaskGraph {
  return { ...graph, tasks, updatedAt: now() };
}

function log(task: AgentTask, line: string): AgentTask {
  return { ...task, logs: [...task.logs, `${new Date().toLocaleTimeString(undefined, { hour12: false })} ${line}`].slice(-40) };
}

/* ------------------- */
/* Creation/validation */
/* ------------------- */

export interface PlannedTaskInput {
  role: TaskRole;
  objective: string;
  dependsOn: number[];
  allowedFiles: string[];
  readOnlyFiles: string[];
  expectedOutput: string;
  verification: string;
}

/** Validates planned tasks: known roles, in-range dependencies, no cycles, non-empty objective/allowedFiles. */
export function validatePlannedTasks(tasks: PlannedTaskInput[]): string[] {
  const problems: string[] = [];
  if (tasks.length === 0) problems.push("the planner produced zero tasks");
  if (tasks.length > 8) problems.push(`too many tasks (${tasks.length} > 8)`);
  tasks.forEach((t, i) => {
    if (!TASK_ROLES.includes(t.role)) problems.push(`task ${i + 1}: unknown role "${t.role}"`);
    if (!t.objective.trim()) problems.push(`task ${i + 1}: empty objective`);
    if (t.allowedFiles.length === 0 && !ADVISORY_ROLES.includes(t.role)) {
      problems.push(`task ${i + 1} (${t.role}): no allowed files declared`);
    }
    for (const d of t.dependsOn) {
      if (d < 0 || d >= tasks.length) problems.push(`task ${i + 1}: dependency index ${d} out of range`);
      if (d === i) problems.push(`task ${i + 1}: depends on itself`);
    }
  });
  const state = new Array<number>(tasks.length).fill(0);
  const visit = (i: number): boolean => {
    if (state[i] === 1) return false;
    if (state[i] === 2) return true;
    state[i] = 1;
    for (const d of tasks[i].dependsOn) {
      if (d >= 0 && d < tasks.length && !visit(d)) return false;
    }
    state[i] = 2;
    return true;
  };
  for (let i = 0; i < tasks.length; i++) {
    if (!visit(i)) {
      problems.push("dependency cycle detected");
      break;
    }
  }
  return problems;
}

export function createTaskGraph(projectId: string, request: string, planned: PlannedTaskInput[]): TaskGraph {
  const ids = planned.map(() => makeId("task"));
  const tasks: AgentTask[] = planned.map((p, i) => ({
    id: ids[i],
    role: p.role,
    objective: p.objective.trim().slice(0, 300),
    dependsOn: p.dependsOn.filter((d) => d >= 0 && d < planned.length && d !== i).map((d) => ids[d]),
    allowedFiles: [...new Set(p.allowedFiles.map((f) => f.trim()).filter(Boolean))].slice(0, 8),
    readOnlyFiles: [...new Set(p.readOnlyFiles.map((f) => f.trim()).filter(Boolean))].slice(0, 8),
    expectedOutput: p.expectedOutput.trim().slice(0, 200),
    verification: p.verification.trim().slice(0, 200),
    status: "pending",
    retryCount: 0,
    logs: [],
  }));
  return { id: makeId("graph"), projectId, request: request.slice(0, 500), status: "draft", tasks, createdAt: now(), updatedAt: now() };
}

/* ---------- */
/* Scheduling */
/* ---------- */

/** True when two tasks may NOT run in parallel (they own overlapping files) — the ownership-conflict rule. */
export function tasksConflict(a: AgentTask, b: AgentTask): boolean {
  const set = new Set(a.allowedFiles);
  return b.allowedFiles.some((f) => set.has(f));
}

const OWNING_STATUSES: TaskStatus[] = ["running", "generated", "awaiting-approval", "merging"];

/** Tasks that may START now: pending, every dependency merged, no file conflict with any file-owning task. */
export function runnableTasks(graph: TaskGraph): AgentTask[] {
  if (graph.status !== "running") return [];
  const byId = new Map(graph.tasks.map((t) => [t.id, t]));
  const owners = graph.tasks.filter((t) => OWNING_STATUSES.includes(t.status));
  const runningCount = graph.tasks.filter((t) => t.status === "running").length;
  const slots = MAX_PARALLEL_AGENTS - runningCount;
  if (slots <= 0) return [];
  const out: AgentTask[] = [];
  for (const task of graph.tasks) {
    if (out.length >= slots) break;
    if (task.status !== "pending") continue;
    const depsMerged = task.dependsOn.every((d) => byId.get(d)?.status === "merged");
    if (!depsMerged) continue;
    if (owners.some((o) => tasksConflict(o, task))) continue;
    if (out.some((o) => tasksConflict(o, task))) continue;
    out.push(task);
  }
  return out;
}

/** pending → running. No-op from any other state (duplicate prevention). */
export function startTask(graph: TaskGraph, id: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status !== "pending") return graph;
  return touch(
    graph,
    graph.tasks.map((t) =>
      t.id === id ? log({ ...t, status: "running", startedAt: now(), error: undefined }, `▶ agent started (attempt ${t.retryCount + 1})`) : t,
    ),
  );
}

/* ----------------------- */
/* Generation → change set */
/* ----------------------- */

/**
 * Records an agent's generation as an ISOLATED change set. Files outside
 * allowedFiles are REJECTED (kept as evidence, never merged) — this is the
 * "guarded writes outside assigned files" requirement.
 */
export function recordGeneration(graph: TaskGraph, id: string, files: ProjectFile[], summary: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status !== "running") return graph;
  const allowed = new Set(task.allowedFiles);
  const inScope = files.filter((f) => allowed.has(f.path));
  const rejected = files.filter((f) => !allowed.has(f.path)).map((f) => f.path);
  if (inScope.length === 0) {
    const reason =
      files.length === 0
        ? "agent produced no file blocks"
        : `every produced file was OUT OF SCOPE (${rejected.join(", ")}) — the change set was rejected`;
    return failTask(graph, id, reason);
  }
  return touch(
    graph,
    graph.tasks.map((t) =>
      t.id === id
        ? log(
            {
              ...t,
              status: "generated",
              changeSet: inScope,
              summary: summary.trim().slice(0, 200) || `${inScope.length} file(s) generated`,
              rejectedFiles: rejected.length > 0 ? rejected : undefined,
              finishedAt: now(),
            },
            `✓ generated ${inScope.length} file(s)${rejected.length > 0 ? ` — REJECTED ${rejected.length} out-of-scope: ${rejected.join(", ")}` : ""}`,
          )
        : t,
    ),
  );
}

/* ------------------ */
/* Failure & blocking */
/* ------------------ */

export function dependentsOf(graph: TaskGraph, id: string): string[] {
  const out = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of graph.tasks) {
      if (out.has(t.id)) continue;
      if (t.dependsOn.some((d) => d === id || out.has(d))) {
        out.add(t.id);
        grew = true;
      }
    }
  }
  return [...out];
}

export function failTask(graph: TaskGraph, id: string, error: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status === "merged" || task.status === "failed") return graph;
  const blocked = new Set(dependentsOf(graph, id));
  return touch(
    graph,
    graph.tasks.map((t) => {
      if (t.id === id) {
        return log({ ...t, status: "failed", error: error.slice(0, 300), finishedAt: now() }, `✗ failed: ${error.slice(0, 160)}`);
      }
      if (blocked.has(t.id) && (t.status === "pending" || t.status === "blocked")) {
        return log({ ...t, status: "blocked", error: `blocked — required task "${task.objective.slice(0, 60)}" failed` }, "⛔ blocked by a failed dependency");
      }
      return t;
    }),
  );
}

export function retryTask(graph: TaskGraph, id: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || (task.status !== "failed" && task.status !== "cancelled")) return graph;
  let tasks = graph.tasks.map((t) =>
    t.id === id
      ? log(
          { ...t, status: "pending" as TaskStatus, retryCount: t.retryCount + 1, changeSet: undefined, summary: undefined, error: undefined, approvalReason: undefined, approved: undefined, finishedAt: undefined },
          `↻ retry ${t.retryCount + 1} — fresh attempt, previous change set discarded`,
        )
      : t,
  );
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const hasFailedAncestor = (t: AgentTask, seen = new Set<string>()): boolean => {
    for (const d of t.dependsOn) {
      if (seen.has(d)) continue;
      seen.add(d);
      const dep = byId.get(d);
      if (!dep) continue;
      if (dep.status === "failed" || dep.status === "cancelled") return true;
      if (hasFailedAncestor(dep, seen)) return true;
    }
    return false;
  };
  tasks = tasks.map((t) => (t.status === "blocked" && !hasFailedAncestor(t) ? { ...t, status: "pending", error: undefined } : t));
  return touch(graph, tasks);
}

/* ------------- */
/* Merge pipeline */
/* ------------- */

export function nextMergeCandidate(graph: TaskGraph): AgentTask | null {
  if (graph.tasks.some((t) => t.status === "merging")) return null;
  return graph.tasks.find((t) => t.status === "generated") ?? null;
}

export function beginMerge(graph: TaskGraph, id: string): TaskGraph {
  if (graph.tasks.some((t) => t.status === "merging")) return graph;
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status !== "generated") return graph;
  return touch(graph, graph.tasks.map((t) => (t.id === id ? log({ ...t, status: "merging" }, "⇢ merge started (checkpoint taken first)") : t)));
}

/** Database-role merges ALWAYS need explicit approval; reviewer-flagged merges too — same rule as web. */
export function mergeRequiresApproval(task: AgentTask, reviewerIssues: string[]): string | null {
  if (task.role === "database") return "database changes always require your explicit approval";
  if (task.role === "security") return "security-flagged changes always require your explicit approval";
  if (reviewerIssues.length > 0) return `Reviewer flagged: ${reviewerIssues.slice(0, 3).join(" · ")}`;
  return null;
}

export function holdForApproval(graph: TaskGraph, id: string, reason: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status !== "merging") return graph;
  return touch(
    graph,
    graph.tasks.map((t) => (t.id === id ? log({ ...t, status: "awaiting-approval", approvalReason: reason.slice(0, 250) }, `⏸ waiting for your approval: ${reason.slice(0, 120)}`) : t)),
  );
}

export function approveMerge(graph: TaskGraph, id: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status !== "awaiting-approval") return graph;
  return touch(
    graph,
    graph.tasks.map((t) => (t.id === id ? log({ ...t, status: "generated", approvalReason: undefined, approved: true }, "✓ approved by user — merging") : t)),
  );
}

export function rejectMerge(graph: TaskGraph, id: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status !== "awaiting-approval") return graph;
  const blocked = new Set(dependentsOf(graph, id));
  return touch(
    graph,
    graph.tasks.map((t) => {
      if (t.id === id) return log({ ...t, status: "cancelled", changeSet: undefined, approvalReason: undefined, finishedAt: now() }, "✗ rejected by user — change set discarded, nothing was merged");
      if (blocked.has(t.id) && (t.status === "pending" || t.status === "blocked")) {
        return log({ ...t, status: "blocked", error: "blocked — a required merge was rejected" }, "⛔ blocked: required merge rejected");
      }
      return t;
    }),
  );
}

export function completeMerge(graph: TaskGraph, id: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status !== "merging") return graph;
  const tasks = graph.tasks.map((t) => (t.id === id ? log({ ...t, status: "merged", finishedAt: now(), error: undefined }, "✓ merged — files committed, checkpoint recorded") : t));
  const done = tasks.every((t) => ["merged", "failed", "blocked", "cancelled"].includes(t.status));
  return { ...touch(graph, tasks), status: done ? "done" : graph.status };
}

/** Merge verification failed: nothing is committed by the caller — the change set is kept as evidence, task fails, dependents block. */
export function mergeVerificationFailed(graph: TaskGraph, id: string, error: string): TaskGraph {
  const task = graph.tasks.find((t) => t.id === id);
  if (!task || task.status !== "merging") return graph;
  return failTask(
    touch(graph, graph.tasks.map((t) => (t.id === id ? log(t, `✗ merge verification failed — NOT committed, project untouched: ${error.slice(0, 140)}`) : t))),
    id,
    `merge verification failed (auto-rolled back — nothing was committed): ${error}`,
  );
}

/* ---------------- */
/* Progress & reload */
/* ---------------- */

export interface GraphProgress {
  total: number;
  merged: number;
  running: number;
  failed: number;
  awaiting: number;
}

export function graphProgress(graph: TaskGraph): GraphProgress {
  return {
    total: graph.tasks.length,
    merged: graph.tasks.filter((t) => t.status === "merged").length,
    running: graph.tasks.filter((t) => t.status === "running" || t.status === "merging").length,
    failed: graph.tasks.filter((t) => t.status === "failed" || t.status === "blocked" || t.status === "cancelled").length,
    awaiting: graph.tasks.filter((t) => t.status === "awaiting-approval").length,
  };
}

/**
 * Honest recovery: an in-flight generation/merge dies with the app process
 * (backgrounded/killed), so on load anything still "running"/"merging" is
 * marked interrupted — result unknown, never silently assumed to have
 * succeeded or re-run. Mirrors web's recoverTaskGraphOnLoad exactly.
 */
export function recoverTaskGraphOnLoad(graph: TaskGraph): TaskGraph {
  let changed = false;
  const tasks = graph.tasks.map((t) => {
    if (t.status === "running") {
      changed = true;
      return log({ ...t, status: "failed" as TaskStatus, error: "interrupted — result unknown (the agent generation ran while the app was backgrounded/closed). Retry to run it again." }, "✗ interrupted this agent — result unknown");
    }
    if (t.status === "merging") {
      changed = true;
      return log({ ...t, status: "failed" as TaskStatus, error: "merge interrupted — result unknown. Check Checkpoints: if a post-merge checkpoint exists the merge landed; otherwise nothing was committed." }, "✗ interrupted this merge — result unknown");
    }
    return t;
  });
  if (!changed) return graph;
  let next = touch(graph, tasks);
  for (const t of next.tasks) {
    if (t.status === "failed" && t.error?.includes("interrupted")) {
      const blocked = new Set(dependentsOf(next, t.id));
      next = touch(
        next,
        next.tasks.map((x) => (blocked.has(x.id) && x.status === "pending" ? { ...x, status: "blocked", error: "blocked — a required task was interrupted; retry it first" } : x)),
      );
    }
  }
  return { ...next, status: next.status === "running" ? "paused" : next.status };
}

/* -------- */
/* Storage  */
/* -------- */

const KEY_PREFIX = "aun.tasks.v1.";
const memoryFallback = new Map<string, TaskGraph>();

export async function loadTaskGraph(projectId: string): Promise<TaskGraph | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + projectId);
    if (!raw) return memoryFallback.get(projectId) ?? null;
    const parsed = JSON.parse(raw) as TaskGraph;
    if (!parsed || !Array.isArray(parsed.tasks)) return null;
    return parsed;
  } catch {
    return memoryFallback.get(projectId) ?? null;
  }
}

export async function saveTaskGraph(graph: TaskGraph): Promise<void> {
  memoryFallback.set(graph.projectId, graph);
  try {
    await AsyncStorage.setItem(KEY_PREFIX + graph.projectId, JSON.stringify(graph));
  } catch (err) {
    console.error("[agentTasks] persist failed (in-memory copy kept)", err);
  }
}

export async function clearTaskGraph(projectId: string): Promise<void> {
  memoryFallback.delete(projectId);
  try {
    await AsyncStorage.removeItem(KEY_PREFIX + projectId);
  } catch {
    // memory copy already cleared
  }
}
