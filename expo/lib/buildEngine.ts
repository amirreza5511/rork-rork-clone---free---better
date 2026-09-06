/**
 * Phone build engine — talks DIRECTLY to the same Rork Toolkit AI Gateway the
 * web studio uses, with real project memory and real multi-file generation.
 * Chat and Build share ONE call: the model decides whether a reply is plain
 * chat or a full app (by whether it returns file blocks) — same rule as web.
 *
 * Fast-follow (this pass): MCP tools + agent delegation, via a simple
 * prompt-level convention (no function-calling API on this endpoint) — the
 * model can emit a fenced tool block, which is executed for real (a real MCP
 * server call or a real planner call), then fed back for one final reply.
 */
import type { BuildProject, ChatMessage } from "@/lib/buildProjects";
import { detectRejectionSignal, memoryPromptBlock, recordRejection, relevantEntries, type ProjectMemory } from "@/lib/buildMemory";
import { revalidateRecalledMemory, buildActiveMemoryDirective } from "@/lib/memoryActivation";
import { callMcpTool, loadMcpServers, type McpServer } from "@/lib/mcp";
import { planTasks, runTask } from "@/lib/agents";
import { runAgentTeam } from "@/lib/agentOrchestrator";
import { ensureFoldedAndBlock } from "@/lib/conversationMemory";
import { loadProjectIndex, findRippleEffects } from "@/lib/projectIndex";
import { selectRelevantContext } from "@/lib/contextSelector";
import { searchProject, formatSearchHits } from "@/lib/projectSearch";
import { detectBoundaryFlags, formatArchitectureModel, classifyFileRole } from "@/lib/architectureModel";
import { getProjectBrain } from "@/lib/projectBrain";
import { buildProjectHealthReport, formatProjectHealthReport } from "@/lib/projectHealth";
import { buildFeatureMap, formatFeatureMap } from "@/lib/featureMapping";
import { buildApiModel, formatApiModel } from "@/lib/apiIntelligence";
import { buildDatabaseModel, formatDatabaseModel } from "@/lib/databaseIntelligence";
import { buildUiModel, formatUiModel } from "@/lib/uiIntelligence";
import { buildServiceModel, formatServiceModel } from "@/lib/serviceIntelligence";
import { buildSemanticModel, formatSemanticModel } from "@/lib/projectSemanticModel";
import { assembleBrainContext } from "@/lib/reasoningContextBuilder";
import { buildDependencyModel, formatDependencyModel } from "@/lib/dependencyIntelligence";
import { buildRuntimeFlowModel, formatRuntimeFlowModel } from "@/lib/runtimeFlowAnalysis";
import { predictFollowOnChanges, formatChangePrediction } from "@/lib/changePrediction";
import { detectArchitectureDrift, formatDriftFindings } from "@/lib/driftDetection";
import { buildRefactoringSuggestions, formatRefactoringSuggestions } from "@/lib/refactoringIntelligence";
import { buildCrossLanguageModel, formatCrossLanguageModel } from "@/lib/crossLanguageModel";
import { buildCrossServiceModel, formatCrossServiceModel } from "@/lib/crossServiceModel";
import { verifyIndexConsistency, formatConsistencyReport } from "@/lib/consistencyVerification";
import { validateBrainConsistency, formatSelfValidation } from "@/lib/brainSelfValidation";
import { buildBrainSnapshot, saveBrainSnapshot } from "@/lib/snapshotEngine";
import { buildRequestPlan, formatRequestPlan } from "@/lib/requestPlanner";
import { decideRequirementRevision, buildRedesignDirective } from "@/lib/requirementRevision";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { updateBuildSession, recordParserRecovery, PRESERVED_RAW_LIMIT } from "@/lib/buildSession";
import { recoverTruncatedOutput } from "@/lib/parserRecovery";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";
import { detectUserPreference, buildPreferenceNote } from "@/lib/userPreferenceMemory";
import { applyGoalOwnership } from "@/lib/goalMemoryStore";
import { recordConversationTurn, recordEpisode } from "@/lib/conversationEpisodicMemory";
import { recordSemanticFact } from "@/lib/semanticProceduralMemory";
import { recordSharedRuntimeSignal } from "@/lib/sharedRuntimeMemory";
import { decideArchitectureReplacement, buildArchitectureReplacementDirective } from "@/lib/architectureReplacement";
import { detectUserDissatisfaction, buildDissatisfactionDirective } from "@/lib/userSatisfactionEngine";
import { classifyWebsiteArchetype, buildWebsiteIntelligenceNote } from "@/lib/websiteIntelligence";
import { understandWebsiteProject, buildProjectUnderstandingNote } from "@/lib/websiteProjectUnderstanding";
import { buildWebsitePlan, formatWebsitePlan } from "@/lib/websitePlanningEngine";
import { discoverWebsiteSkills, buildSkillFirstDirective } from "@/lib/websiteSkillDiscovery";
import { governWebsiteSkillCandidates, formatGovernedSkillDecision } from "@/lib/websiteAgentGovernance";
import { decideRedesignLoop } from "@/lib/websiteRedesignLoop";
import { findApplicableSkills, formatApplicableSkills } from "@/lib/websiteSkillLibrary";
import { decideWebsiteResearchNeed, buildWebsiteResearchDirective } from "@/lib/websiteResearchIntelligence";
import { detectTemplatePatterns, buildPremiumReplacementDirective } from "@/lib/premiumDesignReplacement";
import { inspectWholeProjectDeep } from "@/lib/pageInspection";
import { formatToolSelectionNote, relevantMcpTools, assessToolNecessity } from "@/lib/toolSelector";
import { buildToolRegistry, formatBuiltinToolListing, formatBuiltinToolUsageBlocks } from "@/lib/toolRegistry";
import { runToolCall } from "@/lib/toolRuntime";
import { formatToolResult } from "@/lib/toolTypes";
import type { ProjectFile } from "@/lib/buildProjects";
import { loadUserMemories, userMemoryPromptBlock } from "@/lib/userMemory";
import { relevanceCompress } from "@/lib/compress";
import { parseSurgicalPatches, mergePatchedFiles, detectIncompleteBlock, resolveBuildFiles, type PatchReport } from "@/lib/surgicalEdits";
import { newBudget, recordCall, isRepeatFailure, formatBudgetSummary, BudgetExceededError, type ExecutionBudget } from "@/lib/executionBudget";
import { BIG_BUILD_WORDS, classifyEffort, computeAllowance } from "@/lib/effortBudget";
import { explainRoute } from "@/lib/modelRouter";
import {
  evaluateMission,
  resolveMissionOutcome,
  storePendingMission,
  getPendingMission,
  clearPendingMission,
  isPendingConfirmation,
} from "@/lib/missionController";
import { recordDecision } from "@/lib/decisionTimeline";
import { startRuntimeRun, recordRuntimeStage, finishRuntimeRun, formatToolInvocationEvidence } from "@/lib/runtimeCoordinator";
import { runUnderstanding } from "@/lib/reasoningCore/understanding";
import { buildRequirementChecklist, checklistSummary, findProhibitionRisk } from "@/lib/reasoningCore/requirementChecklist";
import { assessConfidence, formatConfidenceCompact } from "@/lib/reasoningCore/confidence";
import { checkSufficiency, type MemoryEntryLike, type SufficiencyResult } from "@/lib/reasoningCore/sufficiency";
import { buildGraph, neighbors } from "@/lib/reasoningCore/dependencyGraph";
import { analyzeRootCause, summarizeRootCause } from "@/lib/reasoningCore/rootCause";
import { buildStrategyDecision } from "@/lib/reasoningCore/strategy";
import { budgetFor, selectTier, escalateIfUnderestimated } from "@/lib/reasoningCore/tiers";
import { buildCalibrationRecord, summarizeCalibrationRecord } from "@/lib/reasoningCore/calibration";
import { appendCalibrationRecordAndMaybeRecalibrate } from "@/lib/reasoningCore/calibrationLedger";
import type { ConfidenceAssessment, RequirementChecklist, UnderstandingResult } from "@/lib/reasoningCore/types";
import { runCritic, MAX_REVISIONS, type CriticInput, type CriticVerdict, type RestrictedContext, type PlanFragment } from "@/lib/reasoningCore/critic";
import { registerAgent, invokeAgent } from "@/lib/reasoningCore/agents/registry";
import { RESERVED_UNIMPLEMENTED_ROLES } from "@/lib/reasoningCore/agents/types";
import { classifyOverride, createCheckpoint, buildResumedRequestText, describeOverride, type PendingCheckpoint } from "@/lib/reasoningCore/clarification";
import { loadGoalState, saveGoalState, createEmptyGoalState, findMatchingGoal, updateStatus } from "@/lib/reasoningCore/goalManager";
import { verifyAcceptance, summarizeAcceptance } from "@/lib/reasoningCore/acceptanceVerification";
import { loadCheckpoint, saveCheckpoint, clearCheckpoint } from "@/lib/clarificationStore";
import { listApplicableSkills, invokeSkill } from "@/lib/reasoningCore/skills/registry";
import type { SkillId } from "@/lib/reasoningCore/skills/types";
import type { StrategyDecision } from "@/lib/reasoningCore/types";
import { checkResourceBudget, emptyUsage, recordUsage, summarizeResourceDecision, formatBudgetStopMessage, budgetStopActivityLog, type ResourceUsage } from "@/lib/reasoningCore/resourceManager";
import type { TierBudget as ResourceBudget } from "@/lib/reasoningCore/tiers";
import { buildSignature, findPattern, storePatternOnSuccess, summarizePatternMatch, loadPatternStore, savePatternStore } from "@/lib/reasoningCore/reasoningPatterns";
import { runLifecyclePass, isExcludedFromDefaultRetrieval, loadLifecycleState, saveLifecycleState } from "@/lib/reasoningCore/memoryLifecycle";
import { loadKnowledgeGraph, saveKnowledgeGraph, buildKnowledgeGraph, listStaleFeatures, findFeatureFor } from "@/lib/reasoningCore/knowledgeGraph";
import { getIncrementalProjectState } from "@/lib/reasoningCore/incrementalIndex";
import { buildWorldModel, saveWorldModel } from "@/lib/reasoningCore/worldModel";
import { isQualitativeGoal, checkOutcomeCriteria, summarizeGoalCompletion, measureOutcomeCriteria } from "@/lib/reasoningCore/goalCompletionVerification";
import { setOutcomeBaseline } from "@/lib/reasoningCore/goalManager";
import { computeSuccessMetrics } from "@/lib/successMetrics";
import { loadTimeline } from "@/lib/decisionTimeline";
import { checkConversationOwnership } from "@/lib/conversationOwnership";
import { decideClarificationEscalation } from "@/lib/clarificationEscalation";
import { filterPermissionSeeking } from "@/lib/responseQualityFilter";
// AUN2 — the deliberation engine is the canonical decision authority. Every
// major decision below goes through these wrappers; the deterministic modules
// they wrap are demoted to evidence providers, safety vetoes, budget
// constraints, and honest fallbacks (never the final decision-maker).
import {
  deliberateIntent,
  deliberateUnstatedRequirements,
  deliberateQuestionNecessity,
  deliberateExecutionStrategy,
  deliberateRejectionHandling,
  deliberateDesignDirection,
  deliberateArchitecture,
  deliberatePlanning,
  deliberateToolSelection,
  deliberateAgentSelection,
  deliberateResponsePlan,
  standardVetoes,
  buildInvalidatedDirections,
  evidence as ev,
  createTurnLedger,
  type DeliberationCallContext,
} from "@/lib/reasoningCore/deliberationWiring";
import { applyDeliberatedIntent } from "@/lib/reasoningCore/deliberation";
import { loadBuildSession } from "@/lib/buildSession";
import type { StrategyOption } from "@/lib/reasoningCore/types";

// AUN1 Phase 4 (Planner-Critic Review): registers the real critic implementation
// under the "critic" role the very first time this module loads — orchestration
// code below calls invokeAgent(), never runCritic() directly, per Section 17's
// "never bypass the registry" rule.
registerAgent("critic", async (input) => {
  const verdict = runCritic({
    understanding: input.understanding,
    requirementChecklist: input.requirementChecklist,
    plan: input.plan as PlanFragment,
    restrictedContext: input.restrictedContext as RestrictedContext,
  });
  return { role: "critic", verdict: verdict.verdict, findings: verdict.findings.map((f) => ({ rubric: f.rubric, severity: f.severity, detail: f.detail })) };
});

const TOOLKIT_URL: string = process.env.EXPO_PUBLIC_TOOLKIT_URL ?? "https://toolkit.rork.com";
const TOOLKIT_AUTH: string = process.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY ?? "rork_web_delegated_auth";

function toolSystemPrompt(mcpServers: McpServer[], userText: string): string {
  // AUN2 Phase 3 (Tool Intelligence Platform), Section 7 — the tool listing
  // now comes from the one real registry (`buildToolRegistry`) instead of
  // hand-assembling `allTools`/`lines` inline from `mcpServers` directly.
  // Phase 6 (Choosing the Right Tool for the Job, mobile mirror): when many
  // MCP tools are connected, narrow the list offered to the ones relevant to
  // this request instead of always dumping every connected tool.
  const registry = buildToolRegistry(mcpServers);
  const mcpRegistryEntries = registry.filter((t) => t.kind === "mcp");
  const allTools = mcpRegistryEntries.map((t) => ({ serverName: t.serverName ?? "", toolName: t.name.split(".").slice(1).join(".") || t.name, description: t.description }));
  const offered = relevantMcpTools(userText, allTools);
  const offeredSet = new Set(offered.map((t) => `${t.serverName}.${t.toolName}`));
  const lines: string[] = mcpRegistryEntries.filter((t) => offeredSet.has(t.id)).map((t) => "  - " + t.name + (t.description ? ": " + t.description : ""));
  const toolLines = lines.length > 0 ? lines.join("\n") : "  (none connected)";
  // AUN2 Phase 3, Section 6 (Dynamic Tool Discovery) — the built-in tool
  // listing and usage examples below are now generated FROM the registry's
  // own BUILTIN_TOOLS data instead of being a second hand-typed copy that
  // could silently drift from what's actually registered.
  const builtinLines = formatBuiltinToolListing(registry);
  const builtinUsageBlocks = formatBuiltinToolUsageBlocks(registry);
  const selectionNote = formatToolSelectionNote(offered.length, allTools.length);
  // AUN2 Phase 3, Section 10 (Tool Selection Intelligence) — a real,
  // deterministic pre-filter judgment on whether THIS request likely needs
  // any tool at all, surfaced as an explicit note rather than leaving that
  // judgment entirely to the model's own unstated inference.
  const necessity = assessToolNecessity(userText);
  const necessityNote = `TOOL NECESSITY (Phase 3, Section 10): ${necessity.likelyNeeded ? "a tool is likely useful here" : "a tool is probably NOT needed here"} — ${necessity.reason}.`;
  return [
    necessityNote,
    ...(selectionNote ? [selectionNote, ""] : []),
    "You are AUN Deep Mind's mobile build engine — the SAME assistant as the desktop studio, running on the user's phone.",
    "The user describes an app or a change. If it needs real code, output a short 1-2 sentence summary then ONE fenced block PER FILE:",
    "```file:index.html",
    "<full content>",
    "```",
    "For a SMALL change to an EXISTING large file, prefer a surgical patch instead of rewriting the whole file — output ONE fenced block PER hunk:",
    "```patch:index.html",
    "<<<<<<< SEARCH",
    "<exact existing lines to find>",
    "=======",
    "<replacement lines>",
    ">>>>>>> REPLACE",
    "```",
    "The SEARCH text must match the current file EXACTLY ONCE (copy it verbatim, don't paraphrase) — if you're not confident it's unique, add more surrounding lines, or just output a full ```file: block instead. Patches never create new files. Small/new files still use full ```file: blocks.",
    "For plain questions/conversation, just reply normally with no file blocks.",
    "The user may write in English, Persian, or Finglish — always reply in English.",
    "",
    "Tools available this turn (use at most once, only if genuinely needed, before writing files):",
    "Connected MCP tools:",
    toolLines,
    ...builtinLines,
    "To use a tool, output ONLY one fenced block (nothing else) and stop — you'll get the real result back and can continue:",
    "```tool:call_mcp_tool",
    '{"server":"<server name>","tool":"<tool name>","args":{}}',
    "```",
    "or",
    ...builtinUsageBlocks,
  ].join("\n");
}

export interface BuildResult {
  reply: string;
  files: { path: string; content: string }[];
  patchReport: PatchReport | null;
  /** CT-3 (Phase 3 enforcement, mobile mirror): set when the actual file scope
   * materially exceeded the plan defined BEFORE generation — the caller MUST hold
   * these files (not merge them into the project) until the user explicitly confirms
   * or asks for a narrower retry. null when the build stayed within its planned scope. */
  scopeDrift: { plannedScopeSize: number; actualCount: number; outside: string[] } | null;
  /** AUN2 Phase 1 (Runtime Coordinator, Section 9): the id of the tracked run this
   * result came from — callers use this to record the remaining stages
   * (verification/save/memory_update/learning) that happen after this function
   * returns, on the SAME run, instead of starting an untracked second run. */
  runtimeRunId: string;
  /** AUN1 Phase 1 (Semantic Understanding Contract): the structured read of this
   * request every later reasoning-core phase will consume. Present for every
   * request (fast_path source for trivial input, model_extracted otherwise). */
  understanding: UnderstandingResult | null;
  /** AUN1 Section 13 (Requirement Checklist): single source of truth derived
   * directly from `understanding` — null only when understanding itself is null. */
  requirementChecklist: RequirementChecklist | null;
  /** AUN1 Phase 2 (Evidence-Based Confidence Engine): six-dimension evidence-backed
   * confidence read for this request. null when the mission controller short-circuited
   * before understanding ran (there is nothing yet to assess). */
  confidence: ConfidenceAssessment | null;
}

/**
 * Phase 22 (mobile mirror) — an honest, real progress trail: each event fires
 * exactly when that real step happens (recall, tool call, delegation,
 * generation, parsing) — never faked/simulated timing, so what's shown always
 * matches what's actually happening.
 */
export interface BuildEvent {
  type: "tool_start" | "tool_end" | "tool_error";
  tool: string;
  detail: string;
}

/**
 * Phase 2 (mobile mirror of web's decideCapabilities): a fast, zero-cost
 * classification of what this request needs, logged for verification. Phone
 * has no separate chat/build split (one call decides via file blocks), so
 * this only decides the capability flags — it does not fork the call.
 */
export interface CapabilityDecision {
  requestKind: "greeting" | "question" | "research" | "small_edit" | "big_build";
  needsWebSearch: boolean;
  needsAgentDelegation: boolean;
}

const RESEARCH_HINT = /\b(latest|current|today|now|news|price|prices|release|released|version|update[ds]?|202\d|recent(ly)?)\b/i;

export function decideCapabilities(text: string, isFirstBuild: boolean): CapabilityDecision {
  const t = text.trim().toLowerCase();
  if (t.length === 0 || /^(hi|hey|hello|sup|yo)\b/.test(t)) {
    return { requestKind: "greeting", needsWebSearch: false, needsAgentDelegation: false };
  }
  const isQuestion = /[?؟]\s*$/.test(t) || /^(what|why|how|when|where|which|who|can |could |do |does |did |is |are )/.test(t);
  // Fixed (Phase 2 audit): this used to keep its OWN separately-maintained
  // big-build word list that had actually drifted from effortBudget.ts's list
  // (e.g. missing "backend"/"database"/"architecture"/"multi-page", and
  // "full " instead of "full app") — the two classifiers could disagree about
  // whether the exact same request needed agent delegation. Now imports the
  // one shared list instead of a second copy.
  if (isQuestion && !BIG_BUILD_WORDS.some((w) => t.includes(w))) {
    const needsWebSearch = RESEARCH_HINT.test(t);
    return { requestKind: needsWebSearch ? "research" : "question", needsWebSearch, needsAgentDelegation: false };
  }
  const featureCount = (t.match(/\band\b|,|\+/g) ?? []).length;
  const big = (isFirstBuild && t.length > 30) || BIG_BUILD_WORDS.some((w) => t.includes(w)) || featureCount >= 3 || t.length > 220;
  return { requestKind: big ? "big_build" : "small_edit", needsWebSearch: false, needsAgentDelegation: big };
}

interface ApiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Parses ```file:path fenced blocks out of a raw model reply. */
function parseFiles(raw: string): { path: string; content: string }[] {
  const files: { path: string; content: string }[] = [];
  const re = /```file:([^\n]+)\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    files.push({ path: m[1].trim(), content: m[2].replace(/\n$/, "") });
  }
  return files;
}

function stripFileBlocks(raw: string): string {
  return raw.replace(/```file:[^\n]+\n[\s\S]*?```/g, "").trim();
}

function parseToolBlock(raw: string): { name: string; args: Record<string, unknown> } | null {
  const m = raw.match(/```tool:([\w_]+)\n([\s\S]*?)```/);
  if (!m) return null;
  try {
    return { name: m[1].trim(), args: m[2].trim() ? (JSON.parse(m[2].trim()) as Record<string, unknown>) : {} };
  } catch {
    return null;
  }
}

// AUN2 Phase 3 (Tool Intelligence Platform), Section 1 — Tool Runtime: the
// actual dispatch logic now lives in the standalone, independently tested
// `toolRuntime.ts` module. This function is a thin formatting wrapper that
// keeps every existing caller's `Promise<string>` contract unchanged.
async function runOneToolCall(name: string, args: Record<string, unknown>, files?: ProjectFile[], projectId?: string): Promise<string> {
  const result = await runToolCall(name, args, files, projectId);
  return formatToolResult(result);
}

export async function runBuildChat(
  project: BuildProject,
  memory: ProjectMemory,
  userText: string,
  signal?: AbortSignal,
  onEvent?: (event: BuildEvent) => void,
): Promise<BuildResult & { recalledMemory: string[] }> {
  const emit = (e: BuildEvent) => onEvent?.(e);
  // AUN2 Phase 1 (Runtime Coordinator, Sections 5 & 9): one tracked run record
  // for this request's whole journey through the pipeline, started before any
  // stage below runs. Every existing stage below still calls its own real
  // implementation unchanged — this only proves the fixed order was followed.
  const runId = await startRuntimeRun(project.id, userText);
  void recordRuntimeStage(project.id, runId, "intake", `Request received (${userText.length} chars)`);
  // Backlog BL-5 (Phase 3 gap, mobile mirror): captured below once the plan is
  // computed, compared against the actual files produced at the end of this
  // function.
  let plannedScopeSize: number | null = null;
  // AUN1 Section 28 extraction: the top-matched skill for this request (if
  // any), captured here so the LATER generation call site (after `messages`
  // is built, further down this function) can route create_component
  // through its real adapter instead of the old inline completion call —
  // without duplicating the completion itself (see modelCompletion.ts).
  let matchedSkillIdForGeneration: SkillId | null = null;
  let strategyDecisionForGeneration: StrategyDecision | null = null;
  // CT-3 (Phase 3 enforcement, mobile mirror): the permitted file paths for THIS
  // request, defined BEFORE generation — compared against the actual files produced
  // below so drift can be caught and held, not just reported after the fact.
  let plannedPaths: Set<string> | null = null;
  emit({ type: "tool_start", tool: "memory", detail: "recalling relevant project + user memory…" });
  const recalled = relevantEntries(memory, userText);
  emit({ type: "tool_end", tool: "memory", detail: recalled.length > 0 ? `recalled ${recalled.length} fact(s)` : "no directly relevant facts found" });
  // AUN1 Phase 5 (Persistent Clarification and User Override): checked FIRST,
  // before Mission Controller/Phase 1 — if a checkpoint from an EARLIER turn is
  // still open for this project, this message is interpreted as the resolution
  // to that pending question, never as a brand-new request, so the user is
  // never asked to retype the original ask.
  const openCheckpoint: PendingCheckpoint | null = await loadCheckpoint(project.id);
  if (openCheckpoint) {
    const choice = classifyOverride(userText);
    void recordDecision(project.id, "clarification_resolved", describeOverride(choice), `checkpointId=${openCheckpoint.id}`);
    if (choice.type === "cancel") {
      await clearCheckpoint(project.id);
      return {
        reply: "Cancelled — I won't proceed with that request. Let me know if you'd like to try something else.",
        files: [],
        patchReport: null,
        scopeDrift: null,
        understanding: null,
        requirementChecklist: null,
        confidence: null,
        runtimeRunId: runId,
        recalledMemory: recalled.map((e) => e.text),
      };
    }
    if (choice.type === "show_assumptions_first") {
      const nextCheckpoint: PendingCheckpoint = { ...openCheckpoint, status: "awaiting_assumption_confirmation" };
      await saveCheckpoint(project.id, nextCheckpoint);
      const assumptions = openCheckpoint.understanding.assumptions;
      return {
        reply: assumptions.length > 0
          ? `Here's what I'd be assuming if you want me to continue:\n${assumptions.map((a) => `- ${a}`).join("\n")}\n\nSay "continue anyway" to proceed with these, or answer the original question: "${openCheckpoint.question}"`
          : `I don't have any specific assumptions recorded for this one — could you answer: "${openCheckpoint.question}"?`,
        files: [],
        patchReport: null,
        scopeDrift: null,
        understanding: openCheckpoint.understanding,
        requirementChecklist: null,
        confidence: null,
        runtimeRunId: runId,
        recalledMemory: recalled.map((e) => e.text),
      };
    }
    // "answer", "continue_with_assumptions", and "minimal_safe_scope" all resume
    // the ORIGINAL request (never the literal reply text) so the rest of the
    // pipeline below runs exactly once more, normally, with the combined text.
    await clearCheckpoint(project.id);
    userText =
      choice.type === "answer"
        ? buildResumedRequestText(openCheckpoint, choice.text)
        : choice.type === "minimal_safe_scope"
          ? `${openCheckpoint.originalRequest}\n\n(User asked to proceed with the smallest safe scope only — do the minimum necessary, do not add extra unrequested work.)`
          : `${openCheckpoint.originalRequest}\n\n(User asked to continue with your best assumptions — proceed using: ${openCheckpoint.understanding.assumptions.join(" ") || "your best reasonable judgment"}.)`;
    emit({ type: "tool_end", tool: "reasoning", detail: `Continuing with your answer to: "${openCheckpoint.question}"` });
  }
  // Mission Controller (Phase 1 of the 5-piece plan): a fast, zero-AI-call
  // gate BEFORE any of the expensive work below (context assembly, agent
  // delegation, generation). Pending-decision flow: if a PRIOR message was
  // held (blocked/reject_low_value) and THIS message reads as an explicit
  // confirmation, resume the ORIGINAL held request verbatim instead of the
  // literal confirmation text — the user never has to retype it.
  let effectiveText = userText;
  let forceMinimal = false;
  let forceFullPlanning = false;
  const pending = await getPendingMission(project.id);
  if (pending && isPendingConfirmation(userText)) {
    await clearPendingMission(project.id);
    effectiveText = pending.originalText;
    emit({ type: "tool_end", tool: "mission_controller", detail: `Resuming the held request: "${pending.originalText}"` });
    forceMinimal = pending.verdict.selectedExecutionPath === "minimal_patch";
    forceFullPlanning = pending.verdict.selectedExecutionPath === "full_planning";
    void recordRuntimeStage(project.id, runId, "sanity_gate", `Resumed a held request: "${pending.originalText.slice(0, 80)}"`);
  } else {
    const mission = evaluateMission(userText, memory);
    if (mission.userMessage) {
      emit({ type: "tool_end", tool: "mission_controller", detail: mission.userMessage });
    }
    // Decision Timeline (Phase 3 of the 5-piece plan): log every non-"proceed"
    // Mission Controller verdict as a real decision entry, not just a chat
    // note — so "why is this here / why was this skipped" has a real answer
    // later, same as web's Workspace.tsx wiring.
    void recordRuntimeStage(project.id, runId, "sanity_gate", `${mission.decision}: ${mission.reason}`, mission.holdForConfirmation ? "held" : mission.decision === "proceed" ? "ok" : "blocked");
    if (mission.decision !== "proceed") {
      void recordDecision(
        project.id,
        mission.decision === "reuse" ? "reuse" : mission.holdForConfirmation ? "rejection" : "build",
        mission.userMessage || mission.reason,
        mission.reason,
      );
    }
    if (mission.holdForConfirmation) {
      await storePendingMission(project.id, userText, mission);
    }
    const outcome = resolveMissionOutcome(mission);
    if (outcome.shortCircuit) {
      return {
        reply: mission.userMessage,
        files: [],
        patchReport: null,
        scopeDrift: null,
        understanding: null,
        requirementChecklist: null,
        confidence: null,
        runtimeRunId: runId,
        recalledMemory: recalled.map((e) => e.text),
      };
    }
    forceMinimal = outcome.proceedWithPath === "minimal_patch";
    forceFullPlanning = outcome.proceedWithPath === "full_planning";
  }
  userText = effectiveText;
  // AUN1 Phase 1 (Semantic Understanding Contract) + Section 13 (Requirement
  // Checklist): a structured, typed read of the request every later reasoning
  // phase will consume. Fast-path (0 model calls) for trivial/style-only
  // input; one schema-constrained model call otherwise, capped at 1 retry.
  // TRANSPORT HEALTH IS SHARED ACROSS THE WHOLE TURN. The real production
  // failure mode was NOT slowness: when the gateway returns 5xx, understanding
  // fails, which LOWERS confidence, which made the turn "non-trivial", which ran
  // MORE model calls against the same dead transport — a broken model caused
  // more work instead of less. Recording the failure here lets deliberation skip
  // straight to its honest deterministic fallback.
  let transportFailedThisTurn = false;
  const trackedComplete = async (prompt: string): Promise<string> => {
    try {
      return await complete([{ role: "user", content: prompt }]);
    } catch (err) {
      transportFailedThisTurn = true;
      throw err;
    }
  };
  const structuralUnderstanding = await runUnderstanding(userText, recalled.map((e) => e.text).join("; "), {
    complete: trackedComplete,
  });
  // AUN2 — INTENT INTERPRETATION IS NOW DELIBERATED, NOT EXTRACTED.
  // runUnderstanding above is demoted to a STRUCTURAL EVIDENCE PROVIDER: its
  // prohibitedChanges/affectedPlatforms/areas are real facts, but it no longer
  // decides what the user actually wants — its old fallback simply echoed the
  // user's own sentence back as the "goal", which is the reactive behavior this
  // engine replaces. Trivial chat skips deliberation entirely (no budget spend).
  let understanding: UnderstandingResult = structuralUnderstanding;
  const deliberationSession = await loadBuildSession(project.id).catch(() => null);
  const priorRejectedDirections = (deliberationSession?.rejectedDirections ?? []).map((d) => `previously rejected ${d.kind}: ${d.summary}`);
  const isTrivialTurn = structuralUnderstanding.semanticIntentConfidence >= 0.9 && structuralUnderstanding.requestedDeliverables.length === 0;
  // AUN2 LATENCY CEILING (real production bug fix): eleven domains each holding
  // their OWN budget meant one turn could serialize eleven budgets and stay
  // silent for minutes, which to the user is indistinguishable from the build
  // being dead. ONE ledger is created per turn and shared by every domain, so
  // total deliberation cost per turn is bounded no matter how many decisions
  // run. Once it is empty, remaining domains take their honest deterministic
  // fallback rather than extending the turn.
  // A conversational turn (nothing to build) gets a much smaller pot than a real
  // build turn: it still deliberates, but it can never spend build-sized latency
  // on a question the user expects an immediate answer to.
  const isConversationalTurn = structuralUnderstanding.requestedDeliverables.length === 0;
  const turnLedger = createTurnLedger(
    Date.now(),
    isConversationalTurn ? { maxModelCalls: 3, maxMs: 12000 } : undefined,
  );
  // If the transport already failed while building understanding, the breaker
  // starts tripped: every domain takes its deterministic fallback immediately
  // instead of repeating a proven-broken round-trip.
  turnLedger.transportFailed = transportFailedThisTurn;
  const deliberationCtx: DeliberationCallContext = {
    projectId: project.id,
    requestText: userText,
    deps: { complete: (prompt) => complete([{ role: "user", content: prompt }]) },
    invalidatedDirections: priorRejectedDirections,
    turnLedger,
    vetoes: standardVetoes({
      understanding: structuralUnderstanding,
      boundaryFlags: [],
      fileBudget: null,
      invalidatedDirections: priorRejectedDirections,
    }),
  };
  const intentEvidence = [
    ev("structural_extraction", "reasoningCore/understanding.ts", `deliverables=${structuralUnderstanding.requestedDeliverables.join("; ") || "(none)"}; platforms=${structuralUnderstanding.affectedPlatforms.join(",")}; prohibited=${structuralUnderstanding.prohibitedChanges.join("; ") || "(none)"}`),
    ev("project_files", "project.files", project.files.length === 0 ? "the project has no files yet — this is a first build" : `${project.files.length} existing file(s): ${project.files.slice(0, 12).map((f) => f.path).join(", ")}`),
    ev("project_memory", "memoryStore", recalled.map((e) => e.text).join("; ").slice(0, 500) || "(no durable project memory yet)"),
  ];
  if (deliberationSession) {
    intentEvidence.push(
      ev("build_session", "buildSession.ts", `goal=${deliberationSession.goalStatement ?? "(none)"}; architecture=${deliberationSession.currentArchitectureSummary ?? "(none)"}; completion=${deliberationSession.completionState}; dissatisfaction=${deliberationSession.dissatisfactionCount}`),
    );
  }
  if (!isTrivialTurn) {
    const intentDecision = await deliberateIntent(deliberationCtx, intentEvidence, structuralUnderstanding.primaryGoal);
    understanding = applyDeliberatedIntent(structuralUnderstanding, intentDecision);
    void recordDecision(
      project.id,
      "build",
      `Deliberated intent (${intentDecision.source}): ${intentDecision.chosen}`,
      intentDecision.trace.rejected.length > 0
        ? `rejected ${intentDecision.trace.rejected.length} interpretation(s): ${intentDecision.trace.rejected.map((r) => r.approach.slice(0, 60)).join(" | ")}`
        : intentDecision.trace.winningReason,
    );
    // AUN2 — UNSTATED REQUIREMENT INFERENCE. This capability did not exist in any
    // form before: the deterministic path never inferred anything the user did
    // not literally type.
    const unstatedDecision = await deliberateUnstatedRequirements(deliberationCtx, intentEvidence);
    if (unstatedDecision.source !== "deterministic_fallback" && unstatedDecision.chosen.trim().length > 0) {
      void recordDecision(project.id, "build", `Inferred unstated requirements: ${unstatedDecision.chosen}`, unstatedDecision.trace.winningReason);
      understanding = {
        ...understanding,
        assumptions: Array.from(new Set([...understanding.assumptions, `inferred (not stated by the user): ${unstatedDecision.chosen}`])).slice(0, 8),
      };
    }
  }
  const requirementChecklist = buildRequirementChecklist(project.id + "_" + Date.now().toString(36), understanding);
  void recordDecision(
    project.id,
    "build",
    `Understood (${understanding.source}, confidence ${understanding.semanticIntentConfidence.toFixed(2)}): ${understanding.primaryGoal}`,
    `Checklist: ${checklistSummary(requirementChecklist)}`,
  );
  // AUN1 Section 23 (Goal Manager): consulted right after Phase 1 understanding
  // is produced. Real behavioral effect: when this request matches an existing
  // Goal via the lightweight title/description similarity heuristic, the match
  // is logged and the goal is moved to in_progress (never forced when no clear
  // match exists, per the module's own documented threshold).
  let goalRoutingNote: string | null = null;
  let matchedGoalForCompletion: Awaited<ReturnType<typeof findMatchingGoal>> = undefined;
  try {
    const goalState = (await loadGoalState(project.id)) ?? createEmptyGoalState(project.id);
    const matchedGoal = findMatchingGoal(goalState, `${understanding.primaryGoal} ${understanding.requestedDeliverables.join(" ")}`);
    if (matchedGoal) {
      matchedGoalForCompletion = matchedGoal;
      const mission = goalState.missions[matchedGoal.missionId];
      goalRoutingNote = `Working on: ${matchedGoal.title}${mission ? ` (part of ${mission.title})` : ""}`;
      void recordDecision(
        project.id,
        "goal_routing",
        goalRoutingNote,
        `matched goal ${matchedGoal.id} via title/description similarity`,
      );
      const nextState = matchedGoal.status === "not_started" ? updateStatus(goalState, "goal", matchedGoal.id, "in_progress") : goalState;
      await saveGoalState({ ...nextState, activeGoalId: matchedGoal.id });
    }
  } catch {
    // Corrupted/unreadable goal state -> proceed with the plain per-request
    // pipeline, never block a request over missing goal state (documented fallback).
  }
  // AUN1 Section 18 (Reasoning Patterns) closure pass: consulted right after
  // Phase 1 understanding, using a real persisted per-project pattern store
  // (survives restarts). Real behavioral effect: a matching prior successful
  // pattern's plan outline is folded into the system prompt as a starting
  // draft below — the full checklist/confidence/critic pipeline still runs,
  // this never skips verification, only primes the first draft.
  const patternSignature = buildSignature(understanding);
  let matchedPattern: Awaited<ReturnType<typeof findPattern>> = undefined;
  try {
    const patternStore = await loadPatternStore(project.id);
    matchedPattern = findPattern(patternStore, patternSignature);
    if (matchedPattern) {
      void recordDecision(
        project.id,
        "pattern_matched",
        summarizePatternMatch(matchedPattern),
        `signature=${patternSignature}, successCount=${matchedPattern.successCount}`,
      );
    }
  } catch {
    // Corrupted/unreadable pattern store -> proceed with no pattern match (documented fallback).
  }
  // AUN1 Section 30 (Memory Lifecycle) closure pass: a real lifecycle pass
  // over this project's actual persisted memory, gated by a real persisted
  // lifecycle state store (survives restarts, never re-litigates an already
  // -archived/deleted/merged entry). Real behavioral effect: entries this
  // pass excludes (expired "rejected" entries past their relevance window,
  // etc.) are filtered out of `recalled`/the memory prompt block below —
  // memory retrieval measurably changes, not just a dormant helper.
  let lifecycleFilteredRecalled = recalled;
  try {
    const lifecycleState = await loadLifecycleState(project.id);
    // Stricter closure pass: real staleFeatureIds (Section 15) and a real
    // entryFeatureId mapping (text-matched against known feature owners/
    // names) replace the previous permanently-empty Set()/{} placeholders —
    // this makes the "archive" action genuinely reachable in production
    // whenever this project's persisted knowledge graph marks a feature
    // stale, not just in isolated unit tests.
    let staleFeatureIds = new Set<string>();
    const entryFeatureId: Record<string, string | undefined> = {};
    try {
      const knowledgeGraph = await loadKnowledgeGraph(project.id);
      if (knowledgeGraph) {
        staleFeatureIds = new Set(listStaleFeatures(knowledgeGraph).map((f) => f.featureId));
        for (const entry of memory.entries) {
          const lowerText = entry.text.toLowerCase();
          const matchedFeature = Object.values(knowledgeGraph.features).find(
            (f) => lowerText.includes(f.name.toLowerCase()) || lowerText.includes(f.owner.toLowerCase()),
          );
          if (matchedFeature) entryFeatureId[entry.id] = matchedFeature.featureId;
        }
      }
    } catch {
      // No persisted knowledge graph yet for this project -> archive stays honestly unreachable this pass.
    }
    // codeContradictedIds: reuses this same request's real Section 13
    // memory_vs_code conflict detection (already computed by checkSufficiency
    // below) rather than a second, separate conflict detector — the delete
    // trigger only ever fires from a genuine, already-detected conflict.
    const codeContradictedIds = new Set<string>();
    for (const entry of memory.entries) {
      const touchesKnownArea = understanding.likelyProjectAreas.some((area) => entry.text.toLowerCase().includes(area.toLowerCase()));
      const claimsAbsent = /doesn'?t exist|not present|missing|hasn'?t been (added|built)/i.test(entry.text);
      if (touchesKnownArea && claimsAbsent && project.files.some((f) => understanding.likelyProjectAreas.some((area) => f.path.toLowerCase().includes(area.toLowerCase()) && f.content.trim().length > 0))) {
        codeContradictedIds.add(entry.id);
      }
    }
    const { decisions: lifecycleDecisions, state: nextLifecycleState } = runLifecyclePass(memory.entries, lifecycleState, staleFeatureIds, codeContradictedIds, entryFeatureId);
    if (lifecycleDecisions.length > 0) {
      await saveLifecycleState(project.id, nextLifecycleState);
      void recordDecision(
        project.id,
        "memory_lifecycle",
        `Memory lifecycle pass: ${lifecycleDecisions.map((d) => d.action).join(", ")} (${lifecycleDecisions.length} entrie(s) affected)`,
        lifecycleDecisions.map((d) => d.reason).join(" | "),
      );
    }
    lifecycleFilteredRecalled = recalled.filter((e) => !isExcludedFromDefaultRetrieval(e.id, nextLifecycleState));
  } catch {
    // Corrupted/unreadable lifecycle state -> proceed with the unfiltered recall (documented fallback).
  }
  if (understanding.requiresClarification && understanding.clarificationQuestion) {
    const earlyEscalation = decideClarificationEscalation({
      question: understanding.clarificationQuestion,
      hasActiveGoal: Boolean(matchedGoalForCompletion),
      hasProjectContext: project.files.length > 0,
      hasMemory: lifecycleFilteredRecalled.length > 0,
      researchAvailable: (await loadMcpServers()).length > 0,
    });
    // AUN2 — QUESTION NECESSITY IS DELIBERATED. A question is never the opening
    // move: the engine must first try to resolve the ambiguity by reasoning over
    // the real evidence. decideClarificationEscalation is demoted to a safety
    // veto (it can still FORBID asking), never the decision to ask.
    const necessity = await deliberateQuestionNecessity(
      deliberationCtx,
      [
        ev("pending_question", "reasoningCore/understanding.ts", understanding.clarificationQuestion),
        ev("project_files", "project.files", project.files.length === 0 ? "no files yet" : `${project.files.length} file(s): ${project.files.slice(0, 12).map((f) => f.path).join(", ")}`),
        ev("project_memory", "memoryStore", lifecycleFilteredRecalled.map((e) => e.text).join("; ").slice(0, 500) || "(none)"),
        ev("active_goal", "reasoningCore/goalManager.ts", matchedGoalForCompletion ? "an active goal already exists for this project" : "(no active goal)"),
      ],
      true,
      understanding.clarificationQuestion,
    );
    const deliberationResolvedIt = !necessity.needsClarification && necessity.mappedOption !== "ask" && necessity.source !== "deterministic_fallback";
    if (deliberationResolvedIt) {
      void recordDecision(
        project.id,
        "clarification_resolved",
        `Deliberation resolved the ambiguity without asking: ${necessity.chosen}`,
        necessity.trace.winningReason,
      );
      understanding = { ...understanding, requiresClarification: false, clarificationQuestion: null, primaryGoal: necessity.chosen };
    } else if (earlyEscalation.allowClarify) {
      const question = necessity.clarificationQuestion ?? understanding.clarificationQuestion;
      await saveCheckpoint(project.id, createCheckpoint(userText, understanding, [], question));
      return {
        reply: question,
        files: [],
        patchReport: null,
        scopeDrift: null,
        understanding,
        requirementChecklist,
        confidence: null,
        runtimeRunId: runId,
        recalledMemory: recalled.map((e) => e.text),
      };
    }
    void recordDecision(project.id, "clarification_resolved", `Clarification escalation (Phase 1 short-circuit): ${earlyEscalation.reason}`, `fallback=${earlyEscalation.fallback}`);
  }
  // AUN1 Phase 2 (Evidence-Based Confidence Engine): deterministic, 0 extra model
  // calls — scores this request's intent/context/memory/plan from data already
  // produced above (understanding + memory recall) PLUS the real context selection
  // computed here (hoisted above the confidence call so context reflects what was
  // actually found, not a placeholder 0/0). Critic review (Phase 4) doesn't exist
  // yet, so the plan dimension honestly degrades to a documented baseline.
  const projectIndexForConfidence = project.files.length > 0 ? await loadProjectIndex(project.id) : undefined;
  const earlySelection = project.files.length > 0 ? selectRelevantContext(project.files, projectIndexForConfidence, userText, project.id) : null;
  // AUN1 Phase 3 (Context Sufficiency + bounded re-check loop): explicit,
  // typed check for missing facts/evidence/blocking unknowns before the
  // confidence assessment and any generation call. Bounded to a max of 2
  // passes; real corrective action per gap (targeted dependency-graph
  // expansion, not a blind retry); real prohibition check before execution.
  const depGraph = project.files.length > 0 ? buildGraph(project.files) : undefined;
  // AUN1 Section 15 (Living Project Knowledge Graph) closure pass: build and
  // persist the real feature-level knowledge graph from this request's real
  // ProjectIndex + DependencyGraph, so Section 30's memory-lifecycle archive
  // path (and any other consumer calling loadKnowledgeGraph) reads genuine
  // data instead of permanently seeing "no graph persisted yet". Cheap (0
  // model calls, pure structural composition over data already computed
  // above) so it's safe to run every request rather than only on a cadence.
  if (projectIndexForConfidence && depGraph) {
    try {
      // AUN1 Section 16 (Incremental Indexing) closure pass: routes this same
      // pass through the real per-process incremental cache so repeat
      // requests for the same project genuinely reuse applyIncrementalUpdate's
      // incremental path (not a fresh buildKnowledgeGraph every request), and
      // deletions/large change sets honestly fall back exactly per its own
      // documented rules. staleFeatureIds from this pass feed Section 30.
      const incremental = getIncrementalProjectState(project.id, project.files);
      const knowledgeGraph = incremental.knowledgeGraph;
      await saveKnowledgeGraph(project.id, knowledgeGraph);
      // AUN1 Section 24 (World Model) closure pass: piggybacks on this same
      // pass (real package.json/known-SDK-import detection over data already
      // available), so external systems (Expo, Supabase, Stripe, etc.) and
      // their real usedByFeatureIds/usedByFilePaths blast radius are genuinely
      // persisted per project, not a dormant, never-invoked module.
      try {
        const worldModel = buildWorldModel(project.files, depGraph, knowledgeGraph);
        await saveWorldModel(project.id, worldModel);
      } catch {
        // Structural composition failure -> next request's loadWorldModel sees the last-good persisted model (or none), never crashes this one.
      }
    } catch {
      // Structural composition failure -> next request's loadKnowledgeGraph sees the last-good persisted graph (or none), never crashes this one.
    }
  }
  const memoryEntriesForSufficiency: MemoryEntryLike[] = recalled.map((e) => ({
    key: e.section ?? e.text.slice(0, 24),
    text: e.text,
    touchesAreas: understanding.likelyProjectAreas.filter((area) => e.text.toLowerCase().includes(area.toLowerCase())),
  }));
  const requireWebExpoParity = understanding.affectedPlatforms.includes("both");
  // AUN1 section 33/6 tier gating: trivial/small_patch tiers get a lightweight
  // single-pass check with no corrective loop (mechanical gaps like a missing
  // related test never block a clear small edit) — only medium/large_critical
  // run the full bounded 2-pass loop. Tier estimated from the same wordcount/
  // area-count signals requestPlanner.ts already uses, before context/plan exist.
  const wordCount = userText.trim().split(/\s+/).filter(Boolean).length;
  const earlyTier = selectTier({
    requestedDeliverablesCount: understanding.requestedDeliverables.length,
    affectedPlatforms: understanding.affectedPlatforms,
    likelyProjectAreasCount: understanding.likelyProjectAreas.length,
    existingSizeLabel: project.files.length === 0 ? "large" : wordCount > 40 ? "medium" : wordCount > 12 ? "small" : "trivial",
    existingRiskLabel: "unknown",
  });
  const runFullSufficiencyLoop = budgetFor(earlyTier).fullSufficiencyLoop;
  let sufficiencyContextFiles = earlySelection?.primary ?? project.files;
  let sufficiency: SufficiencyResult = checkSufficiency({
    understanding,
    contextFiles: sufficiencyContextFiles,
    index: projectIndexForConfidence,
    depGraph,
    memoryEntries: memoryEntriesForSufficiency,
    requireWebExpoParity,
    passCount: 1,
  });
  void recordDecision(
    project.id,
    "context_recheck",
    `Sufficiency pass ${sufficiency.passCount} (tier ${earlyTier}): ${sufficiency.sufficient ? "sufficient" : `${sufficiency.missing.length} gap(s), ${sufficiency.conflicts.length} conflict(s)`}`,
    `action=${sufficiency.action.type}`,
  );
  if (runFullSufficiencyLoop && (sufficiency.action.type === "expand_dependency_graph" || sufficiency.action.type === "retrieve_architecture_neighbors")) {
    // Real targeted retrieval (not a blind retry): pull in the actual
    // dependency-graph neighbors of the files already selected, once, then
    // re-check — this is pass 2, the bounded maximum.
    const targetPaths = new Set(sufficiencyContextFiles.map((f) => f.path));
    if (depGraph) {
      for (const f of sufficiencyContextFiles) {
        for (const n of neighbors(depGraph, f.path, 1)) targetPaths.add(n);
      }
    }
    const expanded = project.files.filter((f) => targetPaths.has(f.path));
    sufficiencyContextFiles = expanded.length > sufficiencyContextFiles.length ? expanded : project.files;
    sufficiency = checkSufficiency({
      understanding,
      contextFiles: sufficiencyContextFiles,
      index: projectIndexForConfidence,
      depGraph,
      memoryEntries: memoryEntriesForSufficiency,
      requireWebExpoParity,
      passCount: 2,
    });
    void recordDecision(
      project.id,
      "context_recheck",
      `Sufficiency pass ${sufficiency.passCount} (after targeted retrieval): ${sufficiency.sufficient ? "sufficient" : `${sufficiency.missing.length} gap(s) remain`}`,
      `action=${sufficiency.action.type}`,
    );
  }
  // Lightweight tiers: a mechanical gap-filling action (never a real Phase-1
  // clarify/stop) is informational only, never blocking, for a trivial/small
  // edit — satisfies scenario 7 ("clear small edit -> no unnecessary re-check
  // loop"). Genuine clarify/stop below still always applies at every tier.
  const sufficiencyBlocksExecution = runFullSufficiencyLoop || sufficiency.action.type === "clarify" || sufficiency.action.type === "stop";
  if (sufficiencyBlocksExecution && sufficiency.action.type === "clarify") {
    // AUN Autonomous Conversation & Project Leadership Sprint — Section 1
    // (Conversation Ownership): never ask the user to explain/decide
    // something AUN itself already decided and recorded this project.
    const ownershipCheck = checkConversationOwnership(sufficiency.action.question, (await loadTimeline(project.id)).entries);
    // Real Chat Quality Sprint — clarification-last-resort escalation gate:
    // BuildSession/context > memory > research > bounded assumptions all
    // outrank a clarifying question, unless the missing piece is a genuinely
    // unresolvable external fact (a secret/credential).
    const escalation = decideClarificationEscalation({
      question: sufficiency.action.question,
      hasActiveGoal: Boolean(matchedGoalForCompletion),
      hasProjectContext: (earlySelection?.primary.length ?? 0) > 0,
      hasMemory: lifecycleFilteredRecalled.length > 0,
      researchAvailable: (await loadMcpServers()).length > 0,
    });
    if (ownershipCheck.ownedByAun) {
      void recordDecision(project.id, "clarification_resolved", ownershipCheck.note ?? "Conversation ownership: suppressed a self-answerable clarifying question", `matched decision: ${ownershipCheck.matchedDecision?.summary ?? ""}`);
    } else if (!escalation.allowClarify) {
      void recordDecision(project.id, "clarification_resolved", `Clarification escalation: ${escalation.reason}`, `fallback=${escalation.fallback}`);
    } else {
    await saveCheckpoint(project.id, createCheckpoint(userText, understanding, sufficiency.missing, sufficiency.action.question));
    return {
      reply: sufficiency.action.question,
      files: [],
      patchReport: null,
      scopeDrift: null,
      understanding,
      requirementChecklist,
      confidence: null,
      runtimeRunId: runId,
      recalledMemory: recalled.map((e) => e.text),
    };
    }
  }
  if (sufficiencyBlocksExecution && sufficiency.action.type === "stop") {
    return {
      reply: `I'm stopping before making changes — ${sufficiency.action.reason} Let me know how you'd like to proceed.`,
      files: [],
      patchReport: null,
      scopeDrift: null,
      understanding,
      requirementChecklist,
      confidence: null,
      runtimeRunId: runId,
      recalledMemory: recalled.map((e) => e.text),
    };
  }
  // Phase 3 (scenario 10): a prohibited action detected before execution
  // short-circuits exactly like a sufficiency stop — never silently proceeds
  // into generation once a stated prohibition is at risk.
  const prohibitionRisk = findProhibitionRisk(requirementChecklist, sufficiencyContextFiles.map((f) => f.path));
  if (prohibitionRisk) {
    void recordDecision(project.id, "context_recheck", `Prohibition risk detected before execution: "${prohibitionRisk.description}"`, "action=stop");
    return {
      reply: `I'm stopping before making changes — this request risks touching something you explicitly said not to change ("${prohibitionRisk.description}"). Let me know how you'd like to proceed.`,
      files: [],
      patchReport: null,
      scopeDrift: null,
      understanding,
      requirementChecklist,
      confidence: null,
      runtimeRunId: runId,
      recalledMemory: recalled.map((e) => e.text),
    };
  }
  const effectiveSelection = earlySelection ? { ...earlySelection, primary: sufficiencyContextFiles, narrowed: earlySelection.narrowed || sufficiencyContextFiles.length !== earlySelection.primary.length } : null;
  // Real "insufficient context" evidence: the project has files but nothing in
  // them was found relevant to this request. Real "stale-memory conflict"
  // evidence: a previously REJECTED suggestion was just recalled as relevant to
  // this exact request (the user may be re-asking for something memory says was
  // already declined).
  const requiredEvidenceKinds = project.files.length > 0 ? 1 : 0;
  const presentEvidenceKinds = effectiveSelection && effectiveSelection.primary.length > 0 ? 1 : 0;
  const rejectedConflicts = recalled.filter((e) => e.section === "rejected").length > 0 ? 1 : 0;
  const confidence = assessConfidence({
    userText,
    understanding,
    context: {
      requiredEvidenceKinds,
      presentEvidenceKinds,
      projectIndexUpdatedAt: projectIndexForConfidence?.updatedAt ?? null,
      now: Date.now(),
    },
    memory: {
      entryScores: recalled.map(() => 1),
      relevanceFloor: 0,
      unresolvedConflicts: rejectedConflicts,
    },
    plan: { criticBlockingFindings: null, criticWarningFindings: null },
  });
  const confidenceCompact = formatConfidenceCompact(confidence);
  void recordDecision(
    project.id,
    "confidence_assessed",
    confidenceCompact ? `Confidence: ${confidenceCompact}` : "Confidence: high across all scored dimensions",
    `overallAction=${confidence.overallAction}`,
  );
  // AUN1 Phase 2 real downstream use of ConfidenceAssessment (not just logged):
  // "clarify"/"stop" short-circuit before any generation call, exactly like
  // Phase 1's own requiresClarification short-circuit above; "retrieve_more_context"
  // forces the FULL file list into the prompt instead of the narrowed selection —
  // the one real corrective action available today since Phase 3 doesn't exist yet.
  if (confidence.overallAction === "clarify") {
    const question = understanding.clarificationQuestion ?? `Before I make changes to "${userText}", could you clarify exactly what you'd like done?`;
    const confidenceEscalation = decideClarificationEscalation({
      question,
      hasActiveGoal: Boolean(matchedGoalForCompletion),
      hasProjectContext: (earlySelection?.primary.length ?? 0) > 0,
      hasMemory: lifecycleFilteredRecalled.length > 0,
      researchAvailable: (await loadMcpServers()).length > 0,
    });
    if (confidenceEscalation.allowClarify) {
      return {
        reply: question,
        files: [],
        patchReport: null,
        scopeDrift: null,
        understanding,
        requirementChecklist,
        confidence,
        runtimeRunId: runId,
        recalledMemory: recalled.map((e) => e.text),
      };
    }
    void recordDecision(project.id, "clarification_resolved", `Clarification escalation (Phase 2 confidence short-circuit): ${confidenceEscalation.reason}`, `fallback=${confidenceEscalation.fallback}`);
  }
  if (confidence.overallAction === "stop") {
    return {
      reply: `I'm stopping before making changes — ${confidence.plan.reason || "the plan for this request doesn't look safe to execute yet"}. Let me know how you'd like to proceed.`,
      files: [],
      patchReport: null,
      scopeDrift: null,
      understanding,
      requirementChecklist,
      confidence,
      runtimeRunId: runId,
      recalledMemory: recalled.map((e) => e.text),
    };
  }
  const forceFullContext = confidence.overallAction === "retrieve_more_context";
  const mcpServers = await loadMcpServers();
  let systemPrompt = toolSystemPrompt(mcpServers, userText);
  // AUN1 Section 29 (Resource Manager) — hoisted so the continuous mid-loop
  // enforcement below (which runs regardless of which branch built the
  // context) can see the real budget/usage-so-far computed inside the
  // project.files.length > 0 branch; the no-files branch below simply never
  // reassigns these away from their safe empty defaults.
  let resourceBudget: ResourceBudget = budgetFor(earlyTier);
  let resourceUsage: ResourceUsage = emptyUsage();
  if (project.files.length > 0) {
    // Phase 8 (mobile mirror): pick only the files relevant to this request
    // (ranked via the Phase 7 index) instead of always dumping every file —
    // small projects still get everything, nothing critical is silently dropped.
    // AUN1 Phase 2: reuse the selection already computed above for the confidence
    // check; if Phase 2 flagged retrieve_more_context (insufficient evidence found),
    // fall back to the full unnarrowed file list as the real corrective action.
    const projectIndex = projectIndexForConfidence ?? (await loadProjectIndex(project.id));
    const selection = forceFullContext && effectiveSelection && effectiveSelection.primary.length === 0
      ? { ...effectiveSelection, primary: project.files, narrowed: false, omittedSummary: null }
      : effectiveSelection ?? selectRelevantContext(project.files, projectIndex, userText, project.id);
    systemPrompt += `\n\nCurrent project files (${project.files.length}): ${project.files.map((f: ProjectFile) => f.path).join(", ")}\n${selection.primary
      .map((f: ProjectFile) => `\`\`\`file:${f.path}\n${f.content.slice(0, 6000)}\n\`\`\``)
      .join("\n")}`;
    if (selection.narrowed && selection.omittedSummary) {
      systemPrompt += `\n\n(Other project files exist but weren't relevant to this request, so their full content isn't shown — ask about any by name/path to see it:\n${selection.omittedSummary})`;
    }
    // Phase 2 (Smarter Context, mobile mirror): explain WHY each file was
    // picked — a direct keyword match vs. pulled in as a dependency.
    if (selection.narrowed && Object.keys(selection.reasons).length > 0) {
      const why = selection.primary.map((f: ProjectFile) => `- ${f.path}: ${selection.reasons[f.path] ?? "included"}`).join("\n");
      systemPrompt += `\n\nWHY THESE FILES (Phase 2):\n${why}`;
    }
    // Phase 14: warn upfront about shared/widely-used files in this selection so a
    // rename or structural change gets applied everywhere at once, not partially.
    const rippleWarnings = selection.primary
      .map((f: ProjectFile) => ({ f, ripple: findRippleEffects(projectIndex, f.path) }))
      .filter(({ ripple }) => ripple.isShared)
      .map(({ f, ripple }) => {
        const bits: string[] = [];
        if (ripple.dependents.length > 0) bits.push(`referenced by: ${ripple.dependents.join(", ")}${ripple.truncated ? " (+more not listed — large project, partial list)" : ""}`);
        if (ripple.exportedNames.length > 0) bits.push(`defines: ${ripple.exportedNames.slice(0, 8).join(", ")}`);
        return `- ${f.path} is shared (${bits.join(" | ")}) — if you rename or restructure anything it defines, update every file that uses it in this same pass, not just this one.`;
      });
    if (rippleWarnings.length > 0) {
      systemPrompt += `\n\nRIPPLE-EFFECT CHECK (Phase 14 — from the project's dependency map, before you edit):\n${rippleWarnings.join("\n")}\nIf unsure whether something else references a name you're changing, use call_mcp_tool with search_project first.`;
    }
    // Phase 1 (Project Brain, mobile mirror): one composed structural
    // understanding — same architecture model as before, plus a
    // platform/deployment guess — read by every caller instead of each
    // recomputing its own model separately.
    const brain = getProjectBrain(project.id, projectIndex);
    let boundaryFlagCount = 0;
    if (brain) {
      const archBlock = formatArchitectureModel(brain.architecture);
      const boundaryFlags = detectBoundaryFlags(brain.architecture, selection.primary.map((f: ProjectFile) => f.path), userText);
      boundaryFlagCount = boundaryFlags.length;
      // AUN2 Project Brain phase (Sections 15/16/18, mobile) — advisory-only
      // duplicate-logic/dead-code/health rollup, injected alongside the rest
      // of the brain so the model can see it without a separate pass.
      const health = buildProjectHealthReport(projectIndex!, brain.architecture);
      const healthBlock = formatProjectHealthReport(health);
      // AUN2 Project Brain phase (Section 5, mobile) — groups files into
      // user-facing feature clusters so the model sees "what feature is this",
      // not just "what role is this file". Advisory context, never blocks.
      const features = buildFeatureMap(projectIndex!);
      const featureBlock = formatFeatureMap(features);
      // AUN2 Project Brain phase (Section 6, mobile) — real per-endpoint model
      // (method+path+definers+callers) parsed from raw file content, not just
      // the backend/external file-level role buckets above.
      const apiModel = buildApiModel(project.files);
      const apiBlock = formatApiModel(apiModel);
      // AUN2 Project Brain phase (Section 7, mobile) — real table/schema/
      // relation model parsed from raw file content (SQL/Prisma/Supabase
      // usage), not just the database file-level role bucket above.
      const dbModel = buildDatabaseModel(project.files);
      const dbBlock = formatDatabaseModel(dbModel);
      // AUN2 Project Brain phase (Section 8, mobile) — real component
      // inventory + navigation-flow graph parsed from raw file content, not
      // just the frontend/routing file-level role buckets above.
      const uiModel = buildUiModel(project.files);
      const uiBlock = formatUiModel(uiModel);
      // AUN2 Project Brain phase (Section 9, mobile) — real per-service
      // capability model (which files use which external services, and
      // their real exported capabilities), not just the coarse "external"
      // role bucket above.
      const serviceModel = buildServiceModel(project.files, projectIndex!);
      const serviceBlock = formatServiceModel(serviceModel);
      // AUN2 Project Brain phase (Section 1, mobile) — real semantic model:
      // declared app identity (from package.json/app.json), real domains
      // (Section 5's feature clusters), and recurring concepts (Section 2's
      // graph) — a genuine "what IS this project" summary, not a structural
      // role count.
      const semanticModel = buildSemanticModel(project.files, projectIndex!, features);
      const semanticBlock = formatSemanticModel(semanticModel);
      // Phase 6 Sections 5-21 migration (Semantic Memory, Section 20): reuse
      // this already-real semantic model as the source event, dual-write it
      // durably (fire-and-forget, never blocks generation).
      if (semanticModel.appName) {
        recordSemanticFact(project.id, `${semanticModel.appName}: ${semanticModel.appDescription ?? ""}`.trim());
      }
      // AUN2 Project Brain phase (Section 10-external, mobile) — real declared-vs-used package.json model.
      const dependencyBlock = formatDependencyModel(buildDependencyModel(project.files));
      // AUN2 Project Brain phase (Section 11, mobile) — static approximation of cross-file call flow.
      const runtimeFlowBlock = formatRuntimeFlowModel(buildRuntimeFlowModel(project.files, projectIndex!));
      // AUN2 Project Brain phase (Section 13, mobile) — predicted follow-on changes for the primary planned file.
      const firstPlannedPath: string | undefined = selection.primary[0]?.path;
      const changePredictionBlock = firstPlannedPath ? formatChangePrediction(predictFollowOnChanges(projectIndex!, features, firstPlannedPath)) : "";
      // AUN2 Project Brain phase (Section 14, mobile) — real divergence from this project's own convention.
      const driftFindings = detectArchitectureDrift(projectIndex!);
      const driftBlock = formatDriftFindings(driftFindings);
      // AUN2 Project Brain phase (Section 17, mobile) — actionable suggestions derived from Sections 14/15/16.
      const refactorBlock = formatRefactoringSuggestions(buildRefactoringSuggestions(health.duplicates, health.deadCode, driftFindings));
      // AUN2 Project Brain phase (Section 27, mobile) — real language spread.
      const crossLanguageBlock = formatCrossLanguageModel(buildCrossLanguageModel(project.files));
      // AUN2 Project Brain phase (Section 28, mobile) — real cross-boundary edges.
      const crossServiceBlock = formatCrossServiceModel(buildCrossServiceModel(brain.architecture, apiModel, serviceModel));
      // AUN2 Project Brain phase (Section 29, mobile) — real staleness check of the stored index.
      const consistencyBlock = formatConsistencyReport(verifyIndexConsistency(projectIndex!, project.files));
      // AUN2 Project Brain phase (Section 30, mobile) — real internal contradiction check.
      const selfValidationBlock = formatSelfValidation(validateBrainConsistency(health.deadCode, uiModel, serviceModel));
      // AUN2 Project Brain phase (Section 21, mobile) — persist a point-in-time brain snapshot (fire-and-forget).
      try {
        void saveBrainSnapshot(buildBrainSnapshot(projectIndex!, brain.architecture, health));
      } catch {
        // snapshot history only — safe to skip
      }
      // AUN2 Project Brain phase (Sections 24/26, mobile) — the ONE named
      // function that owns final brain-bundle assembly, replacing five
      // separate inline concatenations with one ordered, testable call.
      const brainBlocks = assembleBrainContext({
        platform: brain.platform,
        archBlock,
        boundaryFlags,
        healthBlock,
        featureBlock,
        apiBlock,
        dbBlock,
        uiBlock,
        serviceBlock,
        semanticBlock,
        dependencyBlock,
        runtimeFlowBlock,
        changePredictionBlock,
        driftBlock,
        refactorBlock,
        crossLanguageBlock,
        crossServiceBlock,
        consistencyBlock,
        selfValidationBlock,
      });
      if (brainBlocks.length > 0) systemPrompt += `\n\n${brainBlocks.join("\n\n")}`;
    }
    // AUN1 Section 26 (Strategy Layer): before the concrete plan is sized,
    // explicitly evaluate patch/refactor/rewrite/split/ignore/ask against the
    // real DependencyGraph (Section 14), never leaving the approach implicit
    // in the plan-generation prompt. Deterministic-first, 0 model calls in
    // this pass (the plan's final-synthesis model call is a documented gap,
    // same convention as critic.ts/rootCause.ts).
    // By this point in the pipeline, clarify/stop actions have already returned
    // early (see the confidence-branch handling above) — reduce_scope is the
    // remaining honest signal that confidence/sufficiency is too low to
    // responsibly evaluate strategy at full scope.
    const confidenceTooLowForStrategy = confidence ? confidence.overallAction === "reduce_scope" : false;
    // AUN2 — buildStrategyDecision is DEMOTED to an evidence provider. Its six
    // hardcoded options and file-count arithmetic are now facts fed INTO
    // deliberation, not the decision: the old if/else ladder ("<=2 files ->
    // patch, <=10 -> refactor, else split") never weighed anything qualitative.
    const strategyEvidenceSource = buildStrategyDecision({
      requestId: `${project.id}_${Date.now()}`,
      filePath: selection.primary[0]?.path ?? null,
      graph: depGraph ?? null,
      requestedFileCount: selection.primary.length,
      confidenceTooLowToEvaluate: confidenceTooLowForStrategy,
    });
    // The engine's original approach must still resolve to a real, executable
    // mechanism. This narrows the engine's OWN mapping onto the production
    // StrategyOption union without letting the old ladder re-decide.
    const STRATEGY_OPTIONS: StrategyOption[] = ["patch", "refactor", "rewrite", "split_into_subtasks", "ignore_defer", "ask_user"];
    const narrowStrategy = (value: string | null): StrategyOption | null => {
      if (!value) return null;
      const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
      return STRATEGY_OPTIONS.find((o) => o === normalized) ?? null;
    };
    let strategyChoice: StrategyOption = strategyEvidenceSource.chosen;
    let strategyReason: string = strategyEvidenceSource.reason;
    if (!isTrivialTurn) {
      const strategyDeliberation = await deliberateExecutionStrategy(
        deliberationCtx,
        [
          ev(
            "deterministic_option_estimates",
            "reasoningCore/strategy.ts",
            strategyEvidenceSource.evaluated.map((e) => `${e.option}: ~${e.estimatedFilesTouched} file(s), ${e.estimatedRegressionRisk} regression risk — ${e.rationale}`).join(" | "),
          ),
          ev(
            "dependency_graph",
            "reasoningCore/dependencyGraph.ts",
            selection.primary[0]?.path && depGraph
              ? `owning file ${selection.primary[0].path} has ${neighbors(depGraph, selection.primary[0].path, 1).length} direct and ${neighbors(depGraph, selection.primary[0].path, 2).length} two-hop dependency neighbor(s)`
              : "no dependency graph is available for this request (new or empty project)",
          ),
          ev("goal", "deliberated intent", understanding.primaryGoal),
        ],
        strategyEvidenceSource.chosen,
        strategyEvidenceSource.reason,
      );
      if (strategyDeliberation.source !== "deterministic_fallback") {
        strategyChoice = narrowStrategy(strategyDeliberation.mappedOption) ?? strategyChoice;
        strategyReason = strategyDeliberation.trace.winningReason;
        systemPrompt += `\n\nEXECUTION STRATEGY (deliberated — this is the decision, not a suggestion): ${strategyDeliberation.chosen}\nWhy this over the alternatives: ${strategyDeliberation.trace.winningReason}`;
        if (strategyDeliberation.trace.rejected.length > 0) {
          systemPrompt += `\nRejected: ${strategyDeliberation.trace.rejected.map((r) => `${r.approach.slice(0, 90)} (${r.reason.slice(0, 90)})`).join(" | ")}`;
        }
      }
    }
    const strategyDecision = { ...strategyEvidenceSource, chosen: strategyChoice, reason: strategyReason };
    void recordDecision(
      project.id,
      "strategy_chosen",
      strategyDecision.reason,
      strategyDecision.evaluated.map((e) => `${e.option}: ${e.estimatedFilesTouched} file(s), ${e.estimatedRegressionRisk} risk`).join(" | "),
    );
    if (strategyDecision.chosen !== "patch") {
      systemPrompt += `\n\nSTRATEGY (Section 26) — chosen approach: ${strategyDecision.chosen}. ${strategyDecision.reason}`;
    }
    // AUN1 Section 29 (Resource Manager) closure pass: a real multi-dimensional
    // budget check against this tier's real ceilings, using the actual context
    // size just selected — a genuine over-budget selection is measurably
    // trimmed (not just logged) before it's ever sent to the model.
    resourceBudget = budgetFor(earlyTier);
    resourceUsage = recordUsage(emptyUsage(), { contextItemsLoaded: selection.primary.length, filesTouched: selection.primary.length });
    const resourceDecision = checkResourceBudget(resourceUsage, resourceBudget, earlyTier === "large_critical");
    if (resourceDecision.action === "trim_context") {
      selection.primary = selection.primary.slice(0, resourceBudget.contextItemBudget);
      const note = summarizeResourceDecision(resourceDecision, resourceBudget);
      void recordDecision(project.id, "resource_capped", note ?? "Resource budget trimmed context", `overBudgetDimensions=${resourceDecision.overBudgetDimensions.join(",")}`);
    } else if (resourceDecision.action !== "proceed") {
      const note = summarizeResourceDecision(resourceDecision, resourceBudget);
      void recordDecision(project.id, "resource_capped", note ?? "Resource budget action taken", `action=${resourceDecision.action}`);
    }
    // AUN1 Section 28 (Skill System) closure pass: the planner now genuinely
    // routes this request through the real skill registry — the top-matching
    // registered skill (if any) is actually invoked and its produced plan
    // fragment note is folded into the system prompt as a real constraint,
    // not just logged as a dormant possibility. An unmatched request falls
    // through unchanged (no forced skill), and invokeSkill() never throws
    // even for an id that somehow isn't registered — both proven by
    // registry.contract.test.ts and by this call site never being wrapped in
    // a try/catch it would need if it could throw.
    const applicableSkills = listApplicableSkills({ understanding, strategyDecision });
    if (applicableSkills.length > 0) {
      // AUN2 — TOOL/MCP SELECTION IS NOW DELIBERATED. listApplicableSkills is
      // demoted to a candidate-ENUMERATOR (a real evidence provider: it knows
      // what is actually registered and applicable). Which capability to use is
      // now the engine's decision instead of "whatever sorted first in a
      // keyword-triggered table".
      let topSkill = applicableSkills[0];
      if (!isTrivialTurn && applicableSkills.length > 1) {
        const toolDecision = await deliberateToolSelection(
          deliberationCtx,
          [
            ev("available_capabilities", "reasoningCore/skills/registry.ts", applicableSkills.map((s) => s.id).join(", ")),
            ev("goal", "deliberated intent", understanding.primaryGoal),
            ev("execution_strategy", "deliberated strategy", `${strategyDecision.chosen}: ${strategyDecision.reason}`),
            ev("selected_context", "contextSelection", selection.primary.slice(0, 10).map((f: ProjectFile) => f.path).join(", ") || "(no files selected)"),
          ],
          topSkill.id,
        );
        if (toolDecision.source !== "deterministic_fallback") {
          const chosenSkill = applicableSkills.find((s) => s.id === toolDecision.mappedOption) ?? applicableSkills.find((s) => toolDecision.chosen.includes(s.id));
          if (chosenSkill) topSkill = chosenSkill;
          void recordDecision(
            project.id,
            "skill_invoked",
            `Deliberated capability choice: ${topSkill.id}`,
            `${toolDecision.trace.winningReason}${toolDecision.trace.rejected.length > 0 ? ` | rejected: ${toolDecision.trace.rejected.map((r) => r.approach.slice(0, 40)).join(", ")}` : ""}`,
          );
        }
      }
      // Captured for the generation call site further down: only create_component
      // has a real adapter that can execute the generation itself (via the
      // shared modelCompletion.generateFilesFromModel primitive) once `complete`/
      // `messages` exist — every other skill keeps behaving exactly as before
      // (informational note only, folded into the prompt below).
      matchedSkillIdForGeneration = topSkill.id;
      strategyDecisionForGeneration = strategyDecision;
      const skillOutput = await invokeSkill({
        skillId: topSkill.id,
        requestId: `${project.id}_${Date.now()}`,
        understanding,
        requirementChecklist,
        strategyDecision,
        relevantGraphNodes: selection.primary.map((f: ProjectFile) => f.path),
      });
      void recordDecision(
        project.id,
        "skill_invoked",
        `Routed through the "${skillOutput.skillId}" skill`,
        JSON.stringify(skillOutput.producedPlanFragment),
      );
      systemPrompt += `\n\nSKILL ROUTING (Section 28) — this request matched the "${skillOutput.skillId}" capability: ${JSON.stringify(skillOutput.producedPlanFragment)}`;
    }
    // Phase 3 (Plan Before Acting, mobile mirror): short plan sized to the
    // request, reusing signals already computed above — no extra AI call.
    // Critical Reliability Sprint — Priority 6 (Hard Requirement Revision): a
    // genuine direction change must force a full redesign, not another patch
    // on the old architecture — detected BEFORE sizing so the plan itself
    // reflects it, not just an advisory note tacked on afterward.
    // Phase 6 Sections 5-21 migration (Goal Memory, Conversation Memory,
    // Shared Runtime Memory): real production call sites, not just modules.
    void applyGoalOwnership(project.id, userText);
    recordConversationTurn(project.id, userText);
    recordSharedRuntimeSignal(project.id, "execution", `Turn started (${userText.length} chars)`);
    const redesignDecision = decideRequirementRevision(userText);
    const architectureDecision = decideArchitectureReplacement(userText);
    const satisfactionVerdict = detectUserDissatisfaction(userText);
    if (satisfactionVerdict.dissatisfied) {
      void updateBuildSession(project.id, (s) => ({ ...s, dissatisfactionCount: s.dissatisfactionCount + 1, lastDissatisfactionAt: Date.now() }));
    }
    const forceRedesignTotal = redesignDecision.forceRedesign || architectureDecision.rejectArchitecture;
    const plan = buildRequestPlan(userText, forceRedesignTotal ? Math.max(10, selection.primary.length) : selection.primary.length, boundaryFlagCount, rippleWarnings.length, project.files.length);
    systemPrompt += `\n\n${formatRequestPlan(plan)}`;
    // AUN2 — PLANNING IS NOW DELIBERATED. buildRequestPlan is demoted to an
    // evidence provider: it sizes the work by file-count arithmetic, which is a
    // real constraint but was never a plan. The engine now decides WHAT gets
    // built, in what order, and what is deliberately left out.
    if (!isTrivialTurn) {
      const planningDecision = await deliberatePlanning(
        deliberationCtx,
        [
          ev("deterministic_sizing", "requestPlanner.ts", formatRequestPlan(plan)),
          ev("goal", "deliberated intent", understanding.primaryGoal),
          ev("selected_context", "contextSelection", selection.primary.length === 0 ? "no relevant files were selected" : `${selection.primary.length} relevant file(s): ${selection.primary.slice(0, 12).map((f) => f.path).join(", ")}`),
          ev("boundary_flags", "architectureModel.ts", boundaryFlagCount === 0 ? "no file-ownership boundary problems detected" : `${boundaryFlagCount} boundary flag(s) raised`),
          ev("ripple_warnings", "rippleAnalysis", rippleWarnings.length === 0 ? "no downstream ripple risk detected" : `${rippleWarnings.length} ripple warning(s)`),
          ev("forced_redesign", "requirementRevision/architectureReplacement", forceRedesignTotal ? "the user invalidated the previous direction, so this is a redesign rather than an increment" : "this is an incremental change on an accepted direction"),
        ],
        formatRequestPlan(plan),
      );
      if (planningDecision.source !== "deterministic_fallback") {
        systemPrompt += `\n\nPLAN (deliberated — this is the decision, not a suggestion):\n${planningDecision.chosen}\nWhy this plan over the alternatives: ${planningDecision.trace.winningReason}`;
        if (planningDecision.trace.winner && planningDecision.trace.winner.sacrifices.length > 0) {
          systemPrompt += `\nDeliberately NOT doing (stated tradeoff, do not silently add it back): ${planningDecision.trace.winner.sacrifices.join(" | ")}`;
        }
        void recordDecision(project.id, "build", `Deliberated plan: ${planningDecision.chosen.slice(0, 160)}`, planningDecision.trace.winningReason);
      }
      // AUN2 — RESPONSE PLANNING IS NOW DELIBERATED. This decides what the reply
      // must ACCOMPLISH for the user (its substance), which is why it runs BEFORE
      // generation rather than after: deciding a reply's purpose after the text
      // already exists would be theatre. Wording/tone stays out of scope — that
      // is the mature responseQualityFilter layer's job, untouched here.
      const responseDecision = await deliberateResponsePlan(
        deliberationCtx,
        [
          ev("goal", "deliberated intent", understanding.primaryGoal),
          ev("plan", "deliberated plan", formatRequestPlan(plan)),
          ev("is_redesign", "requirementRevision/architectureReplacement", forceRedesignTotal ? "this turn discards a rejected direction, so the reply must account for what changed and why" : "this turn is an increment on an accepted direction"),
          ev("project_state", "project.files", project.files.length === 0 ? "first build — the user has never seen output for this project" : `${project.files.length} file(s) already exist`),
        ],
        "a fixed template summary of the files that changed",
      );
      if (responseDecision.source !== "deterministic_fallback") {
        systemPrompt += `\n\nRESPONSE PURPOSE (deliberated — what this reply must accomplish, not how to word it):\n${responseDecision.chosen}\nWhy: ${responseDecision.trace.winningReason}`;
      }
    }
    if (redesignDecision.forceRedesign) {
      systemPrompt += `\n\n${buildRedesignDirective(userText)}`;
      void recordDecision(project.id, "requirement_revision", redesignDecision.note ?? "User changed direction", "Forced redesign — previous architecture invalidated");
      // Phase 6 Sections 5-21 migration (Architecture/Requirements/Goals):
      // dual-write ALONGSIDE the existing decision-log entry above — same
      // event, ALSO recorded in the unified memory store as a real
      // "architecture" category record, without touching recordDecision.
      void recordUnifiedMemory(project.id, "architecture", redesignDecision.note ?? "User changed direction — requirement revision", "requirementRevision.decideRequirementRevision", 0.8);
    }
    if (architectureDecision.rejectArchitecture) {
      systemPrompt += `\n\n${buildArchitectureReplacementDirective(userText)}`;
      void recordDecision(project.id, "requirement_revision", architectureDecision.note ?? "User rejected the architecture", "Forced architecture replacement — structure invalidated");
      void recordUnifiedMemory(project.id, "architecture", architectureDecision.note ?? "User rejected the architecture — replacement forced", "architectureReplacement.decideArchitectureReplacement", 0.8);
      // Section 17 (Canonical BuildSession) live wiring: a real architecture
      // rejection is exactly the event BuildSession's rejectedDirections[]
      // exists to durably remember, so redesign loops never silently reuse it.
      void updateBuildSession(project.id, (s) => ({
        ...s,
        rejectedDirections: [...s.rejectedDirections, { kind: "architecture", summary: (architectureDecision.note ?? "User rejected the architecture").slice(0, 200), rejectedAt: Date.now() }],
      }));
      // AUN2 requirement 5 — GLOBAL DISSATISFACTION INVALIDATES THE PREVIOUS
      // INTERPRETATION, ARCHITECTURE AND DESIGN DIRECTION *BEFORE* deliberation
      // runs again, and the replacement is designed FROM FIRST PRINCIPLES rather
      // than repaired. The old path only flipped a boolean and appended a
      // directive; nothing structurally stopped the next turn from reproducing
      // the same rejected design.
      const invalidated = buildInvalidatedDirections({
        interpretation: deliberationSession?.goalStatement ?? null,
        architectureSummary: deliberationSession?.currentArchitectureSummary ?? null,
        designDirection: deliberationSession?.websiteArchetype ?? null,
        previouslyRejected: priorRejectedDirections,
      });
      const rejectionDecision = await deliberateRejectionHandling(
        {
          ...deliberationCtx,
          invalidatedDirections: invalidated,
          vetoes: standardVetoes({ understanding, boundaryFlags: [], fileBudget: null, invalidatedDirections: invalidated }),
        },
        [
          ev("rejection_signal", "architectureReplacement.ts", architectureDecision.note ?? "the user rejected the current architecture outright"),
          ev("dissatisfaction_history", "buildSession.ts", `the user has expressed dissatisfaction ${deliberationSession?.dissatisfactionCount ?? 0} time(s) on this project`),
          ev("rejected_architecture", "buildSession.ts", deliberationSession?.currentArchitectureSummary ?? "(no architecture summary was recorded)"),
          ev("existing_files", "project.files", project.files.length === 0 ? "no files exist" : `${project.files.length} file(s) exist and are ALL considered invalidated by this rejection: ${project.files.slice(0, 15).map((f) => f.path).join(", ")}`),
          ev("user_words", "this turn", userText),
        ],
      );
      if (rejectionDecision.source !== "deterministic_fallback") {
        systemPrompt += `\n\nREJECTION HANDLING (deliberated from first principles — this is the decision):\n${rejectionDecision.chosen}\nWhy this direction: ${rejectionDecision.trace.winningReason}`;
        if (rejectionDecision.trace.rejected.length > 0) {
          systemPrompt += `\nDiscarded alternatives: ${rejectionDecision.trace.rejected.map((r) => `${r.approach.slice(0, 80)} (${r.reason.slice(0, 80)})`).join(" | ")}`;
        }
        systemPrompt += `\nThese invalidated directions must NOT reappear in any form: ${invalidated.join(" | ") || "(none recorded)"}`;
        void recordDecision(project.id, "requirement_revision", `Deliberated redesign direction: ${rejectionDecision.chosen}`, rejectionDecision.trace.winningReason);
      }
    }
    const dissatisfactionDirective = buildDissatisfactionDirective(satisfactionVerdict);
    if (dissatisfactionDirective) {
      systemPrompt += `\n\n${dissatisfactionDirective}`;
    }
    // Phase 6 Sections 5-21 migration (User Preference Memory, Section 5): the
    // first real home this category has ever had on either platform — a
    // conservative, zero-AI-call detector, dual-written into the SAME unified
    // memory store as every other category.
    if (detectUserPreference(userText)) {
      void recordUnifiedMemory(project.id, "preference", buildPreferenceNote(userText), "userPreferenceMemory.detectUserPreference", 0.7);
    }
    // Phase 6 Sections 5-21 migration, READ-side (Section 5): the first real
    // consumer of getCategoryRecords — surfaces prior stated preferences back
    // into this turn's own prompt, closing both the read AND "zero legacy
    // bypass" bar for this one category (it never had a legacy store to begin
    // with, unlike every other migrated category).
    const priorPreferences = await getCanonicalMemoryRecords(memory, project.id, "preference");
    if (priorPreferences.length > 0) {
      systemPrompt += `\n\nSTATED USER PREFERENCES (apply consistently, do not ask again):\n${priorPreferences.slice(0, 5).map((r) => `- ${r.text}`).join("\n")}`;
    }
    const priorFailures = await getCanonicalMemoryRecords(memory, project.id, "failure");
    if (priorFailures.length > 0) {
      systemPrompt += `\n\nKNOWN PAST FAILURES / INVALIDATED CLAIMS (do not repeat, do not claim fixed without new evidence):\n${priorFailures.slice(0, 5).map((r) => `- ${r.text}`).join("\n")}`;
    }
    // Twelfth+ Audit Pass — closing the stated "write-only, no reader anywhere"
    // gap for the remaining categories: every one of these was durably WRITTEN
    // via recordUnifiedMemory across prior passes but had no real production
    // consumer at all yet (canonical or otherwise). This gives each a genuine,
    // canonical-only reader — never a legacy bypass, since none ever existed —
    // closing the gap directly rather than leaving it open indefinitely.
    const extendedMemoryBlocks: { label: string; category: Parameters<typeof getCanonicalMemoryRecords>[2] }[] = [
      { label: "PAST ARCHITECTURE DECISIONS", category: "architecture" },
      { label: "PAST VERIFICATION RESULTS", category: "verification" },
      { label: "PAST DEPLOYMENTS", category: "deployment" },
      { label: "RUNTIME HISTORY", category: "runtime" },
      { label: "SHARED RUNTIME SIGNALS", category: "shared_runtime" },
      { label: "PAST SESSION EPISODES", category: "episodic" },
      { label: "LEARNED PROJECT FACTS", category: "semantic" },
      { label: "LEARNED PROCEDURES", category: "procedural" },
    ];
    for (const { label, category } of extendedMemoryBlocks) {
      const records = await getCanonicalMemoryRecords(memory, project.id, category);
      if (records.length > 0) {
        systemPrompt += `\n\n${label} (real durable history — reference it, do not ignore it):\n${records.slice(0, 5).map((r) => `- ${r.text}`).join("\n")}`;
      }
    }
    const websiteClassification = classifyWebsiteArchetype(userText);
    const websiteNote = buildWebsiteIntelligenceNote(websiteClassification);
    if (websiteNote) {
      systemPrompt += `\n\n${websiteNote}`;
    }
    // AUN Website Design & Engineering Intelligence Sprint — Section 1
    // (Project Understanding) + Section 2 (Planning Engine).
    const websiteUnderstanding = understandWebsiteProject(userText);
    const understandingNote = buildProjectUnderstandingNote(websiteUnderstanding);
    if (understandingNote) {
      systemPrompt += `\n\n${understandingNote}`;
    }
    const websitePlan = buildWebsitePlan(websiteClassification, websiteUnderstanding);
    if (websitePlan) {
      systemPrompt += `\n\n${formatWebsitePlan(websitePlan)}`;
    }
    // AUN2 — DESIGN DIRECTION IS NOW DELIBERATED. buildWebsitePlan's
    // businessType->one-hardcoded-sentence table is demoted to evidence: it was
    // the single biggest remaining reactive surface (five business types, five
    // fixed sentences, no point of view about THIS project). The engine now has
    // to defend a direction against genuine alternatives.
    if (!isTrivialTurn) {
      const designEvidence = [
        ev("business_understanding", "websiteProjectUnderstanding.ts", `businessType=${websiteUnderstanding.businessType}; conversionGoals=${(websiteUnderstanding.conversionGoals ?? []).join(", ") || "(none stated)"}; audienceStated=${String(websiteUnderstanding.audienceStated)}`),
        ev("archetype_classification", "websiteIntelligence.ts", `archetype=${websiteClassification.archetype}; confident=${String(websiteClassification.confident)}; recommendedPages=${websiteClassification.recommendedPages.join(", ")}`),
        ev("existing_files", "project.files", project.files.length === 0 ? "nothing exists yet — this is a first build, so there is no house style to respect" : `${project.files.length} existing file(s): ${project.files.slice(0, 12).map((f) => f.path).join(", ")}`),
        ev("user_words", "this turn", userText),
      ];
      const designDecision = await deliberateDesignDirection(
        deliberationCtx,
        designEvidence,
        websitePlan?.designDirection ?? "clean, modern, trustworthy — avoid generic template patterns",
      );
      if (designDecision.source !== "deterministic_fallback") {
        systemPrompt += `\n\nDESIGN DIRECTION (deliberated — this is the decision, not a suggestion):\n${designDecision.chosen}\nWhy this over the alternatives: ${designDecision.trace.winningReason}`;
        if (designDecision.trace.rejected.length > 0) {
          systemPrompt += `\nRejected directions (do not drift back into them): ${designDecision.trace.rejected.map((r) => `${r.approach.slice(0, 80)} (${r.reason.slice(0, 80)})`).join(" | ")}`;
        }
        void recordDecision(project.id, "build", `Deliberated design direction: ${designDecision.chosen.slice(0, 160)}`, designDecision.trace.winningReason);
      }
      // AUN2 — ARCHITECTURE SELECTION. Previously only structural defaults; the
      // engine must now justify the structure it picks for THIS project.
      const architectureDecision2 = await deliberateArchitecture(
        deliberationCtx,
        designEvidence,
        websitePlan ? `${websitePlan.pages.length} page(s): ${websitePlan.pages.join(", ")}` : "a single-page structure derived from the existing file layout",
      );
      if (architectureDecision2.source !== "deterministic_fallback") {
        systemPrompt += `\n\nARCHITECTURE (deliberated — this is the decision):\n${architectureDecision2.chosen}\nWhy: ${architectureDecision2.trace.winningReason}`;
        void updateBuildSession(project.id, (s) => ({ ...s, currentArchitectureSummary: architectureDecision2.chosen.slice(0, 300) }));
      }
    }
    // AUN Website Sprint — Section 4 (Skills/MCP-First) + Section 12 (Redesign Loop) + Section 16 (Skill Library).
    const websiteToolRegistry = buildToolRegistry(mcpServers);
    const websiteSkillCandidates = discoverWebsiteSkills(userText, websiteToolRegistry);
    systemPrompt += `\n\n${buildSkillFirstDirective(websiteSkillCandidates)}`;
    if (websiteSkillCandidates.length > 0) {
      const websiteGovernedDecision = governWebsiteSkillCandidates(websiteSkillCandidates, websiteToolRegistry);
      systemPrompt += `\n\n${formatGovernedSkillDecision(websiteGovernedDecision)}`;
      void updateBuildSession(project.id, (s) => ({ ...s, selectedSkillIds: websiteSkillCandidates.map((c) => c.id) }));
    }
    const redesignLoopDecision = decideRedesignLoop(userText, websiteClassification, websiteUnderstanding);
    if (redesignLoopDecision.triggered && redesignLoopDecision.directive) {
      systemPrompt += `\n\n${redesignLoopDecision.directive}`;
    }
    if (websiteClassification.confident) {
      const applicableSkills = findApplicableSkills(websiteClassification.archetype);
      if (applicableSkills.length > 0) {
        systemPrompt += `\n\n${formatApplicableSkills(applicableSkills)}`;
      }
    }
    // Critical UX & Product Intelligence Sprint — Section 10 (Website Research
    // Intelligence): for an existing real business/website, research before
    // proposing structure/design, reusing Phase 4's research-planning signal.
    const researchNeed = decideWebsiteResearchNeed(userText);
    const researchDirective = buildWebsiteResearchDirective(userText, researchNeed);
    if (researchDirective) {
      systemPrompt += `\n\n${researchDirective}`;
    }
    // Section 11 (Premium Design Intelligence), deepened: scan the project's
    // CURRENT UI files for specific template-feeling patterns and give a
    // concrete replacement instruction, not just a score.
    const templateFindings = detectTemplatePatterns(project.files.filter((f: ProjectFile) => /\.(tsx|jsx)$/i.test(f.path)).map((f: ProjectFile) => ({ path: f.path, content: f.content })));
    const premiumDirective = buildPremiumReplacementDirective(templateFindings);
    if (premiumDirective) {
      systemPrompt += `\n\n${premiumDirective}`;
    }
    void recordRuntimeStage(project.id, runId, "planning", `size=${plan.size}, risk=${plan.risk}${redesignDecision.forceRedesign ? " (forced redesign — requirement revision detected)" : ""}`);
    // AUN1 Phase 4 (Planner-Critic Review): tier-gated (criticEnabled per
    // tiers.ts), independent adversarial review of the plan BEFORE execution.
    // Deterministic, no free-text praise, schema-constrained to CriticVerdict.
    // Bounded to 1 revision + 2 reviews max (enforced explicitly below, never
    // a silent third pass).
    if (budgetFor(earlyTier).criticEnabled) {
      const restrictedContext: RestrictedContext = {
        requestText: userText,
        filesTouched: selection.primary.map((f: ProjectFile) => f.path),
        filesTouchedRoles: Object.fromEntries(selection.primary.map((f: ProjectFile) => [f.path, classifyFileRole(f.path)])),
        affectedPlatforms: understanding.affectedPlatforms,
        boundaryFlags: detectBoundaryFlags(brain?.architecture ?? { projectId: project.id, roles: {}, updatedAt: Date.now() }, selection.primary.map((f: ProjectFile) => f.path), userText),
        estimatedFilesTouched: selection.primary.length,
        tierFileBudget: budgetFor(earlyTier).fileBudget,
      };
      // NOTE: invokeAgent() maps through the shared ReasoningAgentOutput schema
      // (Section 17), which only carries {role, verdict, findings} — it never
      // carries CriticVerdict's requiredChanges field. requiredChanges is
      // always re-derived here directly from findings (a blocking finding IS a
      // required change), never read off the wrapped output, so it reflects
      // the real critic result instead of a field the registry wrapper never
      // populates (mirrors the fix applied to web/src/services/aiEngine.ts).
      const requiredChangesOf = (v: CriticVerdict): string[] => v.findings.filter((f) => f.severity === "blocking").map((f) => f.detail);
      let planFragment: PlanFragment = { summary: plan.planText, filesToChange: selection.primary.map((f: ProjectFile) => f.path) };
      // AUN2 — AGENT SELECTION IS NOW DELIBERATED. The role was hardcoded to
      // "critic" while five specialist roles sat in RESERVED_UNIMPLEMENTED_ROLES,
      // so the choice of WHO reviews the plan was never made at all. The engine
      // now decides which specialist concern actually owns this review; the
      // registry stays the safety boundary (an unimplemented role falls back to
      // the real critic rather than silently skipping review).
      if (!isTrivialTurn) {
        const agentDecision = await deliberateAgentSelection(
          deliberationCtx,
          [
            ev("available_roles", "reasoningCore/agents/registry.ts", `implemented: critic. reserved but not implemented: ${RESERVED_UNIMPLEMENTED_ROLES.join(", ")}`),
            ev("plan_under_review", "deliberated plan", planFragment.summary.slice(0, 400)),
            ev("files_to_change", "contextSelection", planFragment.filesToChange.slice(0, 12).join(", ") || "(none)"),
            ev("boundary_flags", "architectureModel.ts", restrictedContext.boundaryFlags.length === 0 ? "no boundary problems" : restrictedContext.boundaryFlags.join(" ")),
            ev("goal", "deliberated intent", understanding.primaryGoal),
          ],
          "critic",
        );
        if (agentDecision.source !== "deterministic_fallback") {
          const wanted = agentDecision.mappedOption ?? "critic";
          const isImplementedRole = wanted === "critic" || wanted === "planner";
          void recordDecision(
            project.id,
            "plan_reviewed",
            `Deliberated reviewer choice: ${wanted}${isImplementedRole ? "" : " (not implemented — the real critic runs instead, review is never skipped)"}`,
            agentDecision.trace.winningReason,
          );
          systemPrompt += `\n\nREVIEW FOCUS (deliberated): the concern that most matters for this plan is "${wanted}" — ${agentDecision.trace.winningReason}`;
        }
      }
      let verdict: CriticVerdict = (await invokeAgent({
        role: "critic",
        understanding,
        requirementChecklist,
        plan: planFragment,
        restrictedContext,
      })) as unknown as CriticVerdict;
      let requiredChanges = requiredChangesOf(verdict);
      void recordDecision(
        project.id,
        "plan_reviewed",
        `Critic pass 1: ${verdict.verdict} (${verdict.findings.filter((f) => f.severity === "blocking").length} blocking, ${verdict.findings.filter((f) => f.severity === "warning").length} warning finding(s))`,
        `revisionCount=0`,
      );
      // AUN1 Section 29 (Resource Manager) stricter closure pass: the second
      // critic review's gate is now a REAL checkResourceBudget() call against a
      // running resourceUsage.toolCallsMade projection (this request's context
      // selection, critic pass 1, plus the 2 additional calls a second review
      // pass would need), not a separately-invented ad hoc arithmetic check.
      // This proves toolCallBudget is genuinely enforced end-to-end, sharing the
      // same ResourceDecision/action vocabulary as the earlier context-size
      // check, rather than a second parallel budget concept.
      const toolCallUsageAfterCritic1 = recordUsage(resourceUsage, { toolCallsMade: 1 }); // this request's own critic pass 1 call
      const secondCriticBudgetCheck = checkResourceBudget(
        recordUsage(toolCallUsageAfterCritic1, { toolCallsMade: 2 }), // the 2 additional calls a second review pass would need (revision generation + re-review)
        resourceBudget,
        earlyTier === "large_critical",
      );
      if (
        verdict.verdict === "revise" &&
        budgetFor(earlyTier).criticRevisionAllowed &&
        secondCriticBudgetCheck.overBudgetDimensions.includes("toolCallBudget")
      ) {
        void recordDecision(
          project.id,
          "reasoning_budget_capped",
          `Skipped the second critic review pass (tier ${earlyTier}) — would exceed the real toolCallBudget resource check`,
          `action=${secondCriticBudgetCheck.action}, overBudgetDimensions=${secondCriticBudgetCheck.overBudgetDimensions.join(",")}, toolCallBudget=${resourceBudget.toolCallBudget}, projectedToolCallsMade=${toolCallUsageAfterCritic1.toolCallsMade + 2}`,
        );
      } else if (verdict.verdict === "revise" && budgetFor(earlyTier).criticRevisionAllowed) {
        // Exactly 1 bounded revision: fold the critic's requiredChanges directly
        // into the plan fragment (the only "revision" available without a second
        // real model planning call) and re-review once — never a third pass.
        planFragment = {
          summary: `${planFragment.summary}\nADDRESSED PER CRITIC REVIEW: ${requiredChanges.join(" ")}`,
          filesToChange: planFragment.filesToChange,
        };
        verdict = (await invokeAgent({
          role: "critic",
          understanding,
          requirementChecklist,
          plan: planFragment,
          restrictedContext,
        })) as unknown as CriticVerdict;
        requiredChanges = requiredChangesOf(verdict);
        void recordDecision(
          project.id,
          "plan_reviewed",
          `Critic pass 2 (after 1 revision): ${verdict.verdict} (${verdict.findings.filter((f) => f.severity === "blocking").length} blocking finding(s) remain)`,
          `revisionCount=1`,
        );
        systemPrompt += `\n\nCRITIC REVIEW — required changes addressed in this revision: ${requiredChanges.length > 0 ? requiredChanges.join(" ") : "none remaining"}`;
      }
      if (verdict.verdict !== "approve") {
        return {
          reply: `I'm stopping before making changes — an independent review of the plan found unresolved issues: ${requiredChanges.length > 0 ? requiredChanges.join(" ") : "the plan doesn't look safe to execute yet"}. Let me know how you'd like to proceed.`,
          files: [],
          patchReport: null,
          scopeDrift: null,
          understanding,
          requirementChecklist,
          confidence: null,
          runtimeRunId: runId,
          recalledMemory: recalled.map((e) => e.text),
        };
      }
      try {
        emit({ type: "tool_end", tool: "reasoning", detail: `Plan reviewed by an independent critic — approved.` });
      } catch {
        // display-only, never block on a formatting failure here
      }
    }
    // Backlog BL-5 (Phase 3 gap): capture the planned scope so the reply can
    // flag real drift against what actually got generated — the plan was
    // shown before but never checked against the outcome.
    plannedScopeSize = selection.primary.length;
    plannedPaths = new Set(selection.primary.map((f: ProjectFile) => f.path));
    // Phase 7 (Show Its Reasoning, mobile mirror): surface the same "before"
    // understanding visibly in the activity log, not just inside the prompt.
    try {
      const fileReasons = selection.narrowed
        ? selection.primary.slice(0, 8).map((f: ProjectFile) => `${f.path} (${selection.reasons[f.path] ?? "included"})`).join(", ")
        : `all ${project.files.length} project file(s) — project small enough that nothing was narrowed`;
      emit({ type: "tool_end", tool: "reasoning", detail: `Understood as a ${plan.size}/${plan.risk}-risk request. Files in scope: ${fileReasons}.` });
    } catch (reasoningErr) {
      // Display-only — never let a formatting failure here look like a silent
      // skip. Say plainly that the summary couldn't be shown this turn.
      emit({ type: "tool_error", tool: "reasoning", detail: `Could not render the pre-build reasoning summary (${reasoningErr instanceof Error ? reasoningErr.message : String(reasoningErr)}) — proceeding without it.` });
    }
  } else {
    systemPrompt += "\n\nThe project has NO files yet.";
    const plan = buildRequestPlan(userText, 0, 0, 0, 0);
    systemPrompt += `\n\n${formatRequestPlan(plan)}`;
    void recordRuntimeStage(project.id, runId, "planning", `size=${plan.size}, risk=${plan.risk} (new project, no files yet)`);
    try {
      emit({ type: "tool_end", tool: "reasoning", detail: `Understood as a ${plan.size}/${plan.risk}-risk request. New project — no existing files.` });
    } catch (reasoningErr) {
      emit({ type: "tool_error", tool: "reasoning", detail: `Could not render the pre-build reasoning summary (${reasoningErr instanceof Error ? reasoningErr.message : String(reasoningErr)}) — proceeding without it.` });
    }
  }
  // Phase 6 (Persistent Project Memory 2.0), first pass: recalled memory is
  // revalidated against the full timeline + this turn's live message BEFORE
  // it's trusted, and an explicit directive forces it to actively shape
  // planning/research/architecture/verification/UX this turn, not sit as
  // inert background text. Obsolete entries are surfaced for retirement,
  // never silently kept as permanent truth.
  const memoryReconciliation = revalidateRecalledMemory(lifecycleFilteredRecalled, memory.entries, userText);
  const memBlock = memoryPromptBlock(memoryReconciliation.active);
  if (memBlock) {
    systemPrompt += `\n\nRemembered project facts (recalled for this message — use them, do not re-ask):\n${memBlock}`;
  }
  const activeMemoryDirective = buildActiveMemoryDirective(memoryReconciliation);
  if (activeMemoryDirective) {
    systemPrompt += `\n\n${activeMemoryDirective}`;
  }
  // AUN1 Section 18 (Reasoning Patterns) closure pass: a matched prior
  // successful pattern's plan outline is folded in as a real starting draft
  // — measurably changes the prompt content sent to the model, never skips
  // the checklist/confidence/critic pipeline that still runs in full below.
  if (matchedPattern) {
    systemPrompt += `\n\nREASONING PATTERN (Section 18) — ${summarizePatternMatch(matchedPattern)}\nPrior successful plan outline for a structurally similar request: ${JSON.stringify(matchedPattern.planOutline)}`;
  }
  // Phase 5 (Long-Term Project Memory, mobile mirror): a short, unambiguous
  // "no" to the assistant's immediately preceding suggestion is remembered as
  // an explicit rejection so it's never re-suggested in a later session.
  const lastAssistant = [...project.messages].reverse().find((m) => m.role === "assistant")?.content;
  const rejection = detectRejectionSignal(userText, lastAssistant);
  if (rejection) {
    await recordRejection(project.id, rejection);
  }
  // Phase 11: user-level layer — global, NEVER keyed by project, so a
  // preference learned while building one app correctly carries over to any
  // other project, without leaking that other project's specific facts.
  const userItems = await loadUserMemories();
  const userBlock = userMemoryPromptBlock(userItems);
  if (userBlock) {
    systemPrompt += `\n\nKnown facts/preferences about this user across ALL their projects (apply these, never treat as specific to only this project):\n${userBlock}`;
  }
  // Phase 1: fold anything older than the recent 20-message window into a
  // persisted, never-dropped summary — previously ANYTHING before the last 20
  // messages was completely invisible to the phone build engine.
  const { block: convBlock } = await ensureFoldedAndBlock(
    project.id,
    project.messages.map((m) => ({ role: m.role, content: m.content })),
    20,
  );
  if (convBlock) {
    systemPrompt += `\n\n${convBlock}`;
  }
  const capabilities = decideCapabilities(userText, project.files.length === 0);
  console.log(
    `[router] kind=${capabilities.requestKind} webSearch=${capabilities.needsWebSearch} agent=${capabilities.needsAgentDelegation}`,
  );
  // Root-cause fix: ONE shared execution budget per user request. Every model
  // call below (generation, tool rounds, agent-team generations, repair) is
  // metered through this — a simple request gets a small cap, so a confused
  // loop can never quietly burn credits without ever finishing.
  const budget: ExecutionBudget = newBudget(
    capabilities.requestKind === "big_build" ? "big_build" : capabilities.requestKind === "small_edit" ? "standard" : "minimal",
  );

  const messages: ApiMessage[] = [
    { role: "system", content: systemPrompt },
    ...project.messages.slice(-20).map((m) => ({ role: m.role, content: m.content }) as ApiMessage),
    { role: "user", content: userText },
  ];

  // Smart Model Routing (Phase 2 of the 5-piece plan): the phone app only has
  // one gateway to talk to (no multi-provider vault like web), so routing here
  // means attaching an explicit tier hint to every completion request — the
  // gateway can then pick a lighter/faster model for simple asks and reserve
  // its strongest model for genuinely hard ones, instead of one fixed model
  // regardless of effort. Zero new AI calls, this only annotates the request
  // that was already going to be sent.
  const route = explainRoute(classifyEffort(userText));
  emit({ type: "tool_end", tool: "model_router", detail: route.reason });
  // AUN2 Phase 1 (Section 19 — Resource Budget Manager): this is mobile's SECOND
  // real budget system (effortBudget.ts) — a different object from executionBudget.ts
  // (per-request tool/debug/agent-role/retry caps vs. the shared network-attempt
  // ceiling). It was computed for routing but never reported through the
  // coordinator; recording it here closes that gap — both real budget systems now
  // leave a trace on the same tracked run, not just the one already wired.
  const effortAllowance = computeAllowance(userText, { needsAgentDelegation: capabilities.needsAgentDelegation });
  void recordRuntimeStage(
    project.id,
    runId,
    "planning",
    `effort budget: ${effortAllowance.level} (max ${effortAllowance.maxToolRounds} tool round(s), ${effortAllowance.maxDebugRounds} debug round(s), ${effortAllowance.maxAgentRoles} agent role(s), ${effortAllowance.maxRetries} retr${effortAllowance.maxRetries === 1 ? "y" : "ies"})`,
  );
  async function complete(msgs: ApiMessage[]): Promise<string> {
    // INTERNAL REASONING CALLS MUST FAIL FAST. This helper backs understanding
    // and every deliberation domain, so it runs several times per turn. Without
    // its own deadline a hanging gateway keeps the whole turn silent, which the
    // user experiences as the app being dead rather than slow.
    const INTERNAL_TIMEOUT_MS = 12_000;
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), INTERNAL_TIMEOUT_MS);
    const onOuterAbort = () => timeoutController.abort();
    signal?.addEventListener("abort", onOuterAbort);
    try {
      const res = await fetch(`${TOOLKIT_URL}/text/llm/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOOLKIT_AUTH}` },
        signal: timeoutController.signal,
        body: JSON.stringify({ messages: msgs, tier: route.tier }),
      });
      if (!res.ok) throw new Error(`AI request failed (${res.status}). Check your connection and try again.`);
      const data = (await res.json()) as { completion?: string };
      return data.completion ?? "";
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onOuterAbort);
    }
  }

  // Phase 4 (mobile mirror) + Gap A closure: big builds run through the REAL
  // agent-ownership orchestrator (agentOrchestrator.ts/agentTasks.ts) — each
  // sub-agent is scoped to its own allowedFiles, generations are isolated
  // change sets, and merges are guarded + sequential — instead of the old
  // "prose report fed back to one big generation" shortcut.
  let raw: string;
  let teamMergedFiles: ProjectFile[] | null = null;
  let budgetStopNote = "";
  // AUN1 Section 29 required patch: when the mid-run continuous check stops
  // execution, ANY files parsed from `raw` below must be discarded entirely -
  // never partially committed - so the project's actual files stay exactly
  // as they were before this request. This flag is the single gate for that.
  let discardStagedFilesOnBudgetStop = false;
  const chainMessages: ApiMessage[] = [...messages];
  try {
    if (capabilities.needsAgentDelegation) {
      void recordRuntimeStage(project.id, runId, "scheduling", "Scheduling a specialist agent team with scoped file ownership");
      emit({ type: "tool_start", tool: "delegate_to_agent", detail: "planning a specialist agent team with scoped file ownership…" });
      try {
        const team = await runAgentTeam(project.id, userText, project.files, (line) => emit({ type: "tool_end", tool: "agent_team", detail: line }), signal, budget);
        teamMergedFiles = team.mergedFiles;
        const merged = team.graph.tasks.filter((t) => t.status === "merged");
        const changed = merged.flatMap((t) => t.changeSet ?? []).map((f) => f.path);
        void recordRuntimeStage(project.id, runId, "execution", `Agent team merged ${changed.length} file(s) across ${merged.length} task(s)`);
        emit({ type: "tool_end", tool: "delegate_to_agent", detail: `agent team merged ${changed.length} file(s) across ${merged.length} task(s)` });
        const summaryLines = team.graph.tasks.map((t) => `[${t.role}] ${t.objective} -> ${t.status}${t.rejectedFiles ? ` (rejected out-of-scope: ${t.rejectedFiles.join(", ")})` : ""}`);
        recordCall(budget, "agent_team_summary");
        raw = await complete([
          ...messages,
          {
            role: "user",
            content: `A scoped agent team already generated and merged real files for this request (each agent restricted to its own file ownership; conflicts and out-of-scope writes were rejected automatically):\n${summaryLines.join("\n")}\n\nWrite a short 1-2 sentence summary reply for the user — do NOT repeat file blocks, the files are already merged.${team.awaitingApproval ? " Mention that one merge (a database-role change) is held for the user's explicit approval." : ""}`,
          },
        ]);
      } catch (err) {
        if (err instanceof BudgetExceededError) throw err;
        emit({ type: "tool_error", tool: "delegate_to_agent", detail: err instanceof Error ? err.message : String(err) });
        emit({ type: "tool_start", tool: "generate", detail: "agent team failed — falling back to a single direct generation…" });
        recordCall(budget, "generate_fallback");
        raw = await complete(messages);
      }
    } else {
      void recordRuntimeStage(project.id, runId, "scheduling", "Single-step request — scheduled as one direct generation task");
      emit({ type: "tool_start", tool: "generate", detail: "thinking through the request and writing a reply…" });
      recordCall(budget, "generate");
      // AUN1 Section 28 extraction: when this request matched the
      // create_component skill, route the ACTUAL generation for it through
      // the real create_component adapter (which itself just calls the same
      // shared modelCompletion.generateFilesFromModel primitive over this
      // exact `complete`/`messages`) instead of the old inline call below —
      // this closes the last direct bypass for that skill: previously a
      // matching request only got an informational note folded into the
      // prompt, the actual file generation never touched the Skill System.
      // Still exactly 1 completion for this branch either way.
      if (
        (matchedSkillIdForGeneration === "create_component" || matchedSkillIdForGeneration === "generate_api") &&
        strategyDecisionForGeneration
      ) {
        const skillOutput = await invokeSkill({
          skillId: matchedSkillIdForGeneration,
          requestId: `${project.id}_${Date.now()}`,
          understanding,
          requirementChecklist,
          strategyDecision: strategyDecisionForGeneration,
          relevantGraphNodes: project.files.map((f) => f.path),
          complete,
          messages,
        });
        raw = (skillOutput.producedPlanFragment as { raw: string }).raw;
        void recordDecision(
          project.id,
          "skill_invoked",
          `${matchedSkillIdForGeneration} executed the real generation for this request via the Skill Adapter (Section 28), not the old inline call`,
          `${skillOutput.filesTouched.length} file(s) produced`,
        );
      } else {
        raw = await complete(messages);
      }
      void recordRuntimeStage(project.id, runId, "execution", "Direct generation completed");
      emit({ type: "tool_end", tool: "generate", detail: "reply drafted" });
    }
    // Phase 6 (mobile mirror): chain multiple tool calls in one turn instead of
    // allowing just one — mirrors web's bounded multi-round agent loop. Capped
    // at 3 rounds AND by the shared execution budget so a confused model can
    // never loop forever burning AI calls; the final round always forces an
    // answer instead of another tool call. A repeated, unchanged tool result
    // (same failure twice) stops immediately instead of retrying the same thing.
    // Section 19: cross-checked against the real effortBudget.ts allowance instead
    // of a bare hardcoded constant — the two budget systems now agree on this cap
    // rather than silently diverging (bounded so a "simple" request can't be
    // starved to 0 rounds and a "complex" one can't exceed the historical cap).
    const MAX_TOOL_ROUNDS = Math.max(1, Math.min(3, effortAllowance.maxToolRounds));
    const loopStartedAt = Date.now();
    let runningResourceUsage = resourceUsage;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const toolCall = parseToolBlock(raw);
      if (!toolCall) break;
      // AUN1 Section 29 (Resource Manager) — CONTINUOUS enforcement: unlike the
      // pre-execution check above (which only sizes the initial context
      // selection once), this re-runs every round against REAL elapsed time and
      // REAL tool-call count accumulated so far, so a job that starts small but
      // runs long/loops is caught mid-execution, not only at the start. A
      // genuine overrun stops the tool loop immediately (never a silent extra
      // round), keeps any files already produced (nothing rolled back), and
      // unlocks input by returning normally — the exact reason is surfaced via
      // summarizeResourceDecision.
      runningResourceUsage = recordUsage(runningResourceUsage, { elapsedMs: Date.now() - loopStartedAt, toolCallsMade: 1 });
      const midRunDecision = checkResourceBudget(runningResourceUsage, resourceBudget, earlyTier === "large_critical");
      if (midRunDecision.overBudgetDimensions.includes("timeBudgetMs") || midRunDecision.overBudgetDimensions.includes("toolCallBudget")) {
        const note = summarizeResourceDecision(midRunDecision, resourceBudget);
        void recordDecision(
          project.id,
          "resource_capped",
          note ?? "Runtime resource budget exceeded mid-execution — stopped the tool loop",
          `action=${midRunDecision.action}, overBudgetDimensions=${midRunDecision.overBudgetDimensions.join(",")}, round=${round + 1}, elapsedMs=${runningResourceUsage.elapsedMs}, toolCallsMade=${runningResourceUsage.toolCallsMade}`,
        );
        // Required activity log, in order: budget checked -> budget exceeded ->
        // staged files discarded -> input unlocked -> preview unchanged.
        for (const line of budgetStopActivityLog(midRunDecision.overBudgetDimensions)) {
          emit({ type: "tool_end", tool: "resource_budget", detail: line });
        }
        emit({ type: "tool_error", tool: "resource_budget", detail: `Stopped: ${note ?? "runtime budget exceeded"}` });
        discardStagedFilesOnBudgetStop = true;
        budgetStopNote = `\n\n🛑 ${formatBudgetStopMessage(midRunDecision.overBudgetDimensions)}`;
        break;
      }
      // Section 12 (Tool Invocation Runtime): now uses the SAME shared
      // formatToolInvocationEvidence(...) helper web's tool_use call sites use,
      // instead of a separately-shaped "round N/M" string — both platforms'
      // tool_use evidence now has one common label+budget shape.
      void recordRuntimeStage(
        project.id,
        runId,
        "tool_use",
        formatToolInvocationEvidence(`${toolCall.name} (round ${round + 1}/${MAX_TOOL_ROUNDS})`, {
          used: budget.calls.length,
          max: budget.maxCalls,
          unit: "call(s)",
        }),
      );
      emit({ type: "tool_start", tool: toolCall.name, detail: `running ${toolCall.name} (round ${round + 1}/${MAX_TOOL_ROUNDS})…` });
      const toolResult = await runOneToolCall(toolCall.name, toolCall.args, project.files, project.id);
      if (isRepeatFailure(budget, toolResult) && /error|failed/i.test(toolResult)) {
        emit({ type: "tool_error", tool: toolCall.name, detail: "identical failure repeated — stopping this tool loop instead of retrying the same thing" });
        break;
      }
      emit({ type: "tool_end", tool: toolCall.name, detail: "result received — continuing" });
      chainMessages.push({ role: "assistant", content: raw });
      const isLastRound = round === MAX_TOOL_ROUNDS - 1;
      chainMessages.push({
        role: "user",
        content: `Tool result:\n${toolResult}\n\nNow continue: ${
          isLastRound
            ? "you MUST answer the user or write the file(s) now, using this real result — no more tool calls."
            : "answer the user or write the file(s) using this real result, OR call one more tool if you genuinely still need it."
        }`,
      });
      recordCall(budget, `tool_round_${round + 1}`);
      raw = await complete(chainMessages);
    }
  } catch (err) {
    if (!(err instanceof BudgetExceededError)) throw err;
    budgetStopNote = `\n\n🛑 ${err.message}`;
    emit({ type: "tool_error", tool: "budget", detail: err.message });
    raw = raw! ?? "";
    // AUN2 Phase 1 (Section 13/19, Cancellation Engine + Resource Budget
    // Manager): a real BudgetExceededError from executionBudget.ts is a
    // genuine forced stop — close the tracked run honestly as "stopped"
    // right here instead of letting the caller finish it as if it completed
    // normally.
    void finishRuntimeRun(project.id, runId, "stopped");
  }
  // Atomic commit: nothing produced by this request is ever parsed into a
  // committable file set once a mid-run budget stop has fired. `raw`/
  // `teamMergedFiles` may still contain partially-generated file blocks from
  // the round that was in flight when the stop triggered — those are staged
  // output only, discarded here rather than fed into parseFiles/mergePatchedFiles,
  // so the project's real files are provably untouched and the preview never reloads.
  const fullFiles = discardStagedFilesOnBudgetStop
    ? []
    : teamMergedFiles
      ? teamMergedFiles.filter((f) => !project.files.some((p) => p.path === f.path && p.content === f.content))
      : parseFiles(raw);
  const patches = discardStagedFilesOnBudgetStop || teamMergedFiles ? [] : parseSurgicalPatches(raw);
  const mergedParse = mergePatchedFiles(fullFiles, project.files, patches);
  const patchReport = mergedParse.report;
  let files = mergedParse.files;
  // AUN owns recovery (mobile parity with web's coordinator chokepoint): a reply
  // cut off mid-`file:`/`patch:` block is continued automatically — same provider
  // first, then bounded failover — instead of being reported as "no files".
  // Never runs after a budget stop (that partial output is deliberately discarded).
  if (files.length === 0 && !discardStagedFilesOnBudgetStop && !teamMergedFiles) {
    const incomplete = detectIncompleteBlock(raw);
    if (incomplete.incomplete && incomplete.kind) {
      const recoveryJobId = `mobile-build-${Date.now()}`;
      emit({
        type: "tool_start",
        tool: "files",
        detail: `reply cut off mid-${incomplete.kind} block for ${incomplete.path ?? "a file"} — recovering the missing part automatically`,
      });
      await recordParserRecovery(project.id, {
        jobId: recoveryJobId,
        kind: incomplete.kind,
        path: incomplete.path,
        status: "detected",
        attempts: 0,
        provider: null,
        preservedRaw: raw.slice(-PRESERVED_RAW_LIMIT),
      });
      const outcome = await recoverTruncatedOutput({
        raw,
        existingFiles: project.files,
        primaryProvider: "same provider",
        fallbackProviders: ["next provider"],
        maxSameProviderAttempts: 2,
        maxFallbackProviders: 1,
        resolve: (r, existing) => resolveBuildFiles(r, existing),
        requestContinuation: async ({ prompt }) => await complete([{ role: "user", content: prompt }]),
        onAttempt: ({ attempt, provider, state }) => {
          emit({ type: "tool_start", tool: "files", detail: `recovery attempt ${attempt} via ${provider} for ${state.path}` });
        },
      });
      await recordParserRecovery(project.id, {
        jobId: recoveryJobId,
        kind: incomplete.kind,
        path: incomplete.path,
        status: outcome.status === "recovered" ? "recovered" : "gave_up",
        attempts: outcome.attempts.length,
        provider: null,
        preservedRaw: outcome.status === "recovered" ? "" : raw.slice(-PRESERVED_RAW_LIMIT),
      });
      if (outcome.files && outcome.files.length > 0) {
        files = outcome.files;
        emit({ type: "tool_end", tool: "files", detail: `recovered ${outcome.files.length} file(s) from the truncated block` });
      } else {
        emit({
          type: "tool_error",
          tool: "files",
          detail: `automatic recovery exhausted after ${outcome.attempts.length} attempt(s) — nothing was committed`,
        });
      }
    }
  }
  if (files.length > 0) emit({ type: "tool_end", tool: "files", detail: `parsed ${files.length} file(s)${patchReport && patchReport.hunksApplied > 0 ? ` (${patchReport.hunksApplied} surgical patch hunk(s))` : ""}` });
  let reply = files.length > 0 ? stripFileBlocks(raw).replace(/```patch:[^\n]+\n[\s\S]*?```/g, "").trim() || `Built/updated ${files.length} file(s).` : raw;
  if (patchReport && patchReport.failures.length > 0) {
    reply += `\n\n⚠️ ${patchReport.failures.length} patch(es) couldn't be applied safely (left untouched): ${patchReport.failures.map((f) => `${f.path} — ${f.reason}`).join("; ")}`;
    // AUN1 Section 25 (Root Cause Engine): a build/patch failure gets a real
    // symptom -> proximate_cause -> root_cause walk over this request's own
    // DependencyGraph (built from the files actually produced this pass), so
    // the failure note names the real originating file when the graph can
    // resolve one, instead of only repeating the surface error.
    try {
      const failureGraph = files.length > 0 ? buildGraph(files) : null;
      const changedPaths = files.map((f) => f.path);
      for (const failure of patchReport.failures.slice(0, 3)) {
        const rootCause = analyzeRootCause({
          triggeredBy: "build_failure",
          errorText: failure.reason,
          filePath: failure.path,
          recentlyChangedFiles: changedPaths.filter((p) => p !== failure.path),
          graph: failureGraph,
        });
        if (rootCause.confidence > 0) {
          reply += `\n🔎 ${summarizeRootCause(rootCause)}`;
        }
        void recordDecision(
          project.id,
          "rejection",
          `Root cause analysis for failed patch ${failure.path}: ${rootCause.recommendedFixLevel} (confidence ${rootCause.confidence})`,
          rootCause.chain.map((l) => `${l.level}: ${l.description}`).join(" | "),
          [failure.path],
        );
      }
    } catch (err) {
      console.log("[rootCause] analysis failed (reply unaffected)", err);
    }
  }
  reply += budgetStopNote;
  // Visible cost log — every paid model call this request made, never hidden.
  reply += `\n\n💳 ${formatBudgetSummary(budget)}`;
  // Phase 7 (Show Its Reasoning, mobile mirror): an honest "still uncertain"
  // line built from real signals already collected above — never a made-up
  // claim of certainty the build hasn't earned yet.
  if (files.length > 0) {
    reply += `\n\n❓ Uncertain: ${
      patchReport && patchReport.failures.length > 0
        ? "some patches above did not apply — those file(s) are unchanged, verify manually"
        : budgetStopNote
          ? "the budget stop above may have cut this short — re-check the result before trusting it's complete"
          : "no on-device render check on mobile (unlike the web preview) — open the Preview tab to confirm this actually works"
    }`;
  }
  // CT-3 (Phase 3 enforcement, reopened BL-5/BL-21/BL-22, mobile mirror): compare the
  // actual proposed files against the scope defined BEFORE generation. A material,
  // out-of-plan expansion is returned as scopeDrift — the caller must hold these files
  // and get explicit user confirmation before merging them into the project, instead of
  // this function silently committing behavior the plan never authorized.
  let scopeDrift: BuildResult["scopeDrift"] = null;
  if (files.length > 0 && plannedScopeSize !== null && plannedPaths !== null) {
    const outside = files.map((f) => f.path).filter((p) => !plannedPaths!.has(p));
    if (files.length > Math.max(plannedScopeSize * 2, plannedScopeSize + 3) && outside.length > 0) {
      scopeDrift = { plannedScopeSize, actualCount: files.length, outside };
      reply += `\n\n\u26a0\ufe0f Plan enforcement: planned ~${plannedScopeSize} file(s) before starting, but this result touches ${files.length}, including ${outside.length} outside that scope (${outside.slice(0, 6).join(", ")}${outside.length > 6 ? ", \u2026" : ""}). Held \u2014 not applied to the project yet.`;
      void recordRuntimeStage(project.id, runId, "verification", `Scope drift held: planned ~${plannedScopeSize}, got ${files.length} (${outside.length} outside plan)`, "held");
    }
  }
  // Phase 3 (mobile mirror): a visible staged summary for non-trivial requests —
  // built from what already happened above (recall, optional tool call, generation,
  // parsing), zero extra AI calls, never shown for plain chat/small edits.
  if (files.length > 0 && (capabilities.requestKind === "big_build" || capabilities.needsAgentDelegation)) {
    const usedTool = capabilities.needsAgentDelegation || chainMessages.length > messages.length;
    const stages = ["Understand", recalled.length > 0 ? "Recall" : null, usedTool ? "Delegate/Tool" : null, "Build", "Reply"].filter(Boolean);
    reply += `\n\n🧭 Stages: ${stages.join(" → ")}`;
  }
  if (confidenceCompact) {
    reply += `\n\n📊 Confidence — ${confidenceCompact}`;
  }
  // AUN1 Phase 6 (Calibration + tier gating safety check): if execution actually
  // touched more files than the selected tier's expected bound, escalate the
  // tier retroactively for calibration purposes only — already-completed work
  // is never redone, this only tunes future tier-selection thresholds.
  if (files.length > 0) {
    const escalatedTier = escalateIfUnderestimated(earlyTier, files.length);
    if (escalatedTier !== earlyTier) {
      void recordDecision(
        project.id,
        "tier_escalated",
        `Tier retroactively escalated from ${earlyTier} to ${escalatedTier} — execution touched ${files.length} file(s), more than ${earlyTier}'s expected budget of ${budgetFor(earlyTier).fileBudget}`,
        "calibration-only, already-completed work is not redone",
      );
    }
  }
  // AUN1 Section 19 (Acceptance Verification): checked against the actual
  // RequirementChecklist, not just whether files were produced — compilation
  // success is never conflated with task success. Real behavioral effect: the
  // acceptance verdict (not a raw build-success boolean) feeds the calibration
  // ledger's verificationResult field below.
  const acceptanceVerdict = requirementChecklist
    ? verifyAcceptance(requirementChecklist, files.map((f) => f.path), understanding?.likelyProjectAreas ?? [], files.length > 0 && !(patchReport && patchReport.failures.length > 0))
    : null;
  if (acceptanceVerdict) {
    void recordDecision(project.id, "build", `Acceptance: ${summarizeAcceptance(acceptanceVerdict)}`, `overall=${acceptanceVerdict.overall}`);
  }
  // AUN1 Section 32 (Goal Completion Verification) closure pass: invoked right
  // after Section 19's real acceptance verdict, only for a request linked to
  // an existing Goal whose primaryGoal is inherently qualitative (per the
  // module's own deterministic detection heuristic). Real behavioral effect:
  // a qualitative goal is never reported as simply "done" off requirement
  // completion alone — the honest completion note is appended to the
  // user-visible reply, changing what the user actually sees.
  if (matchedGoalForCompletion && acceptanceVerdict && isQualitativeGoal(understanding.primaryGoal)) {
    if (matchedGoalForCompletion.needsConcreteSuccessDefinition) {
      // Section 32 closure pass: a qualitative goal whose outcomeCriteria could
      // not be derived concretely is never silently marked done or guessed at —
      // reuse Phase 5's clarification checkpoint instead of inventing a metric.
      const clarifyQuestion = `To confirm whether "${matchedGoalForCompletion.title}" is really achieved, what concretely does that mean as a measurable success (a specific metric, rate, or check)?`;
      const goalEscalation = decideClarificationEscalation({
        question: clarifyQuestion,
        hasActiveGoal: true,
        hasProjectContext: project.files.length > 0,
        hasMemory: false,
        researchAvailable: false,
      });
      if (goalEscalation.allowClarify) {
        await saveCheckpoint(project.id, createCheckpoint(userText, understanding, [], clarifyQuestion));
        void recordDecision(
          project.id,
          "goal_completion_checked",
          `Goal "${matchedGoalForCompletion.title}" needs a concrete success definition before it can be checked`,
          `goalId=${matchedGoalForCompletion.id}, needsConcreteSuccessDefinition=true`,
        );
      } else {
        void recordDecision(project.id, "clarification_resolved", `Clarification escalation (Section 32 goal-completion): ${goalEscalation.reason}`, `fallback=${goalEscalation.fallback}`);
      }
    } else {
      const timeline = await loadTimeline(project.id);
      const currentMetrics = computeSuccessMetrics(timeline);
      const currentSnapshot = { firstTrySuccessRate: currentMetrics.firstTrySuccessRate, avgBuildMs: currentMetrics.avgBuildMs, rollbackCount: currentMetrics.rollbackCount };
      const criteriaInput = measureOutcomeCriteria(matchedGoalForCompletion.outcomeCriteria, matchedGoalForCompletion.outcomeBaseline ?? {}, currentSnapshot);
      const completionVerdict = checkOutcomeCriteria(matchedGoalForCompletion.id, acceptanceVerdict.overall === "accepted", criteriaInput);
      const completionNote = summarizeGoalCompletion(completionVerdict);
      void recordDecision(project.id, "goal_completion_checked", completionNote, `overall=${completionVerdict.overall}, goalId=${matchedGoalForCompletion.id}`);
      if (completionVerdict.overall !== "goal_achieved") {
        reply += `\n\n🎯 ${completionNote}`;
      }
      if (matchedGoalForCompletion.outcomeBaseline === null && matchedGoalForCompletion.outcomeCriteria.length > 0) {
        try {
          const goalStateForBaseline = (await loadGoalState(project.id)) ?? createEmptyGoalState(project.id);
          const withBaseline = setOutcomeBaseline(goalStateForBaseline, matchedGoalForCompletion.id, currentSnapshot);
          await saveGoalState(withBaseline);
        } catch {
          // Establishing the baseline is a best-effort follow-up; never blocks the reply.
        }
      }
    }
  }
  // AUN1 Section 18 (Reasoning Patterns) closure pass: a clean, unambiguous
  // success (accepted, no unresolved critic blocking findings, no patch
  // failures) is persisted as a real reusable pattern — stored via the same
  // persisted store consulted at the top of this function, so a LATER
  // structurally similar request genuinely retrieves and is primed by it,
  // not just an in-memory value discarded at the end of this call.
  if (acceptanceVerdict) {
    try {
      const patternStore = await loadPatternStore(project.id);
      const nextPatternStore = storePatternOnSuccess(patternStore, {
        signature: patternSignature,
        understanding: { requestedDeliverables: understanding.requestedDeliverables, explicitConstraints: understanding.explicitConstraints, likelyProjectAreas: understanding.likelyProjectAreas },
        planOutline: { size: plannedScopeSize, files: files.map((f) => f.path) },
        criticFindingsAvoided: [],
        createdFromRequestId: requirementChecklist?.requestId ?? `${project.id}_${Date.now()}`,
        acceptanceOverall: acceptanceVerdict.overall,
        unresolvedCriticFindingCount: 0,
        userCorrected: false,
      });
      if (nextPatternStore !== patternStore) {
        await savePatternStore(project.id, nextPatternStore);
        void recordDecision(project.id, "pattern_stored", `Stored a reusable reasoning pattern for signature "${patternSignature}"`, `acceptanceOverall=${acceptanceVerdict.overall}`);
      }
    } catch {
      // Corrupted/unreadable pattern store -> the success just isn't remembered this time (documented fallback).
    }
  }
  // AUN1 Phase 6 (Calibration ledger): one record per request, appended at the
  // exact point every field is actually known — buildResult honestly degrades
  // to "not_run" here since this function doesn't itself run a build/check
  // pass (that happens later, in the caller's preview flow); verificationResult
  // is now sourced from Section 19's real acceptance verdict rather than a
  // hardcoded "unverified" placeholder.
  if (confidence) {
    const calibrationRecord = buildCalibrationRecord({
      predicted: { intent: confidence.intent, context: confidence.context, memory: confidence.memory, plan: confidence.plan },
      actionTaken: confidence.overallAction,
      buildResult: files.length > 0 ? (patchReport && patchReport.failures.length > 0 ? "failure" : "success") : "not_run",
      verificationResult: acceptanceVerdict ? (acceptanceVerdict.overall === "accepted" ? "verified" : acceptanceVerdict.overall === "rejected" ? "failed" : "unverified") : "unverified",
    });
    void recordDecision(project.id, "calibration_record", summarizeCalibrationRecord(calibrationRecord), `predictedAction=${calibrationRecord.actionTaken}`);
    // AUN1 Phase 6 (Calibration cycle): also append to the structured ledger and,
    // every MIN_CALIBRATION_SAMPLES records, run a real threshold recalibration
    // pass against accumulated real outcomes — logged with before/after values.
    void appendCalibrationRecordAndMaybeRecalibrate(project.id, calibrationRecord);
  }
  // Section 9 (Coordinator): this function's own honest scope ends at "execution"/
  // "tool_use" — verification, save, memory_update, and learning are the caller's
  // real responsibility (the caller owns the preview/build-verification flow and
  // decides whether to actually commit `files`), so they're recorded on this SAME
  // run id by the caller (see app/build/[id].tsx) rather than faked here.
  void recordRuntimeStage(
    project.id,
    runId,
    files.length > 0 ? "execution" : "intake",
    files.length > 0 ? `Produced ${files.length} file(s) — handed to caller for verification` : "No files produced — plain reply",
    files.length > 0 ? "ok" : "skipped",
  );
  const canContinueAutonomously = files.length > 0 || Boolean(matchedGoalForCompletion) || project.files.length > 0;
  const qualityFiltered = filterPermissionSeeking(reply, canContinueAutonomously);
  return { reply: qualityFiltered.filtered, files, patchReport, scopeDrift, understanding, requirementChecklist, confidence, runtimeRunId: runId, recalledMemory: recalled.map((e) => e.text) };
}

export function newChatMessage(role: ChatMessage["role"], content: string): ChatMessage {
  return { id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, role, content, createdAt: Date.now() };
}
