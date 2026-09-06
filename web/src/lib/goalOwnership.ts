/**
 * Critical UX & Product Intelligence Sprint — Section 1 (Goal Ownership Engine).
 * Web mirror of expo/lib/goalOwnership.ts — identical logic.
 *
 * The app must maintain ONE single authoritative project goal, and every
 * reply/build/patch/redesign this turn must be checked against it — a
 * repeated complaint always belongs to the SAME goal until the user
 * explicitly says it's resolved, never silently treated as a fresh,
 * unrelated request.
 */
import { detectNegativeFeedback, detectRequirementOverride } from "@/lib/feedbackSignals";

export interface ProjectGoal {
  statement: string;
  setAt: number;
  closed: boolean;
}

export interface GoalCheckResult {
  goal: ProjectGoal;
  sameGoal: boolean;
  note: string;
}

const CLOSE_GOAL_RE = /\b(that'?s (it|all|done)|goal (is )?(done|complete|closed|resolved)|no more (changes|work) needed|mark(ed)? (this )?(as )?(done|complete))\b/i;
const NEW_PROJECT_RE = /\b(new project|start (a )?new (app|project|site)|different (app|project|site) entirely)\b/i;

export function checkGoalOwnership(userText: string, existingGoal: ProjectGoal | null): GoalCheckResult {
  const trimmed = userText.trim();

  if (existingGoal && CLOSE_GOAL_RE.test(trimmed)) {
    return {
      goal: { ...existingGoal, closed: true },
      sameGoal: false,
      note: `GOAL OWNERSHIP: the user just marked the current project goal ("${existingGoal.statement.slice(0, 120)}") as resolved/closed — do not keep pushing unrelated changes onto it.`,
    };
  }

  if (!existingGoal || existingGoal.closed || NEW_PROJECT_RE.test(trimmed)) {
    const goal: ProjectGoal = { statement: trimmed.slice(0, 300), setAt: Date.now(), closed: false };
    return {
      goal,
      sameGoal: false,
      note: `GOAL OWNERSHIP: this establishes a NEW project goal — "${goal.statement.slice(0, 120)}". Every reply/build/patch from here must be checked against THIS goal until the user explicitly closes it.`,
    };
  }

  const isRepeatComplaint = detectNegativeFeedback(trimmed);
  const isDirectionChange = detectRequirementOverride(trimmed);
  const reason = isRepeatComplaint
    ? "the user is reporting the SAME goal is still not met — this is not a new problem"
    : isDirectionChange
      ? "the user is redirecting HOW to reach the same goal, not abandoning it"
      : "this turn continues working toward the same standing goal";
  return {
    goal: existingGoal,
    sameGoal: true,
    note: `GOAL OWNERSHIP: active project goal — "${existingGoal.statement.slice(0, 160)}". Do NOT silently start solving a different problem: ${reason}.`,
  };
}
