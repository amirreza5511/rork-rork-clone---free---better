/**
 * AUN2 Project Brain phase (mobile) — Sections 24/26: Long Context Assembly
 * / Reasoning Context Builder.
 *
 * Before this module, the brain's individual blocks (architecture,
 * boundary flags, health, feature map, API/database intelligence) were each
 * formatted and appended to `systemPrompt` inline, one `if` at a time, with
 * no single function owning "assemble the final brain bundle". This module
 * IS that one named function: it takes the already-computed brain pieces
 * and returns them as one ordered array of blocks, in the exact order the
 * inline code used to append them, so callers do one `.join()` instead of
 * five separate string concatenations. It does not recompute or duplicate
 * any of the underlying logic (`architectureModel.ts`/`projectHealth.ts`/
 * `featureMapping.ts`/`apiIntelligence.ts`/`databaseIntelligence.ts` are
 * still the only source of truth) — this is purely the assembly step.
 */

export interface BrainContextInputs {
  platform: string;
  archBlock: string;
  boundaryFlags: string[];
  healthBlock: string;
  featureBlock: string;
  apiBlock: string;
  dbBlock: string;
  semanticBlock: string;
  uiBlock: string;
  serviceBlock: string;
  dependencyBlock: string;
  runtimeFlowBlock: string;
  changePredictionBlock: string;
  driftBlock: string;
  refactorBlock: string;
  crossLanguageBlock: string;
  crossServiceBlock: string;
  consistencyBlock: string;
  selfValidationBlock: string;
}

/**
 * Section 24/26 — the one function that owns final brain-bundle
 * construction. Returns an ordered array of ready-to-join prompt blocks;
 * empty inputs are honestly omitted rather than appended as blank sections.
 */
export function assembleBrainContext(inputs: BrainContextInputs): string[] {
  const blocks: string[] = [];
  if (inputs.archBlock) blocks.push(`PROJECT BRAIN (Phase 1) — platform: ${inputs.platform}\n${inputs.archBlock}`);
  if (inputs.boundaryFlags.length > 0) {
    blocks.push(`ARCHITECTURE BOUNDARY CHECK (Phase 24 — not a block, just verify intent):\n${inputs.boundaryFlags.join("\n")}`);
  }
  if (inputs.healthBlock) blocks.push(`PROJECT HEALTH (advisory only, never auto-applied):\n${inputs.healthBlock}`);
  if (inputs.featureBlock) blocks.push(`FEATURE MAP (Project Brain, heuristic grouping by folder/name):\n${inputs.featureBlock}`);
  if (inputs.apiBlock) blocks.push(`API INTELLIGENCE (Project Brain, Section 6 — real endpoints found in source):\n${inputs.apiBlock}`);
  if (inputs.dbBlock) blocks.push(`DATABASE INTELLIGENCE (Project Brain, Section 7 — real tables found in source):\n${inputs.dbBlock}`);
  if (inputs.uiBlock) blocks.push(`UI INTELLIGENCE (Project Brain, Section 8 — real component/navigation graph found in source):\n${inputs.uiBlock}`);
  if (inputs.serviceBlock) blocks.push(`SERVICE INTELLIGENCE (Project Brain, Section 9 — real external-service usage found in source):\n${inputs.serviceBlock}`);
  if (inputs.semanticBlock) blocks.push(`PROJECT SEMANTIC MODEL (Project Brain, Section 1 — real declared identity + recurring concepts):\n${inputs.semanticBlock}`);
  if (inputs.consistencyBlock) blocks.push(`CONSISTENCY CHECK (Project Brain, Section 29 — trust caveat, verify before relying on the above):\n${inputs.consistencyBlock}`);
  if (inputs.selfValidationBlock) blocks.push(`SELF-VALIDATION (Project Brain, Section 30 — internal contradictions found in the brain's own findings above):\n${inputs.selfValidationBlock}`);
  if (inputs.dependencyBlock) blocks.push(`DEPENDENCY INTELLIGENCE (Project Brain, Section 10 — real declared vs. used packages):\n${inputs.dependencyBlock}`);
  if (inputs.crossLanguageBlock) blocks.push(`CROSS-LANGUAGE MODEL (Project Brain, Section 27):\n${inputs.crossLanguageBlock}`);
  if (inputs.crossServiceBlock) blocks.push(`CROSS-SERVICE MODEL (Project Brain, Section 28 — real UI→backend→external-service edges):\n${inputs.crossServiceBlock}`);
  if (inputs.driftBlock) blocks.push(`ARCHITECTURE DRIFT (Project Brain, Section 14 — advisory, real divergence from this project's own convention):\n${inputs.driftBlock}`);
  if (inputs.refactorBlock) blocks.push(`REFACTORING SUGGESTIONS (Project Brain, Section 17 — advisory, never auto-applied):\n${inputs.refactorBlock}`);
  if (inputs.runtimeFlowBlock) blocks.push(`CONTROL FLOW (Project Brain, Section 11 ${inputs.runtimeFlowBlock}`);
  if (inputs.changePredictionBlock) blocks.push(`PREDICTED FOLLOW-ON CHANGES (Project Brain, Section 13 — advisory, for the primary file(s) in scope):\n${inputs.changePredictionBlock}`);
  return blocks;
}
