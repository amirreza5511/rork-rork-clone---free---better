/**
 * AUN1 Section 28 — Skill System registry.
 * Standardized capability modules the planner can discover and compose from,
 * mirroring Section 17's ReasoningAgentRegistry pattern (distinct registry,
 * same discipline: typed stubs for anything not yet wired to real logic,
 * never a throw for an unregistered/inapplicable skill).
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 28.
 *
 * Adapter refactor (2026-07-30): this registry no longer contains ANY
 * capability logic itself — it only knows SkillAdapter values from
 * adapters.ts and drives their match/prepare/run stages in order. Adding or
 * migrating a skill is now purely an adapters.ts change; this file never
 * needs to change again for that.
 *
 *   Old production code -> Skill Adapter -> Skill Registry -> invokeSkill()
 *
 * Migration status: `deploy`, `fix_build`, and `debug_runtime` route through
 * real production code via their adapters (deployTargets.loadDeployHistory;
 * selfDebug.classifyFailure; selfDebug.createDebugSession+decideDebugAction).
 * The remaining 4 skills (`create_component`, `upgrade_dependency`,
 * `generate_api`, `refactor_module`) stay honest descriptive-stub adapters:
 * their capability logic lives inside one large, inseparable per-request
 * model completion in buildEngine.ts, not a standalone function that can be
 * wrapped without a much larger, separate refactor of that generation call.
 * `analyze_crash`'s narrative-generation part is also still a stub, though
 * its deterministic classification need is already served by fix_build/
 * debug_runtime. This is stated plainly rather than silently claimed done.
 */
import type { SkillAdapter, SkillId, SkillInput, SkillOutput } from "./types";
import { ALL_SKILL_IDS } from "./types";
import { skillAdapters } from "./adapters";

/** The registry knows only adapters — no run()/applicableWhen logic lives here. */
export const skillRegistry: Record<SkillId, SkillAdapter> = skillAdapters;

/** Returns every registered skill whose adapter.match() matches this request — never throws on an empty result. */
export function listApplicableSkills(input: Pick<SkillInput, "understanding" | "strategyDecision">): SkillAdapter[] {
  return ALL_SKILL_IDS.map((id) => skillRegistry[id]).filter((adapter): adapter is SkillAdapter => Boolean(adapter) && adapter.match(input));
}

/**
 * Drives one adapter's full pipeline: prepare() -> run(). The registry never
 * calls production code directly — it only ever calls into an adapter's own
 * stages, in the fixed order the SkillAdapter contract defines.
 */
export async function invokeSkill(input: SkillInput): Promise<SkillOutput> {
  const adapter = skillRegistry[input.skillId];
  if (!adapter) {
    return { skillId: input.skillId, producedPlanFragment: { note: `skill ${input.skillId} not registered` }, filesTouched: [], usedTools: [] };
  }
  const prepared = adapter.prepare(input);
  return adapter.run(prepared);
}

/**
 * Direct-evidence invocation entry point for call sites that have real
 * DebugEvidence but haven't run the full Phase 1/13/26 pipeline — e.g. the
 * debug-round flow in app/build/[id].tsx, which classifies a failure straight
 * from captured errors/console logs with no UnderstandingResult/
 * RequirementChecklist/StrategyDecision in scope at that point. This is an
 * EXTENSION of the SkillAdapter invocation contract, not a bypass of it: it
 * still goes through the exact same adapter.prepare() -> adapter.run()
 * pipeline as invokeSkill() (see the SkillAdapter contract in types.ts) — it
 * only skips match() (the caller already knows which skill it wants) and
 * builds a minimal, honestly-partial SkillInput instead of requiring a
 * synthetic/fabricated UnderstandingResult just to satisfy the type. Only
 * skills whose prepare()/run() don't read understanding/requirementChecklist/
 * strategyDecision (fix_build, debug_runtime, deploy) are meaningful to call
 * this way; calling it for a stub-based skill just returns that skill's
 * honest "not ready" stub output.
 */
export async function invokeSkillDirect(
  skillId: SkillId,
  requestId: string,
  extra: Pick<SkillInput, "debugEvidence" | "relevantGraphNodes">,
): Promise<SkillOutput> {
  const input: SkillInput = {
    skillId,
    requestId,
    relevantGraphNodes: extra.relevantGraphNodes,
    debugEvidence: extra.debugEvidence,
  };
  return invokeSkill(input);
}

/** Convenience: adapter.summarize() for a produced SkillOutput, honoring the unified contract end to end. */
export function summarizeSkillOutput(output: SkillOutput): string {
  const adapter = skillRegistry[output.skillId];
  if (!adapter) return `${output.skillId}: not registered`;
  return adapter.summarize(output);
}
