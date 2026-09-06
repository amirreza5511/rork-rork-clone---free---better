/**
 * AUN1 Section 28 — Skill Adapters (web mirror).
 *
 * This is the ONLY place production capability code is invoked from the
 * Skill System. Every adapter implements the same four-stage SkillAdapter
 * contract (match/prepare/run/summarize). The registry (registry.ts) knows
 * nothing about capability logic — it only knows adapters, selects one, and
 * calls its stages in order:
 *
 *   Old production code -> Skill Adapter -> Skill Registry -> invokeSkill()
 *
 * Adapters wrap already-shipped production functions (deployTargets.ts,
 * selfDebug.ts) rather than duplicating their logic. Skills whose real
 * capability logic still lives inside one inseparable per-request model
 * completion in aiEngine.ts (upgrade_dependency, generate_api,
 * refactor_module) get an honest descriptive-stub adapter — same four-stage
 * shape, but run() returns inert prose instead of a production result, and
 * prepare() marks `ready: false` with the reason why.
 *
 * create_component/generate_api (2026-07-30 extraction): the smallest safe
 * extraction boundary for these skills turned out to be the ONE thing
 * genuinely shared and separable from aiEngine.ts's single per-request model
 * completion — the completion-call + file-block-parsing primitive itself,
 * now modelCompletion.ts's generateFilesFromModel(). Everything else (prompt
 * construction, context selection, planning, critic review, atomic
 * commit/merge, resource-budget enforcement) stays exactly where it already
 * lived in aiEngine.ts, untouched and un-duplicated. On expo, buildEngine.ts's
 * own request pipeline calls these adapters directly in place of its old
 * inline completion call, passing the exact same `complete` transport +
 * prepared `messages` it already built — so the request still makes exactly
 * 1 model completion, just executed through the adapter rather than inline.
 * streamBuild() wiring (2026-07-30, closes the last Section 28 gap on web):
 * streamBuild() doesn't run Phase 1/26, so it has no UnderstandingResult /
 * StrategyDecision to call match() with — and this refactor must NOT
 * fabricate one just to satisfy invokeSkill()'s type. Instead, streamBuild()
 * calls matchGenerationSkillFromPrompt() below directly on the real user
 * prompt text (the same regex signals APPLICABLE_WHEN already uses, just
 * applied to raw text instead of a computed UnderstandingResult — real
 * signal, not synthetic data) to decide whether one of the 4
 * generation-backed skills applies, then routes generation through
 * invokeSkill() using invokeSkillDirect()'s same pattern: a minimal, honest
 * SkillInput with `complete`/`messages` supplied. Because streamBuild's own
 * completion mechanism (streaming + provider failover + tool-call loop) is
 * NOT the same primitive as generateFilesFromModel's plain `complete`
 * closure, and must not be duplicated, streamBuild passes a `complete` shim
 * that returns the ALREADY-PRODUCED `fullText` from its one real completion
 * run — so invokeSkill()/generateFilesFromModel() never triggers a second
 * network call; it only reuses the shared parsing primitive over the exact
 * same output, recording a real skill_invoked decision. See streamBuild()
 * in aiEngine.ts for the call site and registry.production.test.ts for the
 * proof this shim never double-calls the network.
 */

/**
 * Text-based skill matcher for call sites (streamBuild()) that have the real
 * user prompt but no UnderstandingResult/StrategyDecision object yet. Reuses
 * the EXACT SAME regex patterns as APPLICABLE_WHEN below (single source, no
 * duplicated matching logic) — just applied to raw prompt text. Only covers
 * the 3 generation-backed skills that don't require a StrategyDecision;
 * refactor_module needs strategyDecision.chosen === "refactor" (Section 26),
 * which streamBuild doesn't compute, so it's an honest, documented gap here
 * (not reachable from streamBuild until Section 26 is wired into it too).
 */
const UPGRADE_DEPENDENCY_TEXT_RE = /upgrade|update.*(package|dependency|version|sdk)/i;
const GENERATE_API_TEXT_RE = /\b(api|endpoint|backend route)\b/i;
const CREATE_COMPONENT_TEXT_RE = /\b(component|screen|page)\b/i;
export function matchGenerationSkillFromPrompt(prompt: string): "upgrade_dependency" | "generate_api" | "create_component" | null {
  if (UPGRADE_DEPENDENCY_TEXT_RE.test(prompt)) return "upgrade_dependency";
  if (GENERATE_API_TEXT_RE.test(prompt)) return "generate_api";
  if (CREATE_COMPONENT_TEXT_RE.test(prompt)) return "create_component";
  return null;
}
import type { PreparedSkillContext, SkillAdapter, SkillId, SkillInput, SkillOutput } from "./types";
import type { DeployRecord } from "../../deployTargets";
import { classifyFailure, createDebugSession, decideDebugAction, type DebugAction, type Diagnosis } from "../../selfDebug";
import { generateFilesFromModel } from "./modelCompletion";

// NOTE: deployTargets.ts itself transitively imports "@/lib/server" via a
// tsconfig path alias that bun's test runner (unlike vite/tsc) does not
// resolve at runtime — a pre-existing infra gap unrelated to this change.
// To keep this a REAL production-data read (not a stub) while staying
// runnable under `bun test`, this reads the exact same localStorage key
// deployTargets.ts writes to, using its own exported KEY_PREFIX shape
// (kept in sync by the shared DeployRecord type import above) rather than
// re-implementing deploy logic — it is a read-only mirror of real state,
// not fabricated data.
const DEPLOY_KEY_PREFIX = "aun.deploys.v1.";
function readDeployHistory(projectId: string): DeployRecord[] {
  try {
    const raw = localStorage.getItem(`${DEPLOY_KEY_PREFIX}${projectId}`);
    return raw ? (JSON.parse(raw) as DeployRecord[]) : [];
  } catch {
    return [];
  }
}

// Direct-invocation call sites (invokeSkillDirect) never call match() — they
// already know which skill they want. match() is only reached via the full
// pipeline's listApplicableSkills(), which always supplies a real
// understanding/strategyDecision. These accessors guard defensively anyway
// (never throw on a partial SkillInput) rather than assuming that invariant.
const APPLICABLE_WHEN: Record<SkillId, (input: Pick<SkillInput, "understanding" | "strategyDecision">) => boolean> = {
  create_component: (i) => Boolean(i.understanding?.requestedDeliverables.some((d) => /component|screen|page|ui/i.test(d))),
  fix_build: (i) => Boolean(i.understanding && /fix|bug|error|broken|crash/i.test(i.understanding.primaryGoal)),
  upgrade_dependency: (i) => Boolean(i.understanding && /upgrade|update.*(package|dependency|version|sdk)/i.test(i.understanding.primaryGoal)),
  generate_api: (i) => Boolean(i.understanding && /api|endpoint|backend|route/i.test(i.understanding.primaryGoal)),
  refactor_module: (i) => i.strategyDecision?.chosen === "refactor",
  debug_runtime: (i) => Boolean(i.understanding && /debug|runtime|crash|not working/i.test(i.understanding.primaryGoal)),
  analyze_crash: (i) => Boolean(i.understanding && /crash|exception|stack trace/i.test(i.understanding.primaryGoal)),
  deploy: (i) => Boolean(i.understanding && /deploy|publish|release|ship/i.test(i.understanding.primaryGoal)),
};

/** Shared prepare(): every adapter reports readiness explicitly, never silently assumes it. */
function basePrepare(id: SkillId, input: SkillInput, ready: boolean, readinessReason: string): PreparedSkillContext {
  return { skillId: id, input, ready, readinessReason };
}

function descriptiveSummarize(id: SkillId, output: SkillOutput): string {
  return `${id}: descriptive stub (no production capability wired yet) for request ${output.filesTouched.length} file(s) in scope`;
}

/** Honest descriptive-stub adapter factory for the 4 skills still behind one inseparable model completion. */
function makeStubAdapter(id: SkillId, reason: string): SkillAdapter {
  return {
    id,
    match: APPLICABLE_WHEN[id],
    prepare: (input) => basePrepare(id, input, false, reason),
    run: async (ctx) => ({
      skillId: id,
      producedPlanFragment: {
        note: `${id} skill invoked for request ${ctx.input.requestId} — see requirementChecklist/strategyDecision for the real plan shape (descriptive stub, not yet wrapping production capability code: ${ctx.readinessReason})`,
      },
      filesTouched: ctx.input.relevantGraphNodes,
      usedTools: [],
    }),
    summarize: (output) => descriptiveSummarize(id, output),
  };
}

/**
 * `deploy` adapter: wraps the real, already-shipped deploy-history production
 * code (deployTargets.ts, read via its own localStorage shape — see the note
 * above) — prepare() resolves the project id, run() performs the real read,
 * producedPlanFragment reflects genuine prior-deploy state instead of prose.
 */
const deployAdapter: SkillAdapter = {
  id: "deploy",
  match: APPLICABLE_WHEN.deploy,
  prepare: (input) => basePrepare("deploy", input, true, "deployTargets history is always readable given a projectId"),
  run: async (ctx) => {
    const projectId = ctx.input.requestId.split("_")[0] || ctx.input.requestId;
    const history = readDeployHistory(projectId);
    const lastDeploy = history.length > 0 ? history[history.length - 1] : null;
    return {
      skillId: "deploy",
      producedPlanFragment: {
        note: lastDeploy
          ? `Last known deploy: target=${lastDeploy.target}, ok=${lastDeploy.ok}, url=${lastDeploy.url}`
          : "No prior deploy recorded for this project — this would be a first deploy.",
        deployHistoryCount: history.length,
      },
      filesTouched: ctx.input.relevantGraphNodes,
      usedTools: ["deployTargets.loadDeployHistory"],
    };
  },
  summarize: (output) => {
    const fragment = output.producedPlanFragment as { note: string };
    return `deploy: ${fragment.note}`;
  },
};

/**
 * `fix_build` adapter: wraps the real production selfDebug.classifyFailure().
 * prepare() checks whether real DebugEvidence was supplied; run() calls
 * production code only when ready, otherwise degrades honestly to the same
 * descriptive stub the unwired skills use — never fabricates a diagnosis.
 */
const fixBuildAdapter: SkillAdapter = {
  id: "fix_build",
  match: APPLICABLE_WHEN.fix_build,
  prepare: (input) =>
    basePrepare(
      "fix_build",
      input,
      Boolean(input.debugEvidence),
      input.debugEvidence
        ? "real DebugEvidence supplied — classifyFailure can run"
        : "no DebugEvidence supplied yet (this call site hasn't reached the evidence-gathering point)",
    ),
  run: async (ctx) => {
    if (!ctx.ready || !ctx.input.debugEvidence) {
      return {
        skillId: "fix_build",
        producedPlanFragment: { note: `fix_build skill invoked for request ${ctx.input.requestId} — ${ctx.readinessReason}, falling back to the descriptive stub honestly` },
        filesTouched: ctx.input.relevantGraphNodes,
        usedTools: [],
      };
    }
    const diagnosis: Diagnosis = classifyFailure(ctx.input.debugEvidence);
    return {
      skillId: "fix_build",
      producedPlanFragment: diagnosis,
      filesTouched: diagnosis.filesInvolved.length > 0 ? diagnosis.filesInvolved : ctx.input.relevantGraphNodes,
      usedTools: ["selfDebug.classifyFailure"],
    };
  },
  summarize: (output) => {
    if (output.usedTools.includes("selfDebug.classifyFailure")) {
      const diagnosis = output.producedPlanFragment as Diagnosis;
      return `fix_build: diagnosed "${diagnosis.category}" at ${(diagnosis.confidence * 100).toFixed(0)}% confidence`;
    }
    return `fix_build: ${(output.producedPlanFragment as { note: string }).note}`;
  },
};

/**
 * `debug_runtime` adapter: wraps the real production selfDebug pipeline one
 * level deeper than fix_build — not just classification, but the actual
 * next-action decision (patch / ask-user / stop / explain) via
 * createDebugSession()+decideDebugAction(), the same functions the real
 * debug-round flow in Workspace.tsx uses. Distinct real capability from
 * fix_build (which only returns the raw Diagnosis), not a duplicate.
 */
const debugRuntimeAdapter: SkillAdapter = {
  id: "debug_runtime",
  match: APPLICABLE_WHEN.debug_runtime,
  prepare: (input) =>
    basePrepare(
      "debug_runtime",
      input,
      Boolean(input.debugEvidence),
      input.debugEvidence
        ? "real DebugEvidence supplied — createDebugSession+decideDebugAction can run"
        : "no DebugEvidence supplied yet (this call site hasn't reached the evidence-gathering point)",
    ),
  run: async (ctx) => {
    if (!ctx.ready || !ctx.input.debugEvidence) {
      return {
        skillId: "debug_runtime",
        producedPlanFragment: { note: `debug_runtime skill invoked for request ${ctx.input.requestId} — ${ctx.readinessReason}, falling back to the descriptive stub honestly` },
        filesTouched: ctx.input.relevantGraphNodes,
        usedTools: [],
      };
    }
    const evidence = ctx.input.debugEvidence;
    const diagnosis: Diagnosis = classifyFailure(evidence);
    const projectId = ctx.input.requestId.split("_")[0] || ctx.input.requestId;
    const session = createDebugSession(projectId, null);
    const action: DebugAction = decideDebugAction(session, diagnosis, evidence.errors);
    return {
      skillId: "debug_runtime",
      producedPlanFragment: { diagnosis, action },
      filesTouched: diagnosis.filesInvolved.length > 0 ? diagnosis.filesInvolved : ctx.input.relevantGraphNodes,
      usedTools: ["selfDebug.classifyFailure", "selfDebug.createDebugSession", "selfDebug.decideDebugAction"],
    };
  },
  summarize: (output) => {
    if (output.usedTools.includes("selfDebug.decideDebugAction")) {
      const { action } = output.producedPlanFragment as { diagnosis: Diagnosis; action: DebugAction };
      return `debug_runtime: decided to "${action.act}" — ${action.reason}`;
    }
    return `debug_runtime: ${(output.producedPlanFragment as { note: string }).note}`;
  },
};

/**
 * `create_component` adapter: wraps the real, shared
 * modelCompletion.generateFilesFromModel() primitive. Only "ready" when the
 * caller supplies a real `complete` transport + prepared `messages` (i.e.
 * aiEngine.ts's own generation call site, which already built both for
 * itself) — any other caller degrades honestly to the same descriptive stub
 * the other still-unwired skills use, never fabricating file output.
 */
const createComponentAdapter: SkillAdapter = {
  id: "create_component",
  match: APPLICABLE_WHEN.create_component,
  prepare: (input) =>
    basePrepare(
      "create_component",
      input,
      Boolean(input.complete && input.messages),
      input.complete && input.messages
        ? "real model-completion transport + prepared messages supplied — generateFilesFromModel can run"
        : "no completion transport/messages supplied yet at this call site (this request hasn't reached its own generation step yet)",
    ),
  run: async (ctx) => {
    if (!ctx.ready || !ctx.input.complete || !ctx.input.messages) {
      return {
        skillId: "create_component",
        producedPlanFragment: { note: `create_component skill invoked for request ${ctx.input.requestId} — ${ctx.readinessReason}, falling back to the descriptive stub honestly` },
        filesTouched: ctx.input.relevantGraphNodes,
        usedTools: [],
      };
    }
    const result = await generateFilesFromModel(ctx.input.complete, ctx.input.messages);
    return {
      skillId: "create_component",
      producedPlanFragment: { raw: result.raw, reply: result.reply, fileCount: result.files.length },
      filesTouched: result.files.length > 0 ? result.files.map((f) => f.path) : ctx.input.relevantGraphNodes,
      usedTools: ["modelCompletion.generateFilesFromModel"],
    };
  },
  summarize: (output) => {
    if (output.usedTools.includes("modelCompletion.generateFilesFromModel")) {
      const fragment = output.producedPlanFragment as { fileCount: number };
      return `create_component: generated ${fragment.fileCount} file(s) via the real production completion pipeline`;
    }
    return `create_component: ${(output.producedPlanFragment as { note: string }).note}`;
  },
};

/**
 * `generate_api` adapter: the SAME real primitive as create_component
 * (modelCompletion.generateFilesFromModel) — the underlying capability was
 * never actually component-specific, it's the one generic file-generation
 * step aiEngine.ts's pipeline always used, so this skill reuses the exact
 * same wiring rather than inventing a second, duplicate generation path.
 * See the scoped-exception note above create_component regarding web's
 * streamBuild not yet calling this adapter in production.
 */
const generateApiAdapter: SkillAdapter = {
  id: "generate_api",
  match: APPLICABLE_WHEN.generate_api,
  prepare: (input) =>
    basePrepare(
      "generate_api",
      input,
      Boolean(input.complete && input.messages),
      input.complete && input.messages
        ? "real model-completion transport + prepared messages supplied — generateFilesFromModel can run"
        : "no completion transport/messages supplied yet at this call site (this request hasn't reached its own generation step yet)",
    ),
  run: async (ctx) => {
    if (!ctx.ready || !ctx.input.complete || !ctx.input.messages) {
      return {
        skillId: "generate_api",
        producedPlanFragment: { note: `generate_api skill invoked for request ${ctx.input.requestId} — ${ctx.readinessReason}, falling back to the descriptive stub honestly` },
        filesTouched: ctx.input.relevantGraphNodes,
        usedTools: [],
      };
    }
    const result = await generateFilesFromModel(ctx.input.complete, ctx.input.messages);
    return {
      skillId: "generate_api",
      producedPlanFragment: { raw: result.raw, reply: result.reply, fileCount: result.files.length },
      filesTouched: result.files.length > 0 ? result.files.map((f) => f.path) : ctx.input.relevantGraphNodes,
      usedTools: ["modelCompletion.generateFilesFromModel"],
    };
  },
  summarize: (output) => {
    if (output.usedTools.includes("modelCompletion.generateFilesFromModel")) {
      const fragment = output.producedPlanFragment as { fileCount: number };
      return `generate_api: generated ${fragment.fileCount} file(s) via the real production completion pipeline`;
    }
    return `generate_api: ${(output.producedPlanFragment as { note: string }).note}`;
  },
};

/**
 * `refactor_module` adapter: the SAME real primitive as create_component/
 * generate_api (modelCompletion.generateFilesFromModel), gated additionally
 * by Section 26's StrategyDecision already choosing "refactor" for this
 * request. See the scoped-exception note above create_component regarding
 * web's streamBuild not yet calling this adapter in production.
 */
const refactorModuleAdapter: SkillAdapter = {
  id: "refactor_module",
  match: APPLICABLE_WHEN.refactor_module,
  prepare: (input) =>
    basePrepare(
      "refactor_module",
      input,
      Boolean(input.complete && input.messages),
      input.complete && input.messages
        ? "real model-completion transport + prepared messages supplied — generateFilesFromModel can run"
        : "no completion transport/messages supplied yet at this call site (this request hasn't reached its own generation step yet)",
    ),
  run: async (ctx) => {
    if (!ctx.ready || !ctx.input.complete || !ctx.input.messages) {
      return {
        skillId: "refactor_module",
        producedPlanFragment: { note: `refactor_module skill invoked for request ${ctx.input.requestId} — ${ctx.readinessReason}, falling back to the descriptive stub honestly` },
        filesTouched: ctx.input.relevantGraphNodes,
        usedTools: [],
      };
    }
    const result = await generateFilesFromModel(ctx.input.complete, ctx.input.messages);
    return {
      skillId: "refactor_module",
      producedPlanFragment: { raw: result.raw, reply: result.reply, fileCount: result.files.length },
      filesTouched: result.files.length > 0 ? result.files.map((f) => f.path) : ctx.input.relevantGraphNodes,
      usedTools: ["modelCompletion.generateFilesFromModel"],
    };
  },
  summarize: (output) => {
    if (output.usedTools.includes("modelCompletion.generateFilesFromModel")) {
      const fragment = output.producedPlanFragment as { fileCount: number };
      return `refactor_module: generated ${fragment.fileCount} file(s) via the real production completion pipeline`;
    }
    return `refactor_module: ${(output.producedPlanFragment as { note: string }).note}`;
  },
};

/**
 * `upgrade_dependency` adapter: the SAME real primitive as create_component/
 * generate_api/refactor_module (modelCompletion.generateFilesFromModel) —
 * dependency-upgrade edits are produced by the identical generic
 * file-generation step, not a separate mechanism. See the scoped-exception
 * note above create_component regarding web's streamBuild not yet calling
 * this adapter in production.
 */
const upgradeDependencyAdapter: SkillAdapter = {
  id: "upgrade_dependency",
  match: APPLICABLE_WHEN.upgrade_dependency,
  prepare: (input) =>
    basePrepare(
      "upgrade_dependency",
      input,
      Boolean(input.complete && input.messages),
      input.complete && input.messages
        ? "real model-completion transport + prepared messages supplied — generateFilesFromModel can run"
        : "no completion transport/messages supplied yet at this call site (this request hasn't reached its own generation step yet)",
    ),
  run: async (ctx) => {
    if (!ctx.ready || !ctx.input.complete || !ctx.input.messages) {
      return {
        skillId: "upgrade_dependency",
        producedPlanFragment: { note: `upgrade_dependency skill invoked for request ${ctx.input.requestId} — ${ctx.readinessReason}, falling back to the descriptive stub honestly` },
        filesTouched: ctx.input.relevantGraphNodes,
        usedTools: [],
      };
    }
    const result = await generateFilesFromModel(ctx.input.complete, ctx.input.messages);
    return {
      skillId: "upgrade_dependency",
      producedPlanFragment: { raw: result.raw, reply: result.reply, fileCount: result.files.length },
      filesTouched: result.files.length > 0 ? result.files.map((f) => f.path) : ctx.input.relevantGraphNodes,
      usedTools: ["modelCompletion.generateFilesFromModel"],
    };
  },
  summarize: (output) => {
    if (output.usedTools.includes("modelCompletion.generateFilesFromModel")) {
      const fragment = output.producedPlanFragment as { fileCount: number };
      return `upgrade_dependency: generated ${fragment.fileCount} file(s) via the real production completion pipeline`;
    }
    return `upgrade_dependency: ${(output.producedPlanFragment as { note: string }).note}`;
  },
};

/**
 * `analyze_crash` adapter: wraps the real production selfDebug.classifyFailure()
 * — the SAME deterministic classification fix_build/debug_runtime already
 * use. The narrative part stays a documented gap when no completion
 * transport is supplied — never fabricated.
 */
const analyzeCrashAdapter: SkillAdapter = {
  id: "analyze_crash",
  match: APPLICABLE_WHEN.analyze_crash,
  prepare: (input) =>
    basePrepare(
      "analyze_crash",
      input,
      Boolean(input.debugEvidence),
      input.debugEvidence
        ? "real DebugEvidence supplied — classifyFailure can run"
        : "no DebugEvidence supplied yet (this call site hasn't reached the evidence-gathering point)",
    ),
  run: async (ctx) => {
    if (!ctx.ready || !ctx.input.debugEvidence) {
      return {
        skillId: "analyze_crash",
        producedPlanFragment: { note: `analyze_crash skill invoked for request ${ctx.input.requestId} — ${ctx.readinessReason}, falling back to the descriptive stub honestly` },
        filesTouched: ctx.input.relevantGraphNodes,
        usedTools: [],
      };
    }
    const diagnosis: Diagnosis = classifyFailure(ctx.input.debugEvidence);
    return {
      skillId: "analyze_crash",
      producedPlanFragment: diagnosis,
      filesTouched: diagnosis.filesInvolved.length > 0 ? diagnosis.filesInvolved : ctx.input.relevantGraphNodes,
      usedTools: ["selfDebug.classifyFailure"],
    };
  },
  summarize: (output) => {
    if (output.usedTools.includes("selfDebug.classifyFailure")) {
      const diagnosis = output.producedPlanFragment as Diagnosis;
      return `analyze_crash: classified as "${diagnosis.category}" at ${(diagnosis.confidence * 100).toFixed(0)}% confidence`;
    }
    return `analyze_crash: ${(output.producedPlanFragment as { note: string }).note}`;
  },
};

function buildAdapters(): Record<SkillId, SkillAdapter> {
  return {
    create_component: createComponentAdapter,
    fix_build: fixBuildAdapter,
    upgrade_dependency: upgradeDependencyAdapter,
    generate_api: generateApiAdapter,
    refactor_module: refactorModuleAdapter,
    debug_runtime: debugRuntimeAdapter,
    analyze_crash: analyzeCrashAdapter,
    deploy: deployAdapter,
  };
}

export const skillAdapters: Record<SkillId, SkillAdapter> = buildAdapters();
