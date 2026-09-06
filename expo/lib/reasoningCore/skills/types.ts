/**
 * AUN1 Section 28 — Skill System types (standardized capability modules).
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 28.
 *
 * Adapter refactor (2026-07-30): the registry no longer holds ad hoc
 * per-skill `run()` closures directly. Every skill is now expressed as a
 * SkillAdapter with the same four-stage shape — match/prepare/run/summarize —
 * so the registry's job is reduced to "know adapters" (select + invoke),
 * never "contain capability logic" itself. Existing production
 * implementations (e.g. selfDebug.classifyFailure, deployTargets history)
 * are wrapped by an adapter's prepare()/run(), never duplicated or rewritten.
 */
import type { UnderstandingResult, RequirementChecklist } from "../types";
import type { StrategyDecision } from "../types";
import type { DebugEvidence } from "@/lib/selfDebug";
import type { CompletionMessage } from "./modelCompletion";

export type SkillId =
  | "create_component"
  | "fix_build"
  | "upgrade_dependency"
  | "generate_api"
  | "refactor_module"
  | "debug_runtime"
  | "analyze_crash"
  | "deploy";

export const ALL_SKILL_IDS: SkillId[] = [
  "create_component",
  "fix_build",
  "upgrade_dependency",
  "generate_api",
  "refactor_module",
  "debug_runtime",
  "analyze_crash",
  "deploy",
];

export interface SkillInput {
  skillId: SkillId;
  requestId: string;
  /**
   * These three are populated by the full reasoning-core pipeline (Phase 1/13/26).
   * Direct evidence-driven call sites (e.g. the debug-round flow invoking
   * fix_build straight from real DebugEvidence, with no planner pass in
   * between) legitimately don't have them yet — they stay optional rather
   * than being filled with a synthetic/fabricated object just to satisfy the
   * type. Adapters that don't need them (fix_build, debug_runtime, deploy)
   * never read them; adapters that do (the stub-based ones, whose match()
   * inspects understanding/strategyDecision) are only reached via the full
   * pipeline's invokeSkill(), never via invokeSkillDirect() below.
   */
  understanding?: UnderstandingResult;
  requirementChecklist?: RequirementChecklist;
  strategyDecision?: StrategyDecision;
  relevantGraphNodes: string[];
  /**
   * Real evidence for skills (fix_build, debug_runtime) whose prepare()/run()
   * routes into the actual selfDebug production code. Optional and additive —
   * every skill/call site that doesn't supply it is unaffected.
   */
  debugEvidence?: DebugEvidence;
  /**
   * Real model-completion transport + prepared messages for create_component
   * (and future generation-backed skills). Supplied only by the ONE call
   * site in buildEngine.ts that already built these for its own generation
   * step (see modelCompletion.ts) — the adapter never opens a second
   * completion, it reuses exactly this transport/messages pair, so routing
   * a request through the skill never doubles the model calls made for it.
   */
  complete?: (msgs: CompletionMessage[]) => Promise<string>;
  messages?: CompletionMessage[];
}

export interface SkillOutput {
  skillId: SkillId;
  producedPlanFragment: unknown;
  filesTouched: string[];
  usedTools: string[];
}

/**
 * Result of a skill adapter's prepare() stage: whether the adapter has what
 * it needs to call real production code, and why not when it doesn't. This
 * is what lets run() degrade honestly (never fabricate) instead of throwing.
 */
export interface PreparedSkillContext {
  skillId: SkillId;
  input: SkillInput;
  ready: boolean;
  readinessReason: string;
}

/**
 * The unified Skill Adapter contract. Every registered skill — whether it
 * already wraps real production code or is still an honest descriptive stub
 * — implements this exact same four-stage shape:
 *   match      -> is this skill even a candidate for this request?
 *   prepare    -> gather/validate what run() needs (never fetches nothing
 *                 and pretends it's ready); returns a PreparedSkillContext.
 *   run        -> execute (the ONLY place production code is invoked).
 *   summarize  -> human-readable one-line description of the SkillOutput,
 *                 used by explainability/compact views.
 */
export interface SkillAdapter {
  id: SkillId;
  match: (input: Pick<SkillInput, "understanding" | "strategyDecision">) => boolean;
  prepare: (input: SkillInput) => PreparedSkillContext;
  run: (context: PreparedSkillContext) => Promise<SkillOutput>;
  summarize: (output: SkillOutput) => string;
}

export type SkillAdapterRegistry = Partial<Record<SkillId, SkillAdapter>>;

/**
 * Legacy shape kept only as a type alias for anything still referencing it —
 * the registry itself no longer stores SkillDefinition values, only
 * SkillAdapter values (see SkillAdapterRegistry above). Not used internally.
 */
export interface SkillDefinition {
  id: SkillId;
  run: (input: SkillInput) => Promise<SkillOutput>;
  applicableWhen: (input: Pick<SkillInput, "understanding" | "strategyDecision">) => boolean;
}

export type SkillRegistry = Partial<Record<SkillId, SkillDefinition>>;
