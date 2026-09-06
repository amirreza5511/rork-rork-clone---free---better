/**
 * AUN1 Section 23 — Goal Manager contract test.
 */
import { describe, test, expect } from "bun:test";
import {
  createEmptyGoalState,
  createMission,
  addGoal,
  addSubGoal,
  addTask,
  updateStatus,
  getActiveGoal,
  listBlockedGoals,
  listCompletedGoals,
  listDroppedGoals,
  getGoalDependencies,
  findMatchingGoal,
  setOutcomeBaseline,
  type ProjectGoalState,
} from "./goalManager";

describe("Section 23 — Goal Manager: scripted 10-step status-change fixture", () => {
  function buildFixture(): { state: ProjectGoalState; goalAId: string; goalBId: string } {
    let state = createEmptyGoalState("p1");
    const created = createMission(state, "Build AI Realtor", "A mission");
    state = created.state;
    const goalA = addGoal(state, created.mission.id, "Set up auth", "auth goal");
    state = goalA.state;
    const goalB = addGoal(state, created.mission.id, "Build listings feature", "depends on auth", [goalA.goal.id]);
    state = goalB.state;
    return { state, goalAId: goalA.goal.id, goalBId: goalB.goal.id };
  }

  test("10-step scripted sequence produces the exact expected hierarchy state at every step", () => {
    const { state: initial, goalAId, goalBId } = buildFixture();
    let state = initial;

    // Step 1: subgoal + task under goal A
    const subA = addSubGoal(state, goalAId, "Login screen");
    state = subA.state;
    // Step 2: task under that subgoal
    const taskA = addTask(state, subA.subGoal.id, "Implement login UI");
    state = taskA.state;
    // Step 3: goal B starts blocked (depends on incomplete goal A)
    state = updateStatus(state, "goal", goalBId, "blocked", "depends on Goal A which is not yet completed");
    expect(state.goals[goalBId].status).toBe("blocked");
    // Step 4: goal A in progress
    state = updateStatus(state, "goal", goalAId, "in_progress");
    expect(state.goals[goalAId].status).toBe("in_progress");
    // Step 5: task completed
    state = updateStatus(state, "task", taskA.task.id, "completed");
    expect(state.tasks[taskA.task.id].status).toBe("completed");
    // Step 6: subgoal completed
    state = updateStatus(state, "subGoal", subA.subGoal.id, "completed");
    expect(state.subGoals[subA.subGoal.id].status).toBe("completed");
    // Step 7: goal A completed -> triggers re-evaluation of dependents
    state = updateStatus(state, "goal", goalAId, "completed");
    expect(state.goals[goalAId].status).toBe("completed");
    // Step 8: goal B automatically unblocked because its only dependency completed
    expect(state.goals[goalBId].status).toBe("not_started");
    expect(state.goals[goalBId].blockedReason).toBeNull();
    // Step 9: goal B moves to in_progress
    state = updateStatus(state, "goal", goalBId, "in_progress");
    expect(state.goals[goalBId].status).toBe("in_progress");
    // Step 10: a third goal is dropped with a reason
    const goalC = addGoal(state, state.missions[Object.keys(state.missions)[0]].id, "Add rare currency support", "low priority");
    state = goalC.state;
    state = updateStatus(state, "goal", goalC.goal.id, "dropped", "not needed for MVP");
    expect(state.goals[goalC.goal.id].status).toBe("dropped");
    expect(state.goals[goalC.goal.id].droppedReason).toBe("not needed for MVP");

    // Final always-know invariant checks
    expect(listCompletedGoals(state).map((g) => g.id)).toEqual([goalAId]);
    expect(listDroppedGoals(state).map((g) => g.id)).toEqual([goalC.goal.id]);
    expect(listBlockedGoals(state)).toEqual([]);
    expect(getGoalDependencies(state, goalBId).map((g) => g.id)).toEqual([goalAId]);
  });

  test("dropping without a reason throws rather than silently succeeding", () => {
    const { state, goalAId } = buildFixture();
    expect(() => updateStatus(state, "goal", goalAId, "dropped")).toThrow();
  });

  test("blocking without a reason throws rather than silently succeeding", () => {
    const { state, goalAId } = buildFixture();
    expect(() => updateStatus(state, "goal", goalAId, "blocked")).toThrow();
  });

  test("getActiveGoal returns undefined when no activeGoalId is set", () => {
    const { state } = buildFixture();
    expect(getActiveGoal(state)).toBeUndefined();
  });
});

describe("Section 23 — findMatchingGoal auto-link heuristic", () => {
  test("a clearly matching request text links to the existing goal", () => {
    let state = createEmptyGoalState("p1");
    const created = createMission(state, "Build AI Realtor", "mission");
    state = created.state;
    const goal = addGoal(state, created.mission.id, "Set up user authentication", "login and signup flow for the realtor app");
    state = goal.state;
    const match = findMatchingGoal(state, "Please improve the user authentication login flow");
    expect(match?.id).toBe(goal.goal.id);
  });

  test("an unrelated request does not force a false match", () => {
    let state = createEmptyGoalState("p1");
    const created = createMission(state, "Build AI Realtor", "mission");
    state = created.state;
    const goal = addGoal(state, created.mission.id, "Set up user authentication", "login and signup flow");
    state = goal.state;
    const match = findMatchingGoal(state, "Change the background color of the settings page to blue");
    expect(match).toBeUndefined();
  });

  test("a dropped goal is never matched even with high text overlap", () => {
    let state = createEmptyGoalState("p1");
    const created = createMission(state, "Build AI Realtor", "mission");
    state = created.state;
    const goal = addGoal(state, created.mission.id, "Set up user authentication", "login and signup flow");
    state = goal.state;
    state = updateStatus(state, "goal", goal.goal.id, "dropped", "scrapped this approach");
    const match = findMatchingGoal(state, "user authentication login and signup flow");
    expect(match).toBeUndefined();
  });
});

describe("Section 32 closure pass — outcomeCriteria derived at Goal creation time", () => {
  test("a qualitative goal ('make AUN smarter') is created with non-empty, concrete outcomeCriteria, never []", () => {
    let state = createEmptyGoalState("p1");
    const created = createMission(state, "Improve AUN", "mission");
    state = created.state;
    const goal = addGoal(state, created.mission.id, "Make AUN smarter", "improve overall reasoning quality");
    expect(goal.goal.outcomeCriteria.length).toBeGreaterThan(0);
    expect(goal.goal.needsConcreteSuccessDefinition).toBe(false);
    expect(goal.goal.outcomeBaseline).toBeNull();
  });

  test("a concrete goal ('add a settings screen') is created with an empty outcomeCriteria array (not applicable)", () => {
    let state = createEmptyGoalState("p1");
    const created = createMission(state, "App polish", "mission");
    state = created.state;
    const goal = addGoal(state, created.mission.id, "Add a settings screen", "a screen with app preferences");
    expect(goal.goal.outcomeCriteria).toEqual([]);
    expect(goal.goal.needsConcreteSuccessDefinition).toBe(false);
  });

  test("setOutcomeBaseline records the first measured snapshot once, and never overwrites it on a second call", () => {
    let state = createEmptyGoalState("p1");
    const created = createMission(state, "Improve AUN", "mission");
    state = created.state;
    const goal = addGoal(state, created.mission.id, "Make AUN smarter", "improve overall reasoning quality");
    state = goal.state;
    state = setOutcomeBaseline(state, goal.goal.id, { firstTrySuccessRate: 0.7 });
    expect(state.goals[goal.goal.id].outcomeBaseline).toEqual({ firstTrySuccessRate: 0.7 });
    state = setOutcomeBaseline(state, goal.goal.id, { firstTrySuccessRate: 0.99 });
    expect(state.goals[goal.goal.id].outcomeBaseline).toEqual({ firstTrySuccessRate: 0.7 });
  });
});
