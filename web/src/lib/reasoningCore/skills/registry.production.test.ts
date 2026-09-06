/**
 * AUN1 Section 28 — Skill System PRODUCTION-PATH test (web mirror).
 * Exercises the exact call shape aiEngine.ts's real request pipeline uses
 * (listApplicableSkills -> invokeSkill on the top match), proving a real
 * request is actually routed through the registry end to end on web too,
 * and that the "deploy" skill genuinely calls real production code
 * (deployTargets.loadDeployHistory) rather than returning inert prose.
 */
import { describe, test, expect } from "bun:test";
import { listApplicableSkills, invokeSkill } from "./registry";
import { matchGenerationSkillFromPrompt } from "./adapters";
import type { UnderstandingResult, StrategyDecision } from "../types";
import { classifyFailure } from "../../selfDebug";

function understanding(primaryGoal: string, requestedDeliverables: string[] = []): UnderstandingResult {
  return {
    normalizedRequest: primaryGoal,
    primaryGoal,
    requestedDeliverables,
    explicitConstraints: [],
    prohibitedChanges: [],
    affectedPlatforms: ["web"],
    likelyProjectAreas: [],
    ambiguities: [],
    assumptions: [],
    requiresClarification: false,
    clarificationQuestion: null,
    semanticIntentConfidence: 0.9,
    source: "fast_path",
  };
}

function strategy(chosen: StrategyDecision["chosen"] = "patch"): StrategyDecision {
  return { requestId: "req_1", evaluated: [{ option: chosen, estimatedFilesTouched: 1, estimatedRegressionRisk: "low", rationale: "test fixture" }], chosen, reason: "test fixture" };
}

function checklist() {
  return { requestId: "req_1", items: [], emptyChecklistWarning: false, createdAt: Date.now(), updatedAt: Date.now() };
}

describe("Section 28 — Skill System, production-path (web)", () => {
  test("a real 'fix a build error' request is routed through listApplicableSkills -> invokeSkill exactly as aiEngine.ts does it", async () => {
    const u = understanding("Fix the build error in the checkout page");
    const s = strategy("patch");
    const applicable = listApplicableSkills({ understanding: u, strategyDecision: s });
    expect(applicable.length).toBeGreaterThan(0);
    const top = applicable[0];
    const output = await invokeSkill({ skillId: top.id, requestId: "req_1", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: ["src/checkout.ts"] });
    expect(output.skillId).toBe(top.id);
    expect(output.filesTouched).toEqual(["src/checkout.ts"]);
    expect(output.producedPlanFragment).toBeDefined();
  });

  test("a request that matches no registered skill falls through with 0 applicable skills — the planner proceeds unchanged", () => {
    const u = understanding("Please write a short poem about the ocean");
    const applicable = listApplicableSkills({ understanding: u, strategyDecision: strategy() });
    expect(applicable.length).toBe(0);
  });

  test("the 'deploy' skill genuinely calls the real deployTargets production code (loadDeployHistory), not a text stub", async () => {
    const u = understanding("Deploy the app to production", []);
    const s = strategy("patch");
    const output = await invokeSkill({ skillId: "deploy", requestId: "proj_deploy_test_1", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: [] });
    expect(output.usedTools).toContain("deployTargets.loadDeployHistory");
    expect(typeof (output.producedPlanFragment as { deployHistoryCount: number }).deployHistoryCount).toBe("number");
  });

  test("the 'fix_build' skill genuinely calls the real selfDebug.classifyFailure production code when given real DebugEvidence, matching a direct call exactly", async () => {
    const u = understanding("Fix the build error in the checkout page");
    const s = strategy("patch");
    const evidence = { errors: ["TypeError: cannot read property 'map' of null"], consoleLogs: [], whiteScreen: false, files: [] };
    const output = await invokeSkill({ skillId: "fix_build", requestId: "req_fixbuild_1", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: ["src/checkout.ts"], debugEvidence: evidence as never });
    expect(output.usedTools).toContain("selfDebug.classifyFailure");
    const directDiagnosis = classifyFailure(evidence as never);
    expect(output.producedPlanFragment).toEqual(directDiagnosis);
  });

  test("the 'fix_build' skill degrades honestly (descriptive stub) when no DebugEvidence is available yet", async () => {
    const u = understanding("Fix the build error in the checkout page");
    const s = strategy("patch");
    const output = await invokeSkill({ skillId: "fix_build", requestId: "req_fixbuild_2", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: ["src/checkout.ts"] });
    expect(output.usedTools).toEqual([]);
    expect(JSON.stringify(output.producedPlanFragment)).toContain("descriptive stub");
  });

  test("the 'create_component' skill genuinely calls the real modelCompletion.generateFilesFromModel production primitive when given a real complete transport + messages, matching a direct call exactly", async () => {
    const u = understanding("Add a login screen", ["login screen component"]);
    const s = strategy("patch");
    const messages = [{ role: "system" as const, content: "sys" }, { role: "user" as const, content: "Add a login screen" }];
    const fakeReply = "Here you go.\n```file:src/pages/Login.tsx\nexport default function Login() { return null; }\n```";
    const complete = async () => fakeReply;
    const output = await invokeSkill({
      skillId: "create_component",
      requestId: "req_create_component_1",
      understanding: u,
      requirementChecklist: checklist(),
      strategyDecision: s,
      relevantGraphNodes: [],
      complete,
      messages,
    });
    expect(output.usedTools).toContain("modelCompletion.generateFilesFromModel");
    expect(output.filesTouched).toEqual(["src/pages/Login.tsx"]);
    const fragment = output.producedPlanFragment as { raw: string; fileCount: number };
    expect(fragment.raw).toBe(fakeReply);
    expect(fragment.fileCount).toBe(1);
  });

  test("the 'create_component' skill degrades honestly (descriptive stub) when no completion transport/messages are available yet, and never fabricates file output", async () => {
    const u = understanding("Add a login screen", ["login screen component"]);
    const s = strategy("patch");
    const output = await invokeSkill({ skillId: "create_component", requestId: "req_create_component_2", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: [] });
    expect(output.usedTools).toEqual([]);
    expect(JSON.stringify(output.producedPlanFragment)).toContain("descriptive stub");
  });

  test("the 'generate_api' skill genuinely calls the real modelCompletion.generateFilesFromModel production primitive when given a real complete transport + messages (reuses the SAME primitive as create_component, no duplicate generation path)", async () => {
    const u = understanding("Add an API endpoint for checkout", ["checkout API endpoint"]);
    const s = strategy("patch");
    const messages = [{ role: "system" as const, content: "sys" }, { role: "user" as const, content: "Add an API endpoint for checkout" }];
    const fakeReply = "Here you go.\n```file:functions/checkout.ts\nexport default function handler() {}\n```";
    const complete = async () => fakeReply;
    const output = await invokeSkill({
      skillId: "generate_api",
      requestId: "req_generate_api_1",
      understanding: u,
      requirementChecklist: checklist(),
      strategyDecision: s,
      relevantGraphNodes: [],
      complete,
      messages,
    });
    expect(output.usedTools).toContain("modelCompletion.generateFilesFromModel");
    expect(output.filesTouched).toEqual(["functions/checkout.ts"]);
    const fragment = output.producedPlanFragment as { raw: string; fileCount: number };
    expect(fragment.raw).toBe(fakeReply);
    expect(fragment.fileCount).toBe(1);
  });

  test("the 'generate_api' skill degrades honestly (descriptive stub) when no completion transport/messages are available yet", async () => {
    const u = understanding("Add an API endpoint for checkout", ["checkout API endpoint"]);
    const s = strategy("patch");
    const output = await invokeSkill({ skillId: "generate_api", requestId: "req_generate_api_2", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: [] });
    expect(output.usedTools).toEqual([]);
    expect(JSON.stringify(output.producedPlanFragment)).toContain("descriptive stub");
  });

  test("the 'upgrade_dependency' skill genuinely calls the real modelCompletion.generateFilesFromModel production primitive when given a real complete transport + messages (reuses the SAME primitive, no duplicate generation path)", async () => {
    const u = understanding("Upgrade the expo SDK package to the latest version", ["expo SDK upgrade"]);
    const s = strategy("patch");
    const messages = [{ role: "system" as const, content: "sys" }, { role: "user" as const, content: "Upgrade the expo SDK package to the latest version" }];
    const fakeReply = "Here you go.\n```file:package.json\n{\"dependencies\":{}}\n```";
    const complete = async () => fakeReply;
    const output = await invokeSkill({
      skillId: "upgrade_dependency",
      requestId: "req_upgrade_dependency_1",
      understanding: u,
      requirementChecklist: checklist(),
      strategyDecision: s,
      relevantGraphNodes: [],
      complete,
      messages,
    });
    expect(output.usedTools).toContain("modelCompletion.generateFilesFromModel");
    expect(output.filesTouched).toEqual(["package.json"]);
    const fragment = output.producedPlanFragment as { raw: string; fileCount: number };
    expect(fragment.raw).toBe(fakeReply);
    expect(fragment.fileCount).toBe(1);
  });

  test("the 'upgrade_dependency' skill degrades honestly (descriptive stub) when no completion transport/messages are available yet", async () => {
    const u = understanding("Upgrade the expo SDK package to the latest version", ["expo SDK upgrade"]);
    const s = strategy("patch");
    const output = await invokeSkill({ skillId: "upgrade_dependency", requestId: "req_upgrade_dependency_2", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: [] });
    expect(output.usedTools).toEqual([]);
    expect(JSON.stringify(output.producedPlanFragment)).toContain("descriptive stub");
  });

  test("the 'analyze_crash' skill genuinely calls the real selfDebug.classifyFailure production code when given real DebugEvidence, matching a direct call exactly (same deterministic classification fix_build/debug_runtime use)", async () => {
    const u = understanding("Analyze this crash");
    const s = strategy("patch");
    const evidence = { errors: ["TypeError: cannot read property 'x' of undefined"], consoleLogs: [], whiteScreen: false, files: [] };
    const output = await invokeSkill({ skillId: "analyze_crash", requestId: "req_analyze_crash_1", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: ["src/app.ts"], debugEvidence: evidence as never });
    expect(output.usedTools).toContain("selfDebug.classifyFailure");
    const directDiagnosis = classifyFailure(evidence as never);
    expect(output.producedPlanFragment).toEqual(directDiagnosis);
  });

  test("the 'analyze_crash' skill degrades honestly (descriptive stub) when no DebugEvidence is available yet", async () => {
    const u = understanding("Analyze this crash");
    const s = strategy("patch");
    const output = await invokeSkill({ skillId: "analyze_crash", requestId: "req_analyze_crash_2", understanding: u, requirementChecklist: checklist(), strategyDecision: s, relevantGraphNodes: [] });
    expect(output.usedTools).toEqual([]);
    expect(JSON.stringify(output.producedPlanFragment)).toContain("descriptive stub");
  });

  test("a real streamBuild()-shaped request (real userPrompt text, no UnderstandingResult/StrategyDecision) is genuinely routed through matchGenerationSkillFromPrompt -> invokeSkill -> generateFilesFromModel, with the completion shim proving NO second network call is made", async () => {
    const userPrompt = "Add an API endpoint for checkout";
    const matchedSkillId = matchGenerationSkillFromPrompt(userPrompt);
    expect(matchedSkillId).toBe("generate_api");
    // This mirrors streamBuild()'s exact shim: `fullText` is the ONE real
    // completion already produced by the untouched streaming/failover loop;
    // the shim just returns it, so calling `complete` twice would prove a bug.
    const fullText = "Here you go.\n```file:functions/checkout.ts\nexport default function handler() {}\n```";
    let completeCallCount = 0;
    const complete = async () => {
      completeCallCount++;
      return fullText;
    };
    const skillMessages = [
      { role: "system" as const, content: "sys prompt" },
      { role: "user" as const, content: userPrompt },
    ];
    const output = await invokeSkill({
      skillId: matchedSkillId!,
      requestId: "web_build_test_1",
      relevantGraphNodes: ["functions/checkout.ts"],
      complete,
      messages: skillMessages,
    });
    expect(completeCallCount).toBe(1);
    expect(output.usedTools).toContain("modelCompletion.generateFilesFromModel");
    expect(output.filesTouched).toEqual(["functions/checkout.ts"]);
    const fragment = output.producedPlanFragment as { raw: string; fileCount: number };
    expect(fragment.raw).toBe(fullText);
    expect(fragment.fileCount).toBe(1);
  });

  test("matchGenerationSkillFromPrompt honestly returns null for a request matching none of the 3 text-matchable generation skills (streamBuild proceeds unchanged, no false routing)", () => {
    expect(matchGenerationSkillFromPrompt("Please write a short poem about the ocean")).toBeNull();
  });

  test("invoking a conceptually unsupported skill id fails honestly (never throws, never silently claims success)", async () => {
    const u = understanding("some request");
    const output = await invokeSkill({
      skillId: "not_a_real_skill" as never,
      requestId: "req_1",
      understanding: u,
      requirementChecklist: checklist(),
      strategyDecision: strategy(),
      relevantGraphNodes: [],
    });
    expect(output.filesTouched).toEqual([]);
    expect(JSON.stringify(output.producedPlanFragment)).toContain("not registered");
  });
});
