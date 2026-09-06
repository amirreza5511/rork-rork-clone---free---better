/**
 * Critical UX & Product Intelligence Sprint — Section 1 (Goal Ownership Engine).
 *
 * The app must maintain ONE single authoritative project goal, and every
 * reply/build/patch/redesign this turn must be checked against it — a
 * repeated complaint always belongs to the SAME goal until the user
 * explicitly says it's resolved, never silently treated as a fresh,
 * unrelated request.
 *
 * Deliberately reuses, not duplicates: `feedbackSignals.ts`'s
 * `detectNegativeFeedback`/`detectRequirementOverride` already detect "this
 * is still the same problem" vs "this is a new direction" — this module
 * adds the missing piece, an explicit durable GOAL record that every turn
 * is checked against, and an honest "is this turn still about the same
 * goal" verdict the prompt can act on.
 */
import { detectNegativeFeedback, detectRequirementOverride } from "@/lib/feedbackSignals";

export interface ProjectGoal {
  /** The user's own words for what they're trying to build/fix, last set. */
  statement: string;
  /** When this goal was first captured. */
  setAt: number;
  /** True once the user has explicitly said this goal is done/resolved. */
  closed: boolean;
}

export interface GoalCheckResult {
  /** The goal to persist after this turn. */
  goal: ProjectGoal;
  /** True when this turn is a continuation of the same unresolved goal. */
  sameGoal: boolean;
  /** Honest note to inject into the prompt explaining the goal-ownership state. */
  note: string;
}

const CLOSE_GOAL_RE = /\b(that'?s (it|all|done)|goal (is )?(done|complete|closed|resolved)|no more (changes|work) needed|mark(ed)? (this )?(as )?(done|complete))\b/i;
const NEW_PROJECT_RE = /\b(new project|start (a )?new (app|project|site)|different (app|project|site) entirely)\b/i;

/**
 * Decides whether this turn's request stays under the existing goal, starts
 * a genuinely new one, or closes the current one — never silently drifting.
 */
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

  // Same goal until explicitly closed — a repeated complaint or requirement
  // change still belongs to it, it just means the CURRENT attempt failed.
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
