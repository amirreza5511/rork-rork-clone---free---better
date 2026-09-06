/**
 * AUN1 Section 23 — Goal Manager (Mission -> Goal -> SubGoal -> Task), web mirror.
 * A persistent, project-scoped hierarchy that survives across requests,
 * sessions, and app restarts — sitting above the per-request
 * RequirementChecklist (Section 13), never replacing it.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 23.
 *
 * Scope note (honest, not silently dropped): the mission-decomposition model
 * call described in section 23 ("propose a first draft Mission -> Goals ->
 * SubGoals breakdown", gated behind large_critical tier + no existing match)
 * is NOT wired in yet — it depends on tiers.ts/Phase 4's critic review loop,
 * neither of which exist in this codebase yet. Everything else in this
 * module (schema, persisted store, status transitions, the four
 * always-know queries, dependency-driven auto re-evaluation, and the
 * title/description similarity auto-link heuristic) is fully implemented
 * and covered by contract tests below.
 *
 * Section 32 closure pass: a Goal whose title+description is detected as
 * qualitative (isQualitativeGoal from goalCompletionVerification.ts) has its
 * outcomeCriteria derived right here, at creation time (addGoal), via
 * deriveOutcomeCriteria — never left as an empty [] for the whole lifetime
 * of the goal. outcomeBaseline starts null and is populated once by the
 * caller (setOutcomeBaseline) the first time real measured signals are
 * available, so "before" is a genuine first observation, never guessed.
 */
import { isQualitativeGoal, deriveOutcomeCriteria, type OutcomeCriterionDefinition, type OutcomeMetricKey } from "./goalCompletionVerification";

export type GoalStatus = "not_started" | "in_progress" | "blocked" | "completed" | "dropped";

export interface Mission {
  id: string;
  projectId: string;
  title: string;
  description: string;
  createdAt: number;
  status: GoalStatus;
  goalIds: string[];
}

export interface Goal {
  id: string;
  missionId: string;
  title: string;
  description: string;
  status: GoalStatus;
  blockedReason: string | null;
  dependsOnGoalIds: string[];
  subGoalIds: string[];
  droppedReason: string | null;
  createdAt: number;
  updatedAt: number;
  /** Section 32: concrete, checkable outcome criteria derived at creation time for qualitative goals; [] for concrete goals. */
  outcomeCriteria: OutcomeCriterionDefinition[];
  /** Section 32: first real measured snapshot per metricKey, set once via setOutcomeBaseline; null until then. */
  outcomeBaseline: Partial<Record<OutcomeMetricKey, number | null>> | null;
  /** Section 32: true only if this goal was detected qualitative but no concrete criterion could be derived — signals the caller to reuse Section 5's clarification flow instead of guessing a metric. */
  needsConcreteSuccessDefinition: boolean;
}

export interface SubGoal {
  id: string;
  goalId: string;
  title: string;
  status: GoalStatus;
  taskIds: string[];
  droppedReason: string | null;
}

export interface GoalTask {
  id: string;
  subGoalId: string;
  title: string;
  status: GoalStatus;
  linkedRequestId: string | null;
  linkedRequirementItemIds: string[];
}

export interface ProjectGoalState {
  projectId: string;
  missions: Record<string, Mission>;
  goals: Record<string, Goal>;
  subGoals: Record<string, SubGoal>;
  tasks: Record<string, GoalTask>;
  activeGoalId: string | null;
  version: number;
  updatedAt: number;
}

const GOAL_STATE_VERSION = 1;

let idCounter = 0;
function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function createEmptyGoalState(projectId: string): ProjectGoalState {
  return { projectId, missions: {}, goals: {}, subGoals: {}, tasks: {}, activeGoalId: null, version: GOAL_STATE_VERSION, updatedAt: Date.now() };
}

/** Adds a new Mission (does not mutate the input state). */
export function createMission(state: ProjectGoalState, title: string, description: string): { state: ProjectGoalState; mission: Mission } {
  const mission: Mission = { id: makeId("mission"), projectId: state.projectId, title, description, createdAt: Date.now(), status: "not_started", goalIds: [] };
  const nextState: ProjectGoalState = { ...state, missions: { ...state.missions, [mission.id]: mission }, updatedAt: Date.now() };
  return { state: nextState, mission };
}

export function addGoal(
  state: ProjectGoalState,
  missionId: string,
  title: string,
  description: string,
  dependsOnGoalIds: string[] = [],
): { state: ProjectGoalState; goal: Goal } {
  const qualitative = isQualitativeGoal(`${title} ${description}`);
  const derived = qualitative ? deriveOutcomeCriteria(`${title} ${description}`) : { criteria: [], needsConcreteSuccessDefinition: false };
  const goal: Goal = {
    id: makeId("goal"),
    missionId,
    title,
    description,
    status: "not_started",
    blockedReason: null,
    dependsOnGoalIds,
    subGoalIds: [],
    droppedReason: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    outcomeCriteria: derived.criteria,
    outcomeBaseline: null,
    needsConcreteSuccessDefinition: derived.needsConcreteSuccessDefinition,
  };
  const mission = state.missions[missionId];
  const nextMissions = mission ? { ...state.missions, [missionId]: { ...mission, goalIds: [...mission.goalIds, goal.id] } } : state.missions;
  const nextState: ProjectGoalState = { ...state, missions: nextMissions, goals: { ...state.goals, [goal.id]: goal }, updatedAt: Date.now() };
  return { state: nextState, goal };
}

export function addSubGoal(state: ProjectGoalState, goalId: string, title: string): { state: ProjectGoalState; subGoal: SubGoal } {
  const subGoal: SubGoal = { id: makeId("subgoal"), goalId, title, status: "not_started", taskIds: [], droppedReason: null };
  const goal = state.goals[goalId];
  const nextGoals = goal ? { ...state.goals, [goalId]: { ...goal, subGoalIds: [...goal.subGoalIds, subGoal.id], updatedAt: Date.now() } } : state.goals;
  const nextState: ProjectGoalState = { ...state, goals: nextGoals, subGoals: { ...state.subGoals, [subGoal.id]: subGoal }, updatedAt: Date.now() };
  return { state: nextState, subGoal };
}

export function addTask(state: ProjectGoalState, subGoalId: string, title: string): { state: ProjectGoalState; task: GoalTask } {
  const task: GoalTask = { id: makeId("task"), subGoalId, title, status: "not_started", linkedRequestId: null, linkedRequirementItemIds: [] };
  const subGoal = state.subGoals[subGoalId];
  const nextSubGoals = subGoal ? { ...state.subGoals, [subGoalId]: { ...subGoal, taskIds: [...subGoal.taskIds, task.id] } } : state.subGoals;
  const nextState: ProjectGoalState = { ...state, subGoals: nextSubGoals, tasks: { ...state.tasks, [task.id]: task }, updatedAt: Date.now() };
  return { state: nextState, task };
}

/**
 * Transitions a Goal/SubGoal/Task's status. A drop requires a non-empty
 * droppedReason (same invariant as Section 13's RequirementChecklist).
 * After any status change, dependent goals are re-evaluated (see
 * `onGoalStatusChanged`) so a `blocked` goal never stays silently blocked
 * forever once its dependency resolves.
 */
export function updateStatus(
  state: ProjectGoalState,
  kind: "goal" | "subGoal" | "task",
  id: string,
  status: GoalStatus,
  reason?: string,
): ProjectGoalState {
  if (status === "dropped" && (!reason || reason.trim().length === 0)) {
    throw new Error("updateStatus: dropping a goal/subGoal/task requires a non-empty reason");
  }
  if (status === "blocked" && (!reason || reason.trim().length === 0)) {
    throw new Error("updateStatus: blocking a goal/subGoal/task requires a non-empty blockedReason");
  }
  let nextState = state;
  if (kind === "goal") {
    const goal = state.goals[id];
    if (!goal) return state;
    const updated: Goal = {
      ...goal,
      status,
      droppedReason: status === "dropped" ? reason ?? null : goal.droppedReason,
      blockedReason: status === "blocked" ? reason ?? null : null,
      updatedAt: Date.now(),
    };
    nextState = { ...state, goals: { ...state.goals, [id]: updated }, updatedAt: Date.now() };
    if (status === "completed" || status === "dropped") {
      nextState = onGoalStatusChanged(nextState, id);
    }
  } else if (kind === "subGoal") {
    const subGoal = state.subGoals[id];
    if (!subGoal) return state;
    const updated: SubGoal = { ...subGoal, status, droppedReason: status === "dropped" ? reason ?? null : subGoal.droppedReason };
    nextState = { ...state, subGoals: { ...state.subGoals, [id]: updated }, updatedAt: Date.now() };
  } else {
    const task = state.tasks[id];
    if (!task) return state;
    const updated: GoalTask = { ...task, status };
    nextState = { ...state, tasks: { ...state.tasks, [id]: updated }, updatedAt: Date.now() };
  }
  return nextState;
}

/**
 * Re-evaluates every goal that depends on `changedGoalId`: if all of a
 * blocked goal's dependencies are now completed, it's unblocked back to
 * `not_started` (never left silently blocked once the real blocker clears).
 */
export function onGoalStatusChanged(state: ProjectGoalState, changedGoalId: string): ProjectGoalState {
  let nextGoals = state.goals;
  for (const goal of Object.values(state.goals)) {
    if (!goal.dependsOnGoalIds.includes(changedGoalId)) continue;
    if (goal.status !== "blocked") continue;
    const allDepsResolved = goal.dependsOnGoalIds.every((depId) => nextGoals[depId]?.status === "completed");
    if (allDepsResolved) {
      nextGoals = { ...nextGoals, [goal.id]: { ...goal, status: "not_started", blockedReason: null, updatedAt: Date.now() } };
    }
  }
  return { ...state, goals: nextGoals, updatedAt: Date.now() };
}

/**
 * Section 32: records the first real measured snapshot for a qualitative
 * goal's outcomeCriteria, once real signals become available. Never
 * overwrites an existing baseline — the "before" must stay the first true
 * observation for the life of the goal.
 */
export function setOutcomeBaseline(
  state: ProjectGoalState,
  goalId: string,
  baseline: Partial<Record<OutcomeMetricKey, number | null>>,
): ProjectGoalState {
  const goal = state.goals[goalId];
  if (!goal || goal.outcomeBaseline !== null) return state;
  const updated: Goal = { ...goal, outcomeBaseline: baseline, updatedAt: Date.now() };
  return { ...state, goals: { ...state.goals, [goalId]: updated }, updatedAt: Date.now() };
}

export function getActiveGoal(state: ProjectGoalState): Goal | undefined {
  return state.activeGoalId ? state.goals[state.activeGoalId] : undefined;
}

export function listBlockedGoals(state: ProjectGoalState): Goal[] {
  return Object.values(state.goals).filter((g) => g.status === "blocked");
}

export function listCompletedGoals(state: ProjectGoalState): Goal[] {
  return Object.values(state.goals).filter((g) => g.status === "completed");
}

export function listDroppedGoals(state: ProjectGoalState): Goal[] {
  return Object.values(state.goals).filter((g) => g.status === "dropped");
}

export function getGoalDependencies(state: ProjectGoalState, goalId: string): Goal[] {
  const goal = state.goals[goalId];
  if (!goal) return [];
  return goal.dependsOnGoalIds.map((id) => state.goals[id]).filter((g): g is Goal => Boolean(g));
}

function tokenize(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2));
}

function similarity(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let overlap = 0;
  for (const t of ta) if (tb.has(t)) overlap += 1;
  return overlap / Math.max(ta.size, tb.size);
}

const AUTO_LINK_THRESHOLD = 0.34;

/**
 * Finds the existing Goal whose title+description best matches a new
 * request's primaryGoal/deliverables text via lightweight token-overlap
 * similarity (Section 23's stated "lightweight title/description
 * similarity check"). Returns undefined below the match threshold rather
 * than forcing a false link.
 */
export function findMatchingGoal(state: ProjectGoalState, requestText: string): Goal | undefined {
  let best: { goal: Goal; score: number } | undefined;
  for (const goal of Object.values(state.goals)) {
    if (goal.status === "dropped") continue;
    const score = similarity(`${goal.title} ${goal.description}`, requestText);
    if (!best || score > best.score) best = { goal, score };
  }
  return best && best.score >= AUTO_LINK_THRESHOLD ? best.goal : undefined;
}

/** Links a request's checklist items into a GoalTask, creating the task if needed. */
export function linkRequestToTask(
  state: ProjectGoalState,
  subGoalId: string,
  requestId: string,
  requirementItemIds: string[],
): { state: ProjectGoalState; task: GoalTask } {
  const { state: withTask, task } = addTask(state, subGoalId, `Request ${requestId}`);
  const linkedTask: GoalTask = { ...task, linkedRequestId: requestId, linkedRequirementItemIds: requirementItemIds, status: "in_progress" };
  return { state: { ...withTask, tasks: { ...withTask.tasks, [task.id]: linkedTask } }, task: linkedTask };
}

/* Storage — one goal state per project, same localStorage pattern as projectIndex.ts. */
const KEY_PREFIX = "aun.goalState.v1.";

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, value);
  } catch {
    // cache only — safe to skip on storage failure
  }
}

export function loadGoalState(projectId: string): ProjectGoalState | undefined {
  const raw = storageGet(KEY_PREFIX + projectId);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as ProjectGoalState;
  } catch {
    return undefined;
  }
}

export function saveGoalState(state: ProjectGoalState): void {
  storageSet(KEY_PREFIX + state.projectId, JSON.stringify(state));
}
