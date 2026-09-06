/**
 * Phase 3 (Plan Before Acting) — before any code gets touched, work out how
 * big the change really is, how risky it is, and write a short plan the
 * model is told to stick to instead of drifting mid-generation.
 *
 * Deliberately a zero-AI-call heuristic (same philosophy as Phase 1/2): it
 * reuses signals already computed this turn (selected file count, ripple
 * warnings, architecture boundary flags, request wording) rather than
 * spending an extra model round just to plan. Additive only — never blocks,
 * never changes which files get sent; it only adds a short, honest
 * "here's the plan" block to the prompt.
 */

export type RequestSize = "tiny" | "small" | "medium" | "large";
export type RequestRisk = "low" | "medium" | "high";

export interface RequestPlan {
  size: RequestSize;
  risk: RequestRisk;
  /** Short, plain-language plan — 1 line for tiny/small, a few steps for medium/large. */
  planText: string;
}

const BIG_CHANGE_WORDS = [
  "redesign", "rewrite", "rebuild", "overhaul", "restructure", "migrate",
  "refactor everything", "from scratch", "start over", "whole app", "entire app",
];
const MULTI_STEP_WORDS = ["and then", "also add", "as well as", "plus", "after that"];

/**
 * Builds a plan from signals already computed this turn — no extra AI call.
 * `touchedFiles` = files actually selected as primary context this turn.
 * `sensitiveFlags` = architecture boundary flags (Phase 24) already raised.
 * `sharedFileWarnings` = ripple-effect warnings (Phase 14) already raised.
 */
export function buildRequestPlan(
  userText: string,
  touchedFiles: number,
  sensitiveFlags: number,
  sharedFileWarnings: number,
  projectFileCount: number,
): RequestPlan {
  const lower = userText.toLowerCase();
  const isNewProject = projectFileCount === 0;
  const mentionsBigChange = BIG_CHANGE_WORDS.some((w) => lower.includes(w));
  const mentionsMultiStep = MULTI_STEP_WORDS.some((w) => lower.includes(w));
  const wordCount = userText.trim().split(/\s+/).filter(Boolean).length;

  let size: RequestSize;
  if (isNewProject || mentionsBigChange || touchedFiles >= 10) size = "large";
  else if (touchedFiles >= 5 || mentionsMultiStep || wordCount > 40) size = "medium";
  else if (touchedFiles >= 2 || wordCount > 12) size = "small";
  else size = "tiny";

  let risk: RequestRisk;
  if (sensitiveFlags >= 2 || (sensitiveFlags >= 1 && size === "large")) risk = "high";
  else if (sensitiveFlags >= 1 || sharedFileWarnings >= 1) risk = "medium";
  else risk = "low";

  let planText: string;
  if (size === "tiny") {
    planText = `Tiny, self-contained change — make the edit directly, no separate planning pass needed.`;
  } else if (size === "small") {
    planText = `Small change touching ${touchedFiles || "a few"} file(s) — apply it directly, but double-check nothing else references what's changing before finishing.`;
  } else if (size === "medium") {
    const steps = [
      "1. Confirm what the request is actually asking for (scope it before writing code).",
      `2. Check the ${touchedFiles} file(s) selected as relevant, plus anything they depend on.`,
      "3. Make the change across all affected files in one pass, not partially.",
      "4. Re-read the result for consistency before finishing.",
    ];
    planText = steps.join("\n");
  } else {
    const steps = [
      isNewProject
        ? "1. This is a new build — decide the overall structure (screens/files/data flow) before writing any file."
        : "1. This is a large or structural change — map out every file it touches before starting.",
      "2. Break the work into ordered pieces (e.g. data/state first, then UI, then wiring) instead of one giant edit.",
      "3. Apply changes consistently across every affected file in the same pass.",
      "4. Verify the result holds together (no half-updated references) before finishing.",
    ];
    planText = steps.join("\n");
  }
  if (risk !== "low") {
    planText += `\nRISK (${risk}): this touches sensitive territory (auth/database/backend/deployment) or shared/widely-used files not explicitly mentioned in the request — proceed, but only change what's actually needed and call out anything uncertain in the reply.`;
  }
  return { size, risk, planText };
}

/** Compact prompt block for the plan — kept short for tiny/small requests. */
export function formatRequestPlan(plan: RequestPlan): string {
  return `PLAN (Phase 3) — size: ${plan.size}, risk: ${plan.risk}\n${plan.planText}\nStick to this plan; if you find you need to deviate significantly, say so in your reply.`;
}
