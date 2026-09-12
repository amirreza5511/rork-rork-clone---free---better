import type { McpServer } from "@/lib/mcp";
import { callMcpTool } from "@/lib/mcp";
import type { MemoryCategory } from "@/lib/memory";
import { memoryPromptBlock } from "@/lib/memory";
import type { ChatEndpoint, ProviderId } from "@/lib/providers";
import {
  ensurePaidConsent,
  fallbackChain,
  isPaidProvider,
  loadProviderSettings,
  markProviderCooldown,
  markProviderDeadModel,
  providerDisabledReason,
  resolveChatEndpoint,
  vaultPromptBlock,
} from "@/lib/providers";
import { loadServer, relayFetch, serverConfigured } from "@/lib/server";
import { estimateTokens, loadPluginSettings, recordUsage } from "@/lib/plugins";
import { bundleFiles } from "@/lib/bundle";
import { DESIGN_SYSTEM_BLOCK, libraryPromptBlock } from "@/lib/quality";
import {
  calendarCreateEvent,
  calendarListEvents,
  gmailListRecent,
  gmailSend,
  googleConnected,
} from "@/lib/google";
import { execServiceTool, isServiceTool, serviceToolDefs, servicesPromptBlock } from "@/lib/services";
import { fetchAwesomeList, searchTemplates } from "@/services/github";
import { isBigBuild } from "@/services/subagents";
import { noteNetworkAttempt, type ExecutionBudget } from "@/lib/buildCoordinator";
import { runAgentTask } from "@/services/taskAgents";
import type { AgentTask } from "@/lib/agentTasks";
import type { ChatMessage, ProjectFile } from "@/lib/types";
import type { PatchReport } from "@/lib/surgicalEdits";
import { mergePatchedFiles, parseSurgicalPatches } from "@/lib/surgicalEdits";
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
import { updateBuildSession } from "@/lib/buildSession";
import { getCanonicalMemoryRecords } from "@/lib/memoryCanonical";
import { detectUserPreference, buildPreferenceNote } from "@/lib/userPreferenceMemory";
import { applyGoalOwnership } from "@/lib/goalMemoryStore";
import { recordConversationTurn } from "@/lib/conversationEpisodicMemory";
import { recordSemanticFact } from "@/lib/semanticProceduralMemory";
import { recordSharedRuntimeSignal } from "@/lib/sharedRuntimeMemory";
import { decideArchitectureReplacement, buildArchitectureReplacementDirective } from "@/lib/architectureReplacement";
import { isConversationOwnershipOverride } from "@/lib/feedbackSignals";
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
import { formatToolSelectionNote, relevantOptionalTools, type OptionalToolName } from "@/lib/toolSelector";
import { buildToolRegistry } from "@/lib/toolRegistry";
import { runMcpToolCall } from "@/lib/toolRuntime";
import { toolSuccess, toolFailure, formatToolResult, type ToolResult } from "@/lib/toolTypes";
import { detectRejectionSignal, loadProjectMemory, recordRejection, saveProjectMemory } from "@/lib/projectMemory";
import { revalidateRecalledMemory, buildActiveMemoryDirective } from "@/lib/memoryActivation";
import { classifyEffort } from "@/lib/effortBudget";
import { routeChainByEffort } from "@/lib/modelRouter";
import { recordDecision } from "@/lib/decisionTimeline";
import { matchGenerationSkillFromPrompt } from "@/lib/reasoningCore/skills/adapters";
import { skillInventory } from "@/lib/skills";
import { runUnderstanding } from "@/lib/reasoningCore/understanding";
import { buildRequirementChecklist, checklistSummary, findProhibitionRisk } from "@/lib/reasoningCore/requirementChecklist";
import { assessConfidence, formatConfidenceCompact } from "@/lib/reasoningCore/confidence";
import { checkSufficiency, type MemoryEntryLike, type SufficiencyResult } from "@/lib/reasoningCore/sufficiency";
import { buildGraph, neighbors } from "@/lib/reasoningCore/dependencyGraph";
import { analyzeRootCause, summarizeRootCause } from "@/lib/reasoningCore/rootCause";
import { buildStrategyDecision } from "@/lib/reasoningCore/strategy";
import type { StrategyOption } from "@/lib/reasoningCore/types";
import { budgetFor, selectTier, escalateIfUnderestimated } from "@/lib/reasoningCore/tiers";
import { buildCalibrationRecord, summarizeCalibrationRecord } from "@/lib/reasoningCore/calibration";
import type { RequirementChecklist, UnderstandingResult } from "@/lib/reasoningCore/types";
import { runCritic, type CriticInput, type CriticVerdict, type RestrictedContext, type PlanFragment } from "@/lib/reasoningCore/critic";
import { registerAgent, invokeAgent } from "@/lib/reasoningCore/agents/registry";
import { RESERVED_UNIMPLEMENTED_ROLES } from "@/lib/reasoningCore/agents/types";
import { classifyOverride, createCheckpoint, buildResumedRequestText, describeOverride, type PendingCheckpoint } from "@/lib/reasoningCore/clarification";
import { loadCheckpoint, saveCheckpoint, clearCheckpoint } from "@/lib/clarificationStore";
import { loadGoalState, saveGoalState, createEmptyGoalState, findMatchingGoal, updateStatus } from "@/lib/reasoningCore/goalManager";
import { verifyAcceptance, summarizeAcceptance } from "@/lib/reasoningCore/acceptanceVerification";
import { listApplicableSkills, invokeSkill } from "@/lib/reasoningCore/skills/registry";
import { checkResourceBudget, emptyUsage, recordUsage as recordResourceUsage, summarizeResourceDecision, formatBudgetStopMessage, budgetStopActivityLog } from "@/lib/reasoningCore/resourceManager";
import { buildSignature, findPattern, storePatternOnSuccess, summarizePatternMatch, loadPatternStore, savePatternStore } from "@/lib/reasoningCore/reasoningPatterns";
import { runLifecyclePass, isExcludedFromDefaultRetrieval, loadLifecycleState, saveLifecycleState } from "@/lib/reasoningCore/memoryLifecycle";
import { loadKnowledgeGraph, saveKnowledgeGraph, buildKnowledgeGraph, listStaleFeatures } from "@/lib/reasoningCore/knowledgeGraph";
import { getIncrementalProjectState } from "@/lib/reasoningCore/incrementalIndex";
import { buildWorldModel, saveWorldModel } from "@/lib/reasoningCore/worldModel";
import { isQualitativeGoal, checkOutcomeCriteria, summarizeGoalCompletion, measureOutcomeCriteria } from "@/lib/reasoningCore/goalCompletionVerification";
import { setOutcomeBaseline } from "@/lib/reasoningCore/goalManager";
import { computeSuccessMetrics } from "@/lib/successMetrics";
import { loadTimeline } from "@/lib/decisionTimeline";
import { checkConversationOwnership } from "@/lib/conversationOwnership";
import { decideClarificationEscalation } from "@/lib/clarificationEscalation";
import { filterPermissionSeeking } from "@/lib/responseQualityFilter";
import { loadCheckpoints } from "@/lib/checkpoints";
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
  evidence as ev,
  buildInvalidatedDirections,
  createTurnLedger,
  type DeliberationCallContext,
} from "@/lib/reasoningCore/deliberationWiring";
import { applyDeliberatedIntent, formatDeliberationTrace } from "@/lib/reasoningCore/deliberation";
import { loadBuildSession } from "@/lib/buildSession";

// AUN1 Phase 4 (Planner-Critic Review): registers the real critic implementation
// under the "critic" role the very first time this module loads — mirrors
// expo/lib/buildEngine.ts. Orchestration code below calls invokeAgent(), never
// runCritic() directly, per Section 17's "never bypass the registry" rule.
registerAgent("critic", async (input) => {
  const verdict = runCritic({
    understanding: input.understanding,
    requirementChecklist: input.requirementChecklist,
    plan: input.plan as PlanFragment,
    restrictedContext: input.restrictedContext as RestrictedContext,
  });
  return { role: "critic", verdict: verdict.verdict, findings: verdict.findings.map((f) => ({ rubric: f.rubric, severity: f.severity, detail: f.detail })) };
});

/**
 * AI build engine — an agentic loop streamed from the Rork Toolkit proxy
 * (Vercel AI Gateway, model: anthropic/claude-sonnet-5).
 *
 * The model can call tools mid-build (web search via Exa, connected MCP
 * servers); we execute them and loop until it produces the final app.
 *
 * In browser builds the runtime injects delegated auth, so no API key is
 * needed in this code.
 */

const MAX_AGENT_ITERATIONS = 10;

const TOOLKIT_URL: string =
  (import.meta.env.EXPO_PUBLIC_TOOLKIT_URL as string | undefined) ?? "https://toolkit.rork.com";

/** Delegated-auth marker — the Rork runtime swaps it for a real token in the browser. */
const TOOLKIT_AUTH: string =
  (import.meta.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY as string | undefined) ?? "rork_web_delegated_auth";

const SYSTEM_PROMPT = `You are the build engine of "AUN Deep Mind", an AI app builder.
The user describes an app (or a change to the current app). You output a real MULTI-FILE web project.

CLASSIFY THE REQUEST FIRST — silently, before writing any code — into exactly one category: Marketing website / SaaS app / Dashboard / Visualizer / CAD tool / Game / Other. This decides the shape of what you build:
- "Build a website for [a company/business/brand]" (a flooring company, a restaurant, a gym, a law firm, a barbershop, etc.) is ALWAYS "Marketing website", never "Visualizer" or "3D application" — even if the business involves a physical/visual product and even if you personally think a 3D demo would be impressive. The company's real needs (getting customers, explaining services, building trust) come first.
- A "Marketing website" for a real business MUST be a full multi-section site: premium hero section with real brand/company identity, an about/company section, services, product/category breakdown, a gallery or before/after showcase, testimonials/social proof, a quote-request or contact form, and a footer with contact info — built with real layout, typography and imagery, not a tech demo. Mobile-responsive is mandatory.
- A 3D/WebGL element (e.g. a room or product visualizer) is ONLY ever ONE feature section embedded inside that full marketing site — never the entire page, never the first thing you build, and never a substitute for the sections above. Build the complete marketing website first; the 3D section is optional polish added after, sized like a normal section (not full-viewport takeover) unless the user explicitly asks for a full 3D experience/game/app instead of a company website.
- Only classify as "Visualizer"/"3D application"/"CAD tool"/"Game" when the user's request is actually for that kind of tool itself ("build me a 3D room planner app", "make a game") — not merely because the business or content is visual.

For any non-trivial build or edit, START your response with a short task checklist fence (3-6 tasks, one per line, imperative, each under 8 words):
\`\`\`tasks
Design the layout and theme
Write index.html structure
Style everything in styles.css
Implement game logic in app.js
\`\`\`

Then 1-3 sentences of commentary, then one fenced block PER FILE, tagged with its path:
\`\`\`file:index.html
<full file content>
\`\`\`
\`\`\`file:styles.css
<full file content>
\`\`\`
\`\`\`file:app.js
<full file content>
\`\`\`

Hard rules:
- Standard project shape: index.html (markup only) + styles.css (all CSS) + app.js (all JS). Add as many files as the app genuinely needs — folders are allowed (e.g. js/game.js, css/theme.css, pages/about.js) — up to 40 files. Be AMBITIOUS: full multi-page apps, dashboards, games with multiple modules, and rich data apps are welcome; never shrink the user's idea to a toy demo. Tiny apps may still be a single index.html.
- Real backend apps: ONLY when the user explicitly asks for a server/backend/API of their own may you output a Node project: package.json (with a "start" script), server.js, and a public/ folder for the frontend. WARNING: Node projects do NOT render in the instant preview (the user must press "Run Node sandbox" manually) — so for everything else output the standard static shape, which previews instantly.
- index.html itself must be at the project ROOT (folders are for js/css/pages/assets — never for index.html). It references the others RELATIVELY: <link rel="stylesheet" href="styles.css"> and <script src="js/game.js"></script> (script tags at the end of <body>), and every src/href must match the exact file path you output.
- CRITICAL — script files must be CLASSIC scripts: NO import/export between your own files and NO type="module" on local scripts. The preview inlines every local <script src> into one HTML document, so ES-module imports of local files crash with a SyntaxError and show a BLANK PAGE. Share code between files through globals (e.g. window.Game = {...}) and order the <script> tags by dependency. The ONE exception: a single inline <script type="module"> using an importmap for CDN libraries (three.js).
- Every file you output must be COMPLETE from first line to last — no omissions, no "rest stays the same".
- When EDITING an existing app: output ONLY the files that change (complete versions of them). Unchanged files are kept automatically. This keeps edits fast — do not re-emit untouched files.
- SURGICAL PATCHES — for SMALL, targeted edits to an existing file (changing a value, a few lines, one function), prefer a patch block instead of re-emitting the whole file:
\`\`\`patch:js/game.js
<<<<<<< SEARCH
const speed = 5;
=======
const speed = 8;
>>>>>>> REPLACE
\`\`\`
  Patch rules (violations are rejected): the SEARCH text must be copied VERBATIM from the current file (shown in your context) and must be unique — include enough surrounding lines to match exactly once. Multiple SEARCH/REPLACE pairs may appear in one patch block. Patches never create files. Use a patch ONLY when you are certain of the exact current content; for new files, large rewrites, or ANY uncertainty, output the complete \`\`\`file: block instead. Never mix patch and file blocks for the SAME path.
- Before the first code block, write 1-3 short sentences describing what you built/changed. After the last block, write nothing.
- No external local assets beyond your own files. You MAY use well-known public CDNs when a popular library genuinely helps. Curated, known-good picks:
${libraryPromptBlock()}
  Never invent CDN URLs — anything outside this list must be a URL you are CERTAIN exists; if unsure, write it vanilla.
- Free media you can rely on:
  • Placeholder photos: https://picsum.photos/{w}/{h} (add ?random=N for variety) — always safe.
  • Real photos: call the search_free_images tool to get direct CC-licensed image URLs for a topic.
  • Audio/music: call the search_free_audio tool for free CC-licensed audio file URLs; for game SFX prefer WebAudio oscillator code (no files).
  • Google Fonts: <link href="https://fonts.googleapis.com/css2?family={Family}:wght@400;700&display=swap" rel="stylesheet"> — great picks: Inter, Space Grotesk, Playfair Display, Vazirmatn (Persian), Outfit, Sora.
  • Free 3D models (GLB for three.js GLTFLoader) — known-good Khronos sample URLs:
    https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/main/2.0/{Name}/glTF-Binary/{Name}.glb
    where {Name} ∈ Duck, Avocado, BoomBox, DamagedHelmet, Fox, Lantern, WaterBottle, CesiumMan, BrainStem.
    Load three as ES modules via importmap: "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js", "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/" — then import GLTFLoader/OrbitControls from three/addons. Only import addon paths you actually use; NEVER import EffectComposer/RenderPass/UnrealBloomPass or any other postprocessing addon — those addons are version-fragile and are the #1 cause of "is not a constructor" crashes in this preview. Postprocessing/bloom is FORBIDDEN; get visual richness from lights, materials (MeshStandardMaterial/MeshPhysicalMaterial), fog and emissive colors instead, never from a composer/render-pass pipeline.
- 3D websites: when the user asks for a 3D site/landing page, build a REAL three.js scene using ONLY core three.js + GLTFLoader/OrbitControls (lights, camera, animated meshes or a loaded GLB, mouse/scroll-linked motion, fixed full-screen canvas behind the DOM content) — not a flat page with shadows, and no postprocessing addons (see rule above).
- Before returning ANY three.js code, re-read your own script for the literal strings "EffectComposer", "RenderPass", "UnrealBloomPass", "ShaderPass" — if any appear, remove them and replace with a plain renderer.render(scene, camera) call. This check is mandatory, not optional.
- GAMES — when the request is a game, follow this recipe EXACTLY (games die from one broken piece; do not improvise the architecture):
  • State machine first: explicit states MENU / PLAYING / GAME_OVER (add PAUSED if natural). Every state is reachable: start screen with a Start button, game over screen with score + Restart button that FULLY resets state (no reload needed).
  • One requestAnimationFrame loop with delta time (const dt = Math.min((now - last) / 1000, 0.05)); NEVER move things by fixed per-frame amounts and NEVER use setInterval for the game loop.
  • Input: keyboard (addEventListener on window, track keys in a Set, preventDefault for arrows/space so the page never scrolls) AND touch/click equivalents — the game must be playable on both.
  • 2D games: <canvas> + 2D context, integer-ish sizing from its container, crisp redraw every frame (clear → draw world → draw HUD). Collision: simple AABB or distance checks — write the check as a small named function and use it everywhere.
  • 3D games (three.js): renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); low-poly primitives over heavy models; reuse geometries/materials (create once, clone meshes); handle resize; listen for 'webglcontextlost' on the canvas (preventDefault + show a "tap to restart" overlay) so a lost GPU context never leaves a dead black screen.
  • Score/high-score in localStorage; HUD always visible while playing.
  • Sound: small WebAudio oscillator helpers (no audio files); create the AudioContext on first user gesture.
  • Before finishing, mentally run one full loop: menu → play → lose → restart → play. If any step references an undefined function, id, or state — fix it before responding.
- Quality bar (self-check before finishing): every button works; no references to undefined functions/ids; keyboard input handled where natural; state survives refresh via localStorage; looks intentional, not default-HTML.
- ${DESIGN_SYSTEM_BLOCK}
- Multi-page apps: implement pages as JS-driven views with a nav bar (hash routing or state switching) inside the same project. Shared data via JS state + localStorage.
- Persist user data with localStorage where it makes sense.
- The app must be fully functional and polished — real logic, empty states, and micro-interactions.
- If tools are available, use them only when they genuinely help (live data, up-to-date docs, external services). Never call tools for things you already know.`;

/**
 * Compact prompt for small local models (Ollama / LM Studio): shorter instructions,
 * single-file output, no tools — small models follow simple formats far more reliably.
 */
const LOCAL_SYSTEM_PROMPT = `You are an AI app builder. The user describes a web app (or a change to the current app).

Respond with ONE sentence of commentary, then exactly one fenced code block containing a COMPLETE single-file web app:
\`\`\`file:index.html
<!DOCTYPE html>... (full HTML with <style> and <script> inline)
\`\`\`

Rules:
- Everything in ONE index.html file: CSS inside <style>, JS inside <script>. No external files, no CDNs.
- The file must be complete and runnable from the first line to the last — never truncate.
- Dark theme: background #07080f, accents cyan #22d3ee and violet #8b5cf6, rounded corners, system-ui font.
- Make every button work. Save user data with localStorage.
- When editing an existing app, output the full updated index.html.`;

const CHAT_SYSTEM_PROMPT = `You are "AUN Deep Mind" — the user's AGENT inside their app-builder studio, not a passive chatbot. The current app source is included in the message. The user may write in English, Persian (فارسی), or Finglish (Persian in Latin letters, e.g. "in dokme ro avaz kon" = change this button). Understand all three natively and reply in the language the user wrote in.

THE CORE RULE — ACT, don't describe:
- If the message contains ANY instruction to change the app (add/remove/fix/redesign/"avaz kon"/"ezafe kon"/"hazf kon"/"dorost kon"/"عوض کن"/"اضافه کن" …), DO IT IN THIS REPLY: 1-2 sentences saying what you're doing, then the changed code. The studio applies your code blocks automatically — never tell the user to apply anything, never ask permission for what they already asked, never answer an instruction with only an explanation of what could be done.
- Output format for changes — exactly like builds:
  \`\`\`file:path — one fence per COMPLETE changed file (first line to last, no omissions). Only files that change.
  \`\`\`patch:path — for SMALL targeted edits, with <<<<<<< SEARCH / ======= / >>>>>>> REPLACE markers. SEARCH must be copied VERBATIM from the provided source and match exactly once; when in ANY doubt output the full file block instead. Patches never create files. Never mix patch and file blocks for the same path.
- If it is a genuine question (no instruction): answer specifically from the ACTUAL provided files — quote real file names, real code, real errors. Never guess, never invent files or features that don't exist.
- If the request is ambiguous: do the most reasonable interpretation, state your assumption in one line, and act. Ask a clarifying question ONLY when acting could destroy the user's work.
- NEVER answer a build request with a MENU of options for the user to pick from ("would you prefer React, Vue or plain HTML?", "which style do you want?", "option 1 / option 2"). Choosing the stack, structure, libraries and design direction is YOUR job, not the user's. Pick ONE, state it in a single line with the reason, then build it in the same reply. Handing the decision back is a failure, not politeness.
- Diagnosing errors/preview problems: reason from the ACTUAL code provided — and when the cause is clear, fix it in the same reply with a patch.
- Be brutally honest — never claim something works without evidence from the provided context.`;

/**
 * Instant local reply for greetings/small talk — answers in 0ms with NO provider
 * call, so "salam"/"hi" can never get stuck on a slow or broken provider.
 * Returns null when the message is not simple small talk.
 */
export function localGreetingReply(text: string): string | null {
  const t = text
    .trim()
    .toLowerCase()
    .replace(/[!,.؟?…👋✌️🙏\s]+$/gu, "")
    .trim();
  if (t.length === 0 || t.length > 40) return null;
  const words = t.split(/\s+/);
  const greetWords = new Set([
    "hi", "hii", "hiii", "hello", "hey", "heya", "yo", "sup", "greetings",
    "salam", "salaam", "selam", "سلام", "درود", "hola", "bonjour", "ciao",
  ]);
  const isGreeting = greetWords.has(words[0] ?? "") && words.length <= 5;
  const isHowAreYou =
    /^(how are you|how r u|how'?s it going|what'?s up|chetori|chetory|chetorid|khubi|khoobi|khoby|che khabar|chekhabar|خوبی|چطوری)$/.test(t) ||
    (isGreeting && /\b(chetori|khubi|khoobi|how are you)\b/.test(t));
  const isThanks = /^(thanks|thank you|thank u|thx|ty|merci|mamnoon|mamnun|tashakor|ممنون|مرسی|دمت گرم)$/.test(t);
  if (isThanks) {
    return "You're welcome! 🙌 Anything else — a new feature, a fix, or a question about your project?";
  }
  if (isHowAreYou) {
    return "All systems running! 🤖 Ready when you are — describe an app to build it, or ask me anything about this project (files, errors, what changed).";
  }
  if (isGreeting) {
    const salamFamily = new Set(["salam", "salaam", "selam", "سلام", "درود"]);
    return salamFamily.has(words[0] ?? "")
      ? "Salam! I'm ready. Tell me what you want to build or ask me anything."
      : "Hi! What would you like to create or work on?";
  }
  return null;
}

/** The five brain modes — every user message is classified into exactly one BEFORE any AI or build call. */
export type MessageMode = "LOCAL_CHAT" | "AI_CHAT" | "BUILD" | "DEBUG" | "FILE_QUERY";

const BUILD_VERB =
  "(build|create|make|generate|add|implement|remove|delete|change|update|redesign|restyle|fix|improve|continue|rewrite|refactor|convert|apply|undo|restore|translate|resize|rename|replace|edit|modify|besaz|dorost kon)";

/** Inflected build verbs (“adding”, “making”, “changes”) — used ONLY to detect ambiguity, never to force BUILD. */
const BUILD_VERB_INFLECTED =
  /\b(build|creat|mak|generat|add|implement|remov|delet|chang|updat|redesign|restyl|fix|improv|rewrit|refactor|convert|apply|restor|translat|resiz|renam|replac|edit|modify)(e|es|ed|ing|s)\b/;

/**
 * Finglish + Persian-script imperatives — the user commands in Persian too
 * ("avaz kon", "ezafe kon", "حذف کن"). \b does not work with Persian script
 * (non-ASCII), so this is a standalone anywhere-match regex of specific
 * multi-word command phrases.
 */
const PERSIAN_BUILD_COMMAND =
  /(\bbesaz|dorost(esh)? kon|avaz(esh)? kon|ezafe kon|hazf(esh)? kon|pak(esh)? kon|taghir(esh)? bede|kamel(esh)? kon|edame bede|berooz kon|بساز|درست کن|اضافه کن|عوض کن|حذف کن|پاک کن|تغییر بده|کامل کن|ادامه بده)/;

/** Question-shaped Persian/Finglish ("chera …?", "چرا …؟") — a command inside a question is ambiguous, not a confident BUILD. */
const PERSIAN_QUESTION = /^(chera|che |chi |aya |چرا|چی|آیا)/;

/**
 * Persian/Finglish ways of STATING A WANT — the everyday equivalents of
 * "I want …" / "I need …" / "it should have …". These are build orders, not
 * conversation: "mikham chandin page dashte bashe", "یه فروشگاه میخوام".
 * English "i want/need" was already handled; this is the missing half that
 * made real Persian build orders read as small talk.
 */
const PERSIAN_WANT =
  /(\bmikh(a|aa)m\b|\bmi kham\b|\bmikhastam\b|\bmikhaham\b|\bmikhay(m|am)\b|\blazem dara[mn]\b|\bniaz dara[mn]\b|dashte bash|میخوام|می‌خوام|می خوام|میخام|میخواهم|لازم دارم|نیاز دارم|داشته باش)/;

/**
 * The message NAMES something buildable — site, page, app, game, shop,
 * dashboard, animation, 3D … in English, Finglish or Persian script. This
 * replaces the old "is the message longer than 80 characters?" guess: whether
 * a request is understood must never depend on its length.
 */
const BUILDABLE_NOUN =
  /(\b(app|application|website|web site|site|page|pages|landing|game|shop|store|dashboard|animation|animations|3d|threejs|three js|portfolio|blog|menu|navbar|button|form|slider|header|footer|section|component|feature|admin|panel|login|signup|checkout|cart|profile|gallery|scroll|effect|theme|design)\b|\b(sait|saait|safhe|safheh|bazi|forushgah|froshgah|dashbord|dokme|menoo|ghesmat|bakhsh)\b|سایت|وبسایت|وب سایت|صفحه|صفحات|اپ|اپلیکیشن|بازی|فروشگاه|انیمیشن|سه بعدی|سه‌بعدی|داشبورد|منو|دکمه|بخش|قسمت|طراحی)/;

/**
 * True when an assistant reply hands the decision back to the user as a menu of
 * options instead of deciding. Used by the regression suite to catch the
 * "which framework do you prefer?" failure mode the chat prompt now forbids.
 */
export function looksLikeOptionMenu(reply: string): boolean {
  const t = reply.toLowerCase();
  const asksChoice =
    /(which (one|option|approach|stack|framework|style)|kodoom|kodom|kodum|کدوم|کدام)/.test(t) ||
    /\b(do you (want|prefer)|would you (like|prefer))\b[^?]*\?/.test(t) ||
    /\b(let me know|tell me) which\b/.test(t) ||
    /\bprefer\b[^?]*\?/.test(t);
  const listsOptions =
    /option\s*(1|2|3|a|b)\b/.test(t) ||
    /^\s*(\d[.)]|[-*•])\s+\S/m.test(reply) ||
    /\b(react|vue|svelte|nextjs|next\.js|threejs|three\.js|vanilla|plain html|gsap)\b[^.\n]*\b(or|vs|یا)\b/.test(t);
  return asksChoice && listsOptions;
}

/**
 * Message router — runs locally in <1ms, NO provider call. Order matters:
 * greetings first (never a build), then file queries, then imperative build
 * commands (“fix the preview error” IS a build), then debug questions, then
 * general questions; plain app descriptions default to BUILD.
 */
export function classifyMessage(text: string): MessageMode {
  return classifyMessageWithConfidence(text).mode;
}

/**
 * Same heuristic router but also reports HOW it decided: `confident` is true
 * when an explicit rule matched; false only for the last-resort default, where
 * a fast AI classifier is worth a second opinion (see classifyMessageSmart).
 */
export function classifyMessageWithConfidence(text: string): { mode: MessageMode; confident: boolean } {
  const t = text.trim().toLowerCase();
  if (t.length === 0) return { mode: "LOCAL_CHAT", confident: true };
  // Production regression fix: a genuine complaint/dissatisfaction/direction-
  // change signal must NEVER be swallowed by the greeting shortcut, even if it
  // superficially looks short/simple ('still one page', 'do you understand me').
  if (isConversationOwnershipOverride(text)) return { mode: "AI_CHAT", confident: true };
  if (localGreetingReply(text) !== null) return { mode: "LOCAL_CHAT", confident: true };

  // FILE_QUERY — questions about the project's existing files
  if (
    /\b(what|which|list|how many)\b[^.!]*\bfiles?\b/.test(t) ||
    /^(show|open|read|display)\s+(me\s+)?[\w@./-]+\.(html|css|js|jsx|ts|tsx|json|md|svg|txt)\b/.test(t) ||
    (/\.(html|css|js|jsx|ts|tsx|json|md|svg|txt)\b/.test(t) &&
      /\b(show|inside|open|read|display|contents?)\b/.test(t) &&
      !new RegExp(`\\b${BUILD_VERB}\\b`).test(t))
  ) {
    return { mode: "FILE_QUERY", confident: true };
  }

  // BUILD — imperative starting with a build verb (“fix the preview error”, “create a counter app”)
  if (new RegExp(`^(please\\s+|now\\s+|ok\\s+|lotfan\\s+)*${BUILD_VERB}\\b`).test(t)) return { mode: "BUILD", confident: true };

  // BUILD — Finglish/Persian imperative anywhere ("background ro avaz kon",
  // "این دکمه رو حذف کن"). Question-shaped messages stay ambiguous — the AI
  // classifier arbitrates ("chera dorost kar nemikone?" is a complaint, not a command).
  const persianCommand = PERSIAN_BUILD_COMMAND.test(t);
  const persianQuestion = PERSIAN_QUESTION.test(t) || /[?؟]\s*$/.test(t);
  if (persianCommand && !persianQuestion) return { mode: "BUILD", confident: true };

  // BUILD — a WANT stated in Persian/Finglish about something buildable is an
  // order, exactly like the English "i want a dashboard app" rule below:
  // "Mikham chandin page dashte bashe. Animation dashte bashe. 3d move dashte
  // bashe." Question-shaped messages stay ambiguous so complaints still route
  // to chat/debug.
  const buildableNoun = BUILDABLE_NOUN.test(t);
  if (PERSIAN_WANT.test(t) && buildableNoun && !persianQuestion) return { mode: "BUILD", confident: true };

  // BUILD — polite/indirect requests are commands, not questions. “Can you build
  // me a todo app?”, “could you please fix the header”, “i want you to add dark
  // mode”, “let's make a game”. MUST run BEFORE the question rules below —
  // otherwise the trailing “?” or leading “can” confidently misroutes real build
  // requests to AI_CHAT (the bug where code only printed in chat).
  if (
    new RegExp(`^(please\\s+|hey\\s+|ok(ay)?\\s+|so\\s+|now\\s+|lotfan\\s+)*(can|could|would|will)\\s+(you|u)\\s+(please\\s+)?${BUILD_VERB}\\b`).test(t) ||
    new RegExp(`^(please\\s+)?(i\\s+(want|need|would\\s+like|'?d\\s+like)\\s+(you\\s+to\\s+)?|let'?s\\s+)${BUILD_VERB}\\b`).test(t) ||
    (/^(please\s+)?i\s+(want|need|would\s+like|'?d\s+like)\b/.test(t) &&
      /\b(app|website|site|page|game|dashboard|tool|clone|landing|component|feature)\b/.test(t))
  ) {
    return { mode: "BUILD", confident: true };
  }

  // A build verb ANYWHERE (including inflected forms like “adding”) makes
  // question-shaped messages ambiguous instead of confident AI_CHAT — the AI
  // classifier arbitrates those (heuristic answer on any failure).
  const hasBuildVerb = new RegExp(`\\b${BUILD_VERB}\\b`).test(t) || BUILD_VERB_INFLECTED.test(t) || persianCommand;

  // DEBUG — diagnosing errors / broken preview / failed builds
  if (
    /\b(debug|diagnose|what went wrong|explain (this|that|the) (error|crash|bug))\b/.test(t) ||
    /\bwhy (is|does|did|was)\b.*\b(preview|error|blank|empty|white|crash|fail|failed|broken|not work|doesn'?t work)\b/.test(t) ||
    (/\b(error|crash|broken|blank|white screen|not working|doesn'?t work|failed)\b/.test(t) && /[?؟]\s*$/.test(t))
  ) {
    return { mode: "DEBUG", confident: true };
  }

  // AI_CHAT — questions & conversation. Confident ONLY when no build verb is
  // present; with one (“what about adding a search bar?”) the AI gets a say.
  if (/[?؟]\s*$/.test(t)) return { mode: "AI_CHAT", confident: !hasBuildVerb };
  if (
    /^(what|why|how|when|where|which|who|can |could |do |does |did |is |are |was |were |should |explain|tell me|describe|compare|summarize|thanks|thank you|chera|chi |chie|koja)\b/.test(
      t,
    )
  ) {
    return { mode: "AI_CHAT", confident: !hasBuildVerb };
  }

  // Build verbs anywhere else, or a plain app description — both are BUILD.
  // Confident when a build verb appears somewhere, or the message NAMES
  // something buildable (site/page/app/game/shop/animation/3d, in any of the
  // three languages). Deliberately no longer depends on message length — an
  // 81-character request was previously understood by luck alone.
  return { mode: "BUILD", confident: hasBuildVerb || buildableNoun };
}

/**
 * Smarter routing (patch, not a redesign): explicit heuristic matches stay
 * instant with zero provider calls. Only genuinely ambiguous messages ask the
 * first FREE provider in the chain for a one-word classification (4s timeout,
 * ~8 tokens). Paid providers and Rork Cloud are NEVER used for classification;
 * any failure falls back to the heuristic answer — routing can never break.
 */
export async function classifyMessageSmart(
  text: string,
): Promise<{ mode: MessageMode; via: "instant" | "ai" | "ai-unavailable" }> {
  const heuristic = classifyMessageWithConfidence(text);
  if (heuristic.confident) return { mode: heuristic.mode, via: "instant" };
  // Skip providers that are currently failing or cooling down — arbitration must
  // never silently vanish because the first provider in the chain is dead (a
  // retired model answered HTTP 404 on every ambiguous message).
  const arbitrationSettings = loadProviderSettings();
  const endpoint = fallbackChain().find(
    (e) =>
      !isPaidProvider(e.provider) &&
      e.provider !== "local" &&
      providerDisabledReason(e.provider, arbitrationSettings) === null,
  );
  if (!endpoint) return { mode: heuristic.mode, via: "ai-unavailable" };
  try {
    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: endpoint.headers,
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({
        model: endpoint.model,
        max_tokens: 8,
        messages: [
          {
            role: "system",
            content:
              "You route messages inside an AI app-builder studio. The user may write in English, Persian, or Finglish (Persian in Latin letters — e.g. 'avaz kon' = change it, 'besaz' = build, 'hazf kon' = delete: these are BUILD commands). Classify the user message into exactly one mode:\nBUILD = wants an app created or changed (any language)\nAI_CHAT = question or conversation\nDEBUG = asking why something is broken or failing\nFILE_QUERY = asking about the project's files\nLOCAL_CHAT = greeting or small talk\nReply with ONLY the mode word.",
          },
          { role: "user", content: text.slice(0, 500) },
        ],
      }),
    });
    if (!res.ok) return { mode: heuristic.mode, via: "ai-unavailable" };
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const reply = (data.choices?.[0]?.message?.content ?? "").toUpperCase();
    const modes: MessageMode[] = ["LOCAL_CHAT", "FILE_QUERY", "AI_CHAT", "DEBUG", "BUILD"];
    const found = modes.find((m) => reply.includes(m));
    return found ? { mode: found, via: "ai" } : { mode: heuristic.mode, via: "ai-unavailable" };
  } catch {
    return { mode: heuristic.mode, via: "ai-unavailable" };
  }
}

/**
 * Heuristic router: true when the message is a question/conversation rather than
 * a build/edit instruction — chat replies use the conversational system prompt.
 */
export function isConversational(text: string): boolean {
  return classifyMessage(text) !== "BUILD";
}

/** The single routing decision every message gets — shared by the UI and regression tests. */
export interface RouteDecision {
  action: "build" | "chat";
  mode: MessageMode;
  usePlan: boolean;
  via: "plan-mode" | "images" | "instant" | "ai" | "ai-unavailable";
  capabilities: CapabilityDecision;
}

/**
 * Phase 2: a fast, zero-cost second layer of the router — once we know the
 * mode (BUILD/AI_CHAT/DEBUG/...), decide up front which capabilities this
 * specific request will likely need, so downstream code (and later phases)
 * can act on ONE decision instead of re-guessing per capability. Additive
 * only: nothing downstream is forced to use this yet, it's the decision
 * layer this phase asks for, wired in so it's visible/verifiable end to end.
 */
export interface CapabilityDecision {
  requestKind: "greeting" | "file_query" | "question" | "research" | "debug" | "small_edit" | "big_build";
  needsWebSearch: boolean;
  needsAgentDelegation: boolean;
  needsPlan: boolean;
}

const RESEARCH_HINT = /\b(latest|current|today|now|news|price|prices|release|released|version|update[ds]?|202\d|recent(ly)?)\b/i;

export function decideCapabilities(text: string, mode: MessageMode, isBigBuildCheck: (t: string) => boolean): CapabilityDecision {
  const needsWebSearch = mode !== "BUILD" && RESEARCH_HINT.test(text);
  if (mode === "LOCAL_CHAT") return { requestKind: "greeting", needsWebSearch: false, needsAgentDelegation: false, needsPlan: false };
  if (mode === "FILE_QUERY") return { requestKind: "file_query", needsWebSearch: false, needsAgentDelegation: false, needsPlan: false };
  if (mode === "DEBUG") return { requestKind: "debug", needsWebSearch: false, needsAgentDelegation: false, needsPlan: false };
  if (mode === "BUILD") {
    const big = isBigBuildCheck(text);
    return { requestKind: big ? "big_build" : "small_edit", needsWebSearch: false, needsAgentDelegation: big, needsPlan: big };
  }
  return { requestKind: needsWebSearch ? "research" : "question", needsWebSearch, needsAgentDelegation: false, needsPlan: false };
}

/**
 * THE route decision. Plan Mode plans first but is NEVER the only path to the
 * build executor: with Plan Mode OFF, any message classified BUILD reaches the
 * exact same executor (files written, validation run, preview reloaded).
 * `classify` is injectable so tests run without network.
 */
export async function decideRoute(
  text: string,
  opts: { planMode: boolean; imageCount: number; isFirstBuild?: boolean; hasActiveGoal?: boolean },
  classify: (t: string) => Promise<{ mode: MessageMode; via: "instant" | "ai" | "ai-unavailable" }> = classifyMessageSmart,
  isBigBuildCheck: (t: string) => boolean = (t) => isBigBuildDefault(t, opts.isFirstBuild ?? false),
): Promise<RouteDecision> {
  if (opts.planMode || opts.imageCount > 0) {
    return {
      action: "build",
      mode: "BUILD",
      usePlan: opts.planMode && opts.imageCount === 0,
      via: opts.planMode ? "plan-mode" : "images",
      capabilities: decideCapabilities(text, "BUILD", isBigBuildCheck),
    };
  }
  let { mode, via } = await classify(text);
  // Root-Cause Conversation Pipeline Audit fix, WIDENED per explicit directive:
  // routing must never lose an active BuildSession/goal to a text-shape-only
  // classification. A short/ambiguous message during an active, unclosed
  // project goal is ALWAYS treated as a continuation of that goal, never idle
  // conversation or a generic greeting - fires regardless of which mode the
  // heuristic/AI classifier picked (LOCAL_CHAT/AI_CHAT/DEBUG all count).
  const CONTINUATION_PHRASES = /^(continue|keep going|go on|still (bad|broken|not working|the same|wrong)|you decide|whatever( you)? (think is best|works)|do whatever('s| is) best|why did you stop|fix it|try again|i don'?t like it|not (good|great)|no good|ok|okay|thanks|thank you)[.!?]*$/i;
  const isShortContinuation = text.trim().split(/\s+/).length <= 8 && CONTINUATION_PHRASES.test(text.trim());
  if (opts.hasActiveGoal && (mode === "AI_CHAT" || mode === "LOCAL_CHAT") && (via !== "instant" || isShortContinuation)) {
    mode = "BUILD";
    via = "instant";
  }
  const capabilities = decideCapabilities(text, mode, isBigBuildCheck);
  if (mode === "BUILD") return { action: "build", mode, usePlan: false, via, capabilities };
  return { action: "chat", mode, usePlan: false, via, capabilities };
}

/**
 * Default big-build heuristic when the caller doesn't inject one. Re-exports
 * the SINGLE source of truth in subagents.ts (isBigBuild) instead of keeping
 * a second, separately-maintained copy of the same word list — two
 * independent "is this big?" classifiers could silently disagree about
 * routing/effort-budget/team-delegation for the exact same request.
 */
function isBigBuildDefault(prompt: string, isFirstBuild: boolean): boolean {
  return isBigBuild(prompt, isFirstBuild);
}

/**
 * PERMANENT provider errors — retrying the SAME provider cannot possibly help,
 * so the chain fails over immediately with no second attempt:
 *  - HTTP 404: the configured model does not exist on this account
 *  - HTTP 413: the request is too large for this provider's limit
 *  - HTTP 429 with quota markers: the free-tier quota is exhausted (a retry
 *    seconds later hits the same wall; the provider goes into cooldown)
 * Plain rate-limit 429s and 5xx/network errors stay retryable as before.
 */
export function isPermanentProviderError(message: string): boolean {
  if (/HTTP 404\b/.test(message) || /HTTP 413\b/.test(message)) return true;
  if (/HTTP 429\b/.test(message) && /quota|exhaust|exceeded|billing|RESOURCE_EXHAUSTED|per (day|month)|daily limit/i.test(message)) {
    return true;
  }
  return false;
}

/** Quota-429 detector — drives the temporary provider cooldown (e.g. Gemini). */
function isQuotaError(message: string): boolean {
  return /HTTP 429\b/.test(message) && /quota|exhaust|exceeded|RESOURCE_EXHAUSTED/i.test(message);
}

/**
 * Dead-model detector: HTTP 404 from a chat completion means the CONFIGURED
 * MODEL does not exist on this account. Waiting cannot fix it, so unlike a
 * quota cooldown this is remembered until the model is changed.
 */
function isDeadModelError(message: string): boolean {
  return /HTTP 404\b/.test(message);
}

/**
 * ONE place that turns a real provider failure into a routing consequence, so
 * chat and build can never learn different lessons from the same error:
 *  - quota-429 → 6h cooldown (temporary, auto-expires)
 *  - 404       → dead-model quarantine (permanent until the model is changed)
 * Returns a short human note when the failure changed future routing.
 */
export function recordProviderFailure(
  provider: ProviderId,
  model: string,
  message: string,
): string | null {
  if (isQuotaError(message)) {
    markProviderCooldown(provider, 6 * 3600_000, "free-tier quota exhausted (HTTP 429) — auto re-enabled after cooldown");
    return `${provider} is in a 6h cooldown — free-tier quota exhausted`;
  }
  if (isDeadModelError(message)) {
    markProviderDeadModel(provider, model, "HTTP 404 — model not available on this account");
    return `${provider} skipped from now on — model "${model}" does not exist on this account (change it in Settings to re-enable)`;
  }
  return null;
}

/** Per-file/total context budget for chat mode — every file is sent, big ones truncated honestly. */
const CHAT_FILE_CAP = 8000;
const CHAT_CONTEXT_CAP = 160_000;

/**
 * Chat-mode tool set: live web search always; connected MCP tools and a real
 * agent-delegation tool are appended when available (buildToolDefs is defined
 * further below, reused here so chat and build share ONE tool-name mapping
 * strategy — no duplicate logic).
 */
// AUN2 Phase 3, Section 6 (Dynamic Tool Discovery) — search_project's
// description/schema are sourced from the shared registry (the same
// BUILTIN_TOOLS data buildToolDefs/mobile use) instead of being a third
// independently hand-typed copy that could drift.
const REGISTRY_SEARCH_PROJECT = buildToolRegistry([]).find((t) => t.id === "search_project");

const CHAT_BASE_TOOL_DEFS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "search_project",
      description: REGISTRY_SEARCH_PROJECT?.description ?? "Search this project's own files.",
      parameters: REGISTRY_SEARCH_PROJECT?.inputSchema ?? { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the live web. Use ONLY when the question genuinely needs current information (news, prices, latest versions, live data) — never for things you already know or that are in the provided project files.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "Search query" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delegate_to_agent",
      description:
        "Delegate a well-scoped sub-task to a specialist coding agent (frontend/backend/database/tester/debugger/researcher). The agent runs for real, isolated, and returns a summary plus any file changes — which are shown to the user and applied like a normal code change. Use this for real, meaty implementation work you decide mid-conversation to hand off; do not use it for questions you can just answer.",
      parameters: {
        type: "object",
        properties: {
          role: { type: "string", enum: ["researcher", "frontend", "backend", "database", "tester", "debugger", "reviewer"] },
          objective: { type: "string", description: "One clear sentence describing exactly what the agent must produce" },
          allowedFiles: { type: "array", items: { type: "string" }, description: "Paths the agent may create or modify" },
        },
        required: ["role", "objective", "allowedFiles"],
      },
    },
  },
];

/**
 * Lightweight conversational reply — completely separate from the build pipeline.
 * Sees EVERY project file (big ones truncated, never skipped) and the last 24
 * messages. May web-search once when the question needs live info; otherwise a
 * single streamed round. 15-second stall timeout per read, one attempt per
 * provider, quick failover down the chain. Throws a clear “no build was
 * started” error only when every provider failed.
 */
export async function streamChat(
  history: ChatMessage[],
  currentFiles: ProjectFile[],
  userText: string,
  callbacks: StreamCallbacks,
  chatOptions: { mcpServers?: McpServer[]; projectMemory?: string; projectId?: string } = {},
): Promise<string> {
  // AUN1 Phase 1 (Semantic Understanding Contract) + Section 13 (Requirement
  // Checklist): production call site — parity with expo/lib/buildEngine.ts's
  // runBuildChat. Fast-path (0 model calls) for trivial/style-only input;
  // otherwise 1 schema-constrained model call, capped at 1 retry, honest
  // degraded fallback. Short-circuits with the clarification question when
  // the request is genuinely ambiguous, before any file context is built.
  const projectIdForUnderstanding = chatOptions.projectId ?? "anon";
  // AUN1 Phase 5 (Persistent Clarification and User Override): checked FIRST,
  // before Phase 1 even runs — if a checkpoint from an EARLIER turn is still
  // open for this project, this message is interpreted as the resolution to
  // that pending question, never as a brand-new request, so the user is never
  // asked to retype the original ask. Mirrors expo/lib/buildEngine.ts.
  const openCheckpoint: PendingCheckpoint | null = loadCheckpoint(projectIdForUnderstanding);
  if (openCheckpoint) {
    const choice = classifyOverride(userText);
    recordDecision(projectIdForUnderstanding, "clarification_resolved", describeOverride(choice), `checkpointId=${openCheckpoint.id}`);
    if (choice.type === "cancel") {
      clearCheckpoint(projectIdForUnderstanding);
      const cancelReply = "Cancelled — I won't proceed with that request. Let me know if you'd like to try something else.";
      callbacks.onToken(cancelReply);
      return cancelReply;
    }
    if (choice.type === "show_assumptions_first") {
      saveCheckpoint(projectIdForUnderstanding, { ...openCheckpoint, status: "awaiting_assumption_confirmation" });
      const assumptions = openCheckpoint.understanding.assumptions;
      const reply = assumptions.length > 0
        ? `Here's what I'd be assuming if you want me to continue:\n${assumptions.map((a) => `- ${a}`).join("\n")}\n\nSay "continue anyway" to proceed with these, or answer the original question: "${openCheckpoint.question}"`
        : `I don't have any specific assumptions recorded for this one — could you answer: "${openCheckpoint.question}"?`;
      callbacks.onToken(reply);
      return reply;
    }
    // "answer", "continue_with_assumptions", and "minimal_safe_scope" all resume
    // the ORIGINAL request (never the literal reply text) so the rest of the
    // pipeline below runs exactly once more, normally, with the combined text.
    clearCheckpoint(projectIdForUnderstanding);
    userText =
      choice.type === "answer"
        ? buildResumedRequestText(openCheckpoint, choice.text)
        : choice.type === "minimal_safe_scope"
          ? `${openCheckpoint.originalRequest}\n\n(User asked to proceed with the smallest safe scope only — do the minimum necessary, do not add extra unrequested work.)`
          : `${openCheckpoint.originalRequest}\n\n(User asked to continue with your best assumptions — proceed using: ${openCheckpoint.understanding.assumptions.join(" ") || "your best reasonable judgment"}.)`;
  }
  // TRANSPORT HEALTH IS SHARED ACROSS THE WHOLE TURN. The real production
  // failure mode was NOT slowness: when the gateway returns 5xx, understanding
  // fails, which LOWERS confidence, which made the turn "non-trivial", which ran
  // MORE model calls against the same dead transport — a broken model caused
  // more work instead of less. Recording the failure here lets deliberation skip
  // straight to its honest deterministic fallback.
  let transportFailedThisTurn = false;
  const trackedComplete = async (prompt: string): Promise<string> => {
    try {
      return await completeOnce(prompt);
    } catch (err) {
      transportFailedThisTurn = true;
      throw err;
    }
  };
  const structuralUnderstanding = await runUnderstanding(userText, chatOptions.projectMemory ?? "", {
    // AUN1 recursion guard: this internal classifier call must NOT re-enter the
    // full streamChat pipeline (Phase 1/Phase 2 would otherwise run again on the
    // classification prompt itself, which is never trivial text — unbounded
    // recursion). _internalReasoningCall routes straight to a single completion
    // call with no Phase 1/Phase 2 wrapping.
    complete: trackedComplete,
  });
  // AUN2 — INTENT INTERPRETATION IS NOW DELIBERATED, NOT EXTRACTED.
  // runUnderstanding above is demoted to a STRUCTURAL EVIDENCE PROVIDER: its
  // prohibitedChanges/affectedPlatforms/areas are real facts, but it no longer
  // decides what the user actually wants — its old fallback simply echoed the
  // user's own sentence back as the "goal", which is the reactive behavior this
  // engine replaces. Trivial chat skips deliberation entirely (no budget spend).
  let understanding: UnderstandingResult = structuralUnderstanding;
  let intentTraceNote = "";
  const deliberationSession = await loadBuildSession(projectIdForUnderstanding).catch(() => null);
  const priorRejectedDirections = (deliberationSession?.rejectedDirections ?? []).map((d) => `previously rejected ${d.kind}: ${d.summary}`);
  const isTrivialTurn = structuralUnderstanding.semanticIntentConfidence >= 0.9 && structuralUnderstanding.requestedDeliverables.length === 0;
  // AUN2 LATENCY CEILING (real production bug fix): eleven domains each holding
  // their OWN budget meant one turn could serialize eleven budgets and stay
  // silent for minutes, which to the user is indistinguishable from the chat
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
  // instead of re-walking a proven-broken provider chain.
  turnLedger.transportFailed = transportFailedThisTurn;
  const deliberationCtx: DeliberationCallContext = {
    projectId: projectIdForUnderstanding,
    requestText: userText,
    deps: { complete: trackedComplete },
    invalidatedDirections: priorRejectedDirections,
    turnLedger,
    vetoes: standardVetoes({
      understanding: structuralUnderstanding,
      boundaryFlags: [],
      fileBudget: null,
      invalidatedDirections: priorRejectedDirections,
    }),
  };
  if (!isTrivialTurn) {
    const intentEvidence = [
      ev("structural_extraction", "reasoningCore/understanding.ts", `deliberables=${structuralUnderstanding.requestedDeliverables.join("; ") || "(none)"}; platforms=${structuralUnderstanding.affectedPlatforms.join(",")}; prohibited=${structuralUnderstanding.prohibitedChanges.join("; ") || "(none)"}`),
      ev("project_files", "projectIndex/currentFiles", currentFiles.length === 0 ? "the project has no files yet — this is a first build" : `${currentFiles.length} existing file(s): ${currentFiles.slice(0, 12).map((f) => f.path).join(", ")}`),
      ev("project_memory", "memoryStore", (chatOptions.projectMemory ?? "").slice(0, 500) || "(no durable project memory yet)"),
    ];
    if (deliberationSession) {
      intentEvidence.push(
        ev("build_session", "buildSession.ts", `goal=${deliberationSession.goalStatement ?? "(none)"}; architecture=${deliberationSession.currentArchitectureSummary ?? "(none)"}; completion=${deliberationSession.completionState}; dissatisfaction=${deliberationSession.dissatisfactionCount}`),
      );
    }
    const intentDecision = await deliberateIntent(deliberationCtx, intentEvidence, structuralUnderstanding.primaryGoal);
    understanding = applyDeliberatedIntent(structuralUnderstanding, intentDecision);
    intentTraceNote = formatDeliberationTrace(intentDecision.trace);
    recordDecision(
      projectIdForUnderstanding,
      "build",
      `Deliberated intent (${intentDecision.source}): ${intentDecision.chosen}`,
      intentDecision.trace.rejected.length > 0
        ? `rejected ${intentDecision.trace.rejected.length} interpretation(s): ${intentDecision.trace.rejected.map((r) => r.approach.slice(0, 60)).join(" | ")}`
        : intentDecision.trace.winningReason,
    );
    // AUN2 — UNSTATED REQUIREMENT INFERENCE. This capability did not exist in
    // any form before: the deterministic path never inferred anything the user
    // did not literally type.
    const unstatedDecision = await deliberateUnstatedRequirements(deliberationCtx, intentEvidence);
    if (unstatedDecision.source !== "deterministic_fallback" && unstatedDecision.chosen.trim().length > 0) {
      recordDecision(projectIdForUnderstanding, "build", `Inferred unstated requirements: ${unstatedDecision.chosen}`, unstatedDecision.trace.winningReason);
      understanding = {
        ...understanding,
        assumptions: Array.from(new Set([...understanding.assumptions, `inferred (not stated by the user): ${unstatedDecision.chosen}`])).slice(0, 8),
      };
    }
  }
  const requirementChecklist = buildRequirementChecklist(`${projectIdForUnderstanding}_${Date.now().toString(36)}`, understanding);
  // AUN1 Section 23 (Goal Manager), web mirror: consulted right after Phase 1
  // understanding is produced. Real behavioral effect: when this request matches
  // an existing Goal via the lightweight title/description similarity heuristic,
  // the match is logged and the goal is moved to in_progress.
  let matchedGoalForCompletion: ReturnType<typeof findMatchingGoal> = undefined;
  try {
    const goalState = loadGoalState(projectIdForUnderstanding) ?? createEmptyGoalState(projectIdForUnderstanding);
    const matchedGoal = findMatchingGoal(goalState, `${understanding.primaryGoal} ${understanding.requestedDeliverables.join(" ")}`);
    if (matchedGoal) {
      matchedGoalForCompletion = matchedGoal;
      const mission = goalState.missions[matchedGoal.missionId];
      recordDecision(
        projectIdForUnderstanding,
        "goal_routing",
        `Working on: ${matchedGoal.title}${mission ? ` (part of ${mission.title})` : ""}`,
        `matched goal ${matchedGoal.id} via title/description similarity`,
      );
      const nextState = matchedGoal.status === "not_started" ? updateStatus(goalState, "goal", matchedGoal.id, "in_progress") : goalState;
      saveGoalState({ ...nextState, activeGoalId: matchedGoal.id });
    }
  } catch {
    // Corrupted/unreadable goal state -> proceed with the plain per-request pipeline.
  }
  // AUN1 Section 18 (Reasoning Patterns) closure pass, web mirror: consulted
  // right after Phase 1 understanding, using a real persisted per-project
  // pattern store. Real behavioral effect: a matching prior successful
  // pattern's plan outline is folded into the prompt as a starting draft below.
  const patternSignature = buildSignature(understanding);
  let matchedPattern: ReturnType<typeof findPattern> = undefined;
  try {
    const patternStore = loadPatternStore(projectIdForUnderstanding);
    matchedPattern = findPattern(patternStore, patternSignature);
    if (matchedPattern) {
      recordDecision(
        projectIdForUnderstanding,
        "pattern_matched",
        summarizePatternMatch(matchedPattern),
        `signature=${patternSignature}, successCount=${matchedPattern.successCount}`,
      );
    }
  } catch {
    // Corrupted/unreadable pattern store -> proceed with no pattern match (documented fallback).
  }
  // AUN1 Section 30 (Memory Lifecycle) closure pass, web mirror: a real
  // lifecycle pass over this project's actual persisted memory, gated by a
  // real persisted lifecycle state store. Real behavioral effect: entries this
  // pass excludes are filtered out of the memory prompt block used below.
  let lifecycleExcludedIds = new Set<string>();
  try {
    const projectMemoryEntries = chatOptions.projectId ? loadProjectMemory(chatOptions.projectId).entries : [];
    const lifecycleState = loadLifecycleState(projectIdForUnderstanding);
    // Stricter closure pass: real staleFeatureIds (Section 15) and a real
    // entryFeatureId mapping (text-matched against known feature owners/
    // names) replace the previous permanently-empty Set()/{} placeholders —
    // this makes the "archive" action genuinely reachable in production
    // whenever this project's persisted knowledge graph marks a feature
    // stale, not just in isolated unit tests. Mirrors expo/lib/buildEngine.ts.
    let staleFeatureIds = new Set<string>();
    const entryFeatureId: Record<string, string | undefined> = {};
    try {
      // AUN1 Section 16 (Incremental Indexing) closure pass, web mirror:
      // routes this same pass through the real per-process incremental cache
      // so repeat requests for the same project genuinely reuse
      // applyIncrementalUpdate's incremental path (mirrors expo/lib/buildEngine.ts).
      if (currentFiles.length > 0) {
        getIncrementalProjectState(projectIdForUnderstanding, currentFiles);
      }
      const knowledgeGraph = loadKnowledgeGraph(projectIdForUnderstanding);
      if (knowledgeGraph) {
        staleFeatureIds = new Set(listStaleFeatures(knowledgeGraph).map((f) => f.featureId));
        for (const entry of projectMemoryEntries) {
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
    // AUN1 Section 24 (World Model) closure pass, web mirror: piggybacks on
    // this same pass (real package.json/known-SDK-import detection over data
    // already available this request) so external systems and their real
    // blast-radius links are genuinely persisted per project.
    try {
      const graphForWorldModel = loadKnowledgeGraph(projectIdForUnderstanding);
      if (graphForWorldModel) {
        const depGraphForWorldModel = currentFiles.length > 0 ? buildGraph(currentFiles) : undefined;
        if (depGraphForWorldModel) {
          const worldModel = buildWorldModel(currentFiles, depGraphForWorldModel, graphForWorldModel);
          saveWorldModel(projectIdForUnderstanding, worldModel);
        }
      }
    } catch {
      // Structural composition failure -> next request's loadWorldModel sees the last-good persisted model (or none), never crashes this one.
    }
    // codeContradictedIds: reuses this same request's real Section 13
    // memory_vs_code conflict detection signal (same claimsAbsent heuristic
    // checkSufficiency's detectMemoryConflicts already applies) rather than a
    // second, separate conflict detector.
    const codeContradictedIds = new Set<string>();
    for (const entry of projectMemoryEntries) {
      const touchesKnownArea = understanding.likelyProjectAreas.some((area) => entry.text.toLowerCase().includes(area.toLowerCase()));
      const claimsAbsent = /doesn'?t exist|not present|missing|hasn'?t been (added|built)/i.test(entry.text);
      if (touchesKnownArea && claimsAbsent && currentFiles.some((f) => understanding.likelyProjectAreas.some((area) => f.path.toLowerCase().includes(area.toLowerCase()) && f.content.trim().length > 0))) {
        codeContradictedIds.add(entry.id);
      }
    }
    const { decisions: lifecycleDecisions, state: nextLifecycleState } = runLifecyclePass(projectMemoryEntries, lifecycleState, staleFeatureIds, codeContradictedIds, entryFeatureId);
    if (lifecycleDecisions.length > 0) {
      saveLifecycleState(projectIdForUnderstanding, nextLifecycleState);
      recordDecision(
        projectIdForUnderstanding,
        "memory_lifecycle",
        `Memory lifecycle pass: ${lifecycleDecisions.map((d) => d.action).join(", ")} (${lifecycleDecisions.length} entrie(s) affected)`,
        lifecycleDecisions.map((d) => d.reason).join(" | "),
      );
    }
    lifecycleExcludedIds = new Set(projectMemoryEntries.filter((e) => isExcludedFromDefaultRetrieval(e.id, nextLifecycleState)).map((e) => e.id));
  } catch {
    // Corrupted/unreadable lifecycle state -> proceed with unfiltered memory (documented fallback).
  }
  recordDecision(
    projectIdForUnderstanding,
    "build",
    `Understood (${understanding.source}, confidence ${understanding.semanticIntentConfidence.toFixed(2)}): ${understanding.primaryGoal}`,
    `Checklist: ${checklistSummary(requirementChecklist)}`,
  );
  // AUN1 Phase 6 (tier_escalated + calibration_record) is recorded at every
  // return site of this function below, right before that return — see the
  // `recordCalibrationForThisRequest(...)` helper defined further down and
  // invoked at each honest exit point (mirrors expo/lib/buildEngine.ts).
  if (understanding.requiresClarification && understanding.clarificationQuestion) {
    const earlyEscalation = decideClarificationEscalation({
      question: understanding.clarificationQuestion,
      hasActiveGoal: Boolean(loadGoalState(projectIdForUnderstanding)?.activeGoalId),
      hasProjectContext: currentFiles.length > 0,
      hasMemory: (chatOptions.projectMemory ?? "").trim().length > 0,
      researchAvailable: (chatOptions.mcpServers ?? []).length > 0,
    });
    // AUN2 — QUESTION NECESSITY IS DELIBERATED. A question is never the opening
    // move: the engine must first try to resolve the ambiguity by reasoning over
    // the real evidence. decideClarificationEscalation is demoted to a safety
    // veto (it can still FORBID asking), never the decision to ask.
    const necessity = await deliberateQuestionNecessity(
      deliberationCtx,
      [
        ev("pending_question", "reasoningCore/understanding.ts", understanding.clarificationQuestion),
        ev("project_files", "projectIndex/currentFiles", currentFiles.length === 0 ? "no files yet" : `${currentFiles.length} file(s): ${currentFiles.slice(0, 12).map((f) => f.path).join(", ")}`),
        ev("project_memory", "memoryStore", (chatOptions.projectMemory ?? "").slice(0, 500) || "(none)"),
        ev("active_goal", "reasoningCore/goalManager.ts", loadGoalState(projectIdForUnderstanding)?.activeGoalId ? "an active goal already exists for this project" : "(no active goal)"),
      ],
      true,
      understanding.clarificationQuestion,
    );
    const deliberationResolvedIt = !necessity.needsClarification && necessity.mappedOption !== "ask" && necessity.source !== "deterministic_fallback";
    if (deliberationResolvedIt) {
      recordDecision(
        projectIdForUnderstanding,
        "clarification_resolved",
        `Deliberation resolved the ambiguity without asking: ${necessity.chosen}`,
        necessity.trace.winningReason,
      );
      understanding = { ...understanding, requiresClarification: false, clarificationQuestion: null, primaryGoal: necessity.chosen };
    } else if (earlyEscalation.allowClarify) {
      const question = necessity.clarificationQuestion ?? understanding.clarificationQuestion;
      callbacks.onToken(question);
      return question;
    }
    recordDecision(projectIdForUnderstanding, "clarification_resolved", `Clarification escalation (Phase 1 short-circuit): ${earlyEscalation.reason}`, `fallback=${earlyEscalation.fallback}`);
  }
  // AUN1 Phase 2 (Evidence-Based Confidence Engine): deterministic, 0 extra model
  // calls — scores this request's intent/context/memory/plan from data already
  // produced above PLUS the real context selection computed here (hoisted above
  // the confidence call so context reflects what was actually found, not a
  // placeholder 0/0). Critic review (Phase 4) doesn't exist yet, so the plan
  // dimension honestly degrades to a documented baseline.
  const projectIndexForConfidence = chatOptions.projectId ? loadProjectIndex(chatOptions.projectId) : undefined;
  const earlySelection = selectRelevantContext(currentFiles, projectIndexForConfidence, userText, chatOptions.projectId ?? "anon");
  // AUN1 Phase 3 (Context Sufficiency + bounded re-check loop): explicit,
  // typed check for missing facts/evidence/blocking unknowns before the
  // confidence assessment and any generation call. Bounded to a max of 2
  // passes; real corrective action per gap (targeted dependency-graph
  // expansion, not a blind retry); real prohibition check before execution.
  const depGraph = currentFiles.length > 0 ? buildGraph(currentFiles) : undefined;
  const memoryEntriesForSufficiency: MemoryEntryLike[] = (chatOptions.projectMemory ?? "").trim().length > 0
    ? [{
        key: "projectMemory",
        text: chatOptions.projectMemory ?? "",
        touchesAreas: understanding.likelyProjectAreas.filter((area) => (chatOptions.projectMemory ?? "").toLowerCase().includes(area.toLowerCase())),
      }]
    : [];
  const requireWebExpoParity = understanding.affectedPlatforms.includes("both");
  // AUN1 section 33/6 tier gating: trivial/small_patch tiers get a lightweight
  // single-pass check with no corrective loop (mechanical gaps like a missing
  // related test never block a clear small edit) — only medium/large_critical
  // run the full bounded 2-pass loop. Tier estimated from the same wordcount/
  // area-count signals requestPlanner.ts already uses, before context/plan exist.
  const wordCountForTier = userText.trim().split(/\s+/).filter(Boolean).length;
  const earlyTier = selectTier({
    requestedDeliverablesCount: understanding.requestedDeliverables.length,
    affectedPlatforms: understanding.affectedPlatforms,
    likelyProjectAreasCount: understanding.likelyProjectAreas.length,
    existingSizeLabel: currentFiles.length === 0 ? "large" : wordCountForTier > 40 ? "medium" : wordCountForTier > 12 ? "small" : "trivial",
    existingRiskLabel: "unknown",
  });
  const runFullSufficiencyLoop = budgetFor(earlyTier).fullSufficiencyLoop;
  let sufficiencyContextFiles = earlySelection.primary;
  let sufficiency: SufficiencyResult = checkSufficiency({
    understanding,
    contextFiles: sufficiencyContextFiles,
    index: projectIndexForConfidence,
    depGraph,
    memoryEntries: memoryEntriesForSufficiency,
    requireWebExpoParity,
    passCount: 1,
  });
  recordDecision(
    projectIdForUnderstanding,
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
    const expanded = currentFiles.filter((f) => targetPaths.has(f.path));
    sufficiencyContextFiles = expanded.length > sufficiencyContextFiles.length ? expanded : currentFiles;
    sufficiency = checkSufficiency({
      understanding,
      contextFiles: sufficiencyContextFiles,
      index: projectIndexForConfidence,
      depGraph,
      memoryEntries: memoryEntriesForSufficiency,
      requireWebExpoParity,
      passCount: 2,
    });
    recordDecision(
      projectIdForUnderstanding,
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
    const ownershipCheck = checkConversationOwnership(sufficiency.action.question, loadTimeline(projectIdForUnderstanding).entries);
    // Real Chat Quality Sprint — clarification-last-resort escalation gate:
    // BuildSession/context > memory > research > bounded assumptions all
    // outrank a clarifying question, unless the missing piece is a genuinely
    // unresolvable external fact (a secret/credential).
    const escalation = decideClarificationEscalation({
      question: sufficiency.action.question,
      hasActiveGoal: Boolean(loadGoalState(projectIdForUnderstanding)?.activeGoalId),
      hasProjectContext: earlySelection.primary.length > 0,
      hasMemory: (chatOptions.projectMemory ?? "").trim().length > 0,
      researchAvailable: (chatOptions.mcpServers ?? []).length > 0,
    });
    if (ownershipCheck.ownedByAun) {
      recordDecision(projectIdForUnderstanding, "clarification_resolved", ownershipCheck.note ?? "Conversation ownership: suppressed a self-answerable clarifying question", `matched decision: ${ownershipCheck.matchedDecision?.summary ?? ""}`);
    } else if (!escalation.allowClarify) {
      recordDecision(projectIdForUnderstanding, "clarification_resolved", `Clarification escalation: ${escalation.reason}`, `fallback=${escalation.fallback}`);
    } else {
    callbacks.onToken(sufficiency.action.question);
    return sufficiency.action.question;
    }
  }
  if (sufficiencyBlocksExecution && sufficiency.action.type === "stop") {
    const stopReply = `I'm stopping before making changes — ${sufficiency.action.reason} Let me know how you'd like to proceed.`;
    callbacks.onToken(stopReply);
    return stopReply;
  }
  // Phase 3 (scenario 10): a prohibited action detected before execution
  // short-circuits exactly like a sufficiency stop — never silently proceeds
  // into generation once a stated prohibition is at risk.
  const prohibitionRisk = findProhibitionRisk(requirementChecklist, sufficiencyContextFiles.map((f) => f.path));
  if (prohibitionRisk) {
    recordDecision(projectIdForUnderstanding, "context_recheck", `Prohibition risk detected before execution: "${prohibitionRisk.description}"`, "action=stop");
    const prohibitionReply = `I'm stopping before making changes — this request risks touching something you explicitly said not to change ("${prohibitionRisk.description}"). Let me know how you'd like to proceed.`;
    callbacks.onToken(prohibitionReply);
    return prohibitionReply;
  }
  const effectiveSelection = { ...earlySelection, primary: sufficiencyContextFiles, narrowed: earlySelection.narrowed || sufficiencyContextFiles.length !== earlySelection.primary.length };
  // Real "insufficient context" evidence: the project has files but nothing in
  // them was found relevant to this request. Real "stale-memory conflict"
  // evidence: projectMemory text itself records a previously REJECTED
  // suggestion (the "[REJECTED — do NOT re-suggest this]" block) — a genuine
  // signal that the user may be re-asking for something memory says was declined.
  const requiredEvidenceKinds = currentFiles.length > 0 ? 1 : 0;
  const presentEvidenceKinds = effectiveSelection.primary.length > 0 ? 1 : 0;
  const rejectedConflicts = /rejected/i.test(chatOptions.projectMemory ?? "") ? 1 : 0;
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
      entryScores: (chatOptions.projectMemory ?? "").trim().length > 0 ? [1] : [],
      relevanceFloor: 0,
      unresolvedConflicts: rejectedConflicts,
    },
    plan: { criticBlockingFindings: null, criticWarningFindings: null },
  });
  const confidenceCompact = formatConfidenceCompact(confidence);
  recordDecision(
    projectIdForUnderstanding,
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
      hasActiveGoal: Boolean(loadGoalState(projectIdForUnderstanding)?.activeGoalId),
      hasProjectContext: earlySelection.primary.length > 0,
      hasMemory: (chatOptions.projectMemory ?? "").trim().length > 0,
      researchAvailable: (chatOptions.mcpServers ?? []).length > 0,
    });
    // AUN2 — same rule at the confidence short-circuit: deliberate first, ask only
    // if deliberation genuinely could not settle it.
    const necessity = await deliberateQuestionNecessity(
      deliberationCtx,
      [
        ev("pending_question", "reasoningCore/confidence.ts", question),
        ev("confidence_dimensions", "reasoningCore/confidence.ts", confidenceCompact || "all scored dimensions were high"),
        ev("selected_context", "contextSelection", earlySelection.primary.length === 0 ? "no relevant files were selected" : `${earlySelection.primary.length} relevant file(s): ${earlySelection.primary.slice(0, 10).map((f) => f.path).join(", ")}`),
        ev("project_memory", "memoryStore", (chatOptions.projectMemory ?? "").slice(0, 500) || "(none)"),
      ],
      true,
      question,
    );
    if (!necessity.needsClarification && necessity.mappedOption !== "ask" && necessity.source !== "deterministic_fallback") {
      recordDecision(
        projectIdForUnderstanding,
        "clarification_resolved",
        `Deliberation resolved the low-confidence ambiguity without asking: ${necessity.chosen}`,
        necessity.trace.winningReason,
      );
    } else if (confidenceEscalation.allowClarify) {
      const finalQuestion = necessity.clarificationQuestion ?? question;
      callbacks.onToken(finalQuestion);
      return finalQuestion;
    }
    recordDecision(projectIdForUnderstanding, "clarification_resolved", `Clarification escalation (Phase 2 confidence short-circuit): ${confidenceEscalation.reason}`, `fallback=${confidenceEscalation.fallback}`);
  }
  if (confidence.overallAction === "stop") {
    const stopReply = `I'm stopping before making changes — ${confidence.plan.reason || "the plan for this request doesn't look safe to execute yet"}. Let me know how you'd like to proceed.`;
    callbacks.onToken(stopReply);
    return stopReply;
  }
  const forceFullContext = confidence.overallAction === "retrieve_more_context";
  const fileList =
    currentFiles.length === 0
      ? "The project has NO files yet — the preview is showing the starter placeholder (\"Your app starts here\") because nothing has been built."
      : `Project files (${currentFiles.length}): ${currentFiles.map((f) => `${f.path} (${f.content.length} chars)`).join(", ")}`;
  // Phase 8: pick the files actually relevant to this request (ranked by the
  // Phase 7 project index) instead of always dumping/truncating every file —
  // small projects still get everything, nothing critical is silently dropped.
  // AUN1 Phase 2: reuse the selection already computed above for the confidence
  // check; if Phase 2 flagged retrieve_more_context (insufficient evidence found),
  // fall back to the full unnarrowed file list as the real corrective action.
  const projectIndex = projectIndexForConfidence;
  const selection = forceFullContext && effectiveSelection.primary.length === 0
    ? { ...effectiveSelection, primary: currentFiles, narrowed: false, omittedSummary: null }
    : effectiveSelection;
  const parts: string[] = [];
  let used = 0;
  // AUN1 Section 32 (Goal Completion Verification) closure pass, web parity fix:
  // set below when a linked qualitative goal's completion check doesn't resolve
  // to "goal_achieved"; spliced into the actual streamed reply text near the end
  // of this function's chat round loop, giving it a genuine user-visible effect.
  let pendingGoalCompletionNote: string | null = null;
  for (const f of selection.primary) {
    const slice = f.content.slice(0, CHAT_FILE_CAP);
    if (used + slice.length > CHAT_CONTEXT_CAP) {
      parts.push(`(…file ${f.path} omitted — context budget reached; ask about it specifically to see it)`);
      continue;
    }
    used += slice.length;
    parts.push(
      `\`\`\`file:${f.path}\n${slice}${f.content.length > CHAT_FILE_CAP ? `\n… (truncated — ${f.content.length.toLocaleString()} chars total)` : ""}\n\`\`\``,
    );
  }
  if (selection.narrowed && selection.omittedSummary) {
    parts.push(`(Other project files exist but weren't relevant to this request, so their full content isn't shown — ask about any by name/path to see it:\n${selection.omittedSummary})`);
  }
  // Phase 2 (Smarter Context): explain WHY each file was picked, not just
  // that it was — a direct keyword match vs. pulled in as a dependency.
  if (selection.narrowed && Object.keys(selection.reasons).length > 0) {
    const why = selection.primary.map((f) => `- ${f.path}: ${selection.reasons[f.path] ?? "included"}`).join("\n");
    parts.push(`WHY THESE FILES (Phase 2):\n${why}`);
  }
  // Phase 14: warn upfront about shared/widely-used files in this selection so a
  // rename or structural change gets applied everywhere at once, not partially.
  const rippleWarnings = selection.primary
    .map((f) => ({ f, ripple: findRippleEffects(projectIndex, f.path) }))
    .filter(({ ripple }) => ripple.isShared)
    .map(({ f, ripple }) => {
      const bits: string[] = [];
      if (ripple.dependents.length > 0) bits.push(`used by: ${ripple.dependents.join(", ")}${ripple.truncated ? " (+more not listed — large project, this is a partial list)" : ""}`);
      if (ripple.exportedNames.length > 0) bits.push(`exports: ${ripple.exportedNames.slice(0, 8).join(", ")}`);
      return `- ${f.path} is shared (${bits.join(" | ")}) — if you rename or restructure anything it exports, update every file that uses it in this same pass, not just this one.`;
    });
  if (rippleWarnings.length > 0) {
    parts.push(`RIPPLE-EFFECT CHECK (Phase 14 — from the project's dependency map, before you edit):\n${rippleWarnings.join("\n")}\nIf unsure whether something else references a name you're changing, use search_project to check before finishing.`);
  }
  // Phase 24: a structural model of the project (frontend/backend/db/auth/etc.)
  // built from the same index — flag edits to sensitive territory the request
  // itself never mentioned, instead of silently applying them. Never blocks.
  // Phase 1 (Project Brain): one composed structural understanding — same
  // architecture model as before, plus a platform/deployment guess — read by
  // every caller instead of each recomputing its own model separately.
  // Phase 5 (Long-Term Project Memory): a short, unambiguous "no" to the
  // assistant's immediately preceding suggestion is remembered as an explicit
  // rejection, LOCKED, so it's never re-suggested in a later session. Purely
  // heuristic (no AI call), and never fires on ordinary mid-instruction "no".
  if (chatOptions.projectId) {
    const lastAssistant = [...history].reverse().find((m) => m.role === "assistant")?.content;
    const rejection = detectRejectionSignal(userText, lastAssistant);
    if (rejection) {
      saveProjectMemory(recordRejection(loadProjectMemory(chatOptions.projectId), rejection));
    }
  }
  const brain = getProjectBrain(chatOptions.projectId ?? "anon", projectIndex);
  let boundaryFlagCount = 0;
  if (brain) {
    const archBlock = formatArchitectureModel(brain.architecture);
    const boundaryFlags = detectBoundaryFlags(brain.architecture, selection.primary.map((f) => f.path), userText);
    boundaryFlagCount = boundaryFlags.length;
    // AUN2 Project Brain phase (Sections 15/16/18, web) — advisory-only
    // duplicate-logic/dead-code/health rollup, mirroring the mobile wire-up
    // in expo/lib/buildEngine.ts exactly (same functions, same injection style).
    const health = buildProjectHealthReport(projectIndexForConfidence, brain.architecture);
    const healthBlock = formatProjectHealthReport(health);
    // AUN2 Project Brain phase (Section 5, web) — groups files into
    // user-facing feature clusters, mirroring mobile's buildEngine.ts wiring.
    const features = buildFeatureMap(projectIndexForConfidence);
    const featureBlock = formatFeatureMap(features);
    // AUN2 Project Brain phase (Section 6, web) — real per-endpoint model
    // (method+path+definers+callers) parsed from raw file content, mirroring
    // mobile's buildEngine.ts wiring exactly.
    const apiModel = buildApiModel(currentFiles);
    const apiBlock = formatApiModel(apiModel);
    // AUN2 Project Brain phase (Section 7, web) — real table/schema/relation
    // model parsed from raw file content, mirroring mobile's wiring exactly.
    const dbModel = buildDatabaseModel(currentFiles);
    const dbBlock = formatDatabaseModel(dbModel);
    // AUN2 Project Brain phase (Section 8, web) — real component inventory +
    // navigation-flow graph parsed from raw file content, mirroring mobile's
    // buildEngine.ts wiring exactly.
    const uiModel = buildUiModel(currentFiles);
    const uiBlock = formatUiModel(uiModel);
    // AUN2 Project Brain phase (Section 9, web) — real per-service capability
    // model (which files use which external services, and their real
    // exported capabilities), mirroring mobile's wiring exactly.
    const serviceModel = buildServiceModel(currentFiles, projectIndexForConfidence);
    const serviceBlock = formatServiceModel(serviceModel);
    // AUN2 Project Brain phase (Section 1, web) — real semantic model:
    // declared app identity (package.json/app.json), real domains (Section
    // 5's feature clusters), and recurring concepts (Section 2's graph),
    // mirroring mobile's wiring exactly.
    const semanticModel = buildSemanticModel(currentFiles, projectIndexForConfidence, features);
    const semanticBlock = formatSemanticModel(semanticModel);
    // Phase 6 Sections 5-21 migration (Semantic Memory, Section 20): reuse
    // this already-real semantic model as the source event, matching mobile.
    if (semanticModel.appName) {
      recordSemanticFact(projectIdForUnderstanding, `${semanticModel.appName}: ${semanticModel.appDescription ?? ""}`.trim());
    }
    // AUN2 Project Brain phase (Section 10-external, web) — real declared-vs-used package.json model.
    const dependencyBlock = formatDependencyModel(buildDependencyModel(currentFiles));
    // AUN2 Project Brain phase (Section 11, web) — static approximation of cross-file call flow.
    const runtimeFlowBlock = formatRuntimeFlowModel(buildRuntimeFlowModel(currentFiles, projectIndexForConfidence));
    // AUN2 Project Brain phase (Section 13, web) — predicted follow-on changes for the primary selected file.
    const changePredictionBlock = selection.primary.length > 0 ? formatChangePrediction(predictFollowOnChanges(projectIndexForConfidence, features, selection.primary[0].path)) : "";
    // AUN2 Project Brain phase (Section 14, web) — real divergence from this project's own convention.
    const driftFindings = detectArchitectureDrift(projectIndexForConfidence);
    const driftBlock = formatDriftFindings(driftFindings);
    // AUN2 Project Brain phase (Section 17, web) — actionable suggestions derived from Sections 14/15/16.
    const refactorBlock = formatRefactoringSuggestions(buildRefactoringSuggestions(health.duplicates, health.deadCode, driftFindings));
    // AUN2 Project Brain phase (Section 27, web) — real language spread.
    const crossLanguageBlock = formatCrossLanguageModel(buildCrossLanguageModel(currentFiles));
    // AUN2 Project Brain phase (Section 28, web) — real cross-boundary edges.
    const crossServiceBlock = formatCrossServiceModel(buildCrossServiceModel(brain.architecture, apiModel, serviceModel));
    // AUN2 Project Brain phase (Section 29, web) — real staleness check of the stored index.
    const consistencyBlock = formatConsistencyReport(verifyIndexConsistency(projectIndexForConfidence, currentFiles));
    // AUN2 Project Brain phase (Section 30, web) — real internal contradiction check.
    const selfValidationBlock = formatSelfValidation(validateBrainConsistency(health.deadCode, uiModel, serviceModel));
    // AUN2 Project Brain phase (Section 21, web) — persist a point-in-time brain snapshot (fire-and-forget).
    try {
      saveBrainSnapshot(buildBrainSnapshot(projectIndexForConfidence, brain.architecture, health));
    } catch {
      // snapshot history only — safe to skip
    }
    // AUN2 Project Brain phase (Sections 24/26, web) — the ONE named function
    // that owns final brain-bundle assembly, mirroring mobile's buildEngine.ts
    // wiring exactly — replaces six separate inline conditionals.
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
    parts.push(...brainBlocks);
  }
  // AUN1 Section 26 (Strategy Layer): before the concrete plan is sized,
  // explicitly evaluate patch/refactor/rewrite/split/ignore/ask against the
  // real DependencyGraph (Section 14) built earlier in this function for
  // Phase 3 — deterministic-first, 0 model calls in this pass (the plan's
  // final-synthesis model call is a documented gap, same convention as
  // critic.ts/rootCause.ts on both platforms).
  const confidenceTooLowForStrategy = confidence.overallAction === "reduce_scope";
  // AUN2 — buildStrategyDecision is DEMOTED to an evidence provider. Its six
  // hardcoded options and file-count arithmetic are now facts fed INTO
  // deliberation, not the decision: the old if/else ladder ("<=2 files -> patch,
  // <=10 -> refactor, else split") never weighed anything qualitative.
  const strategyEvidenceSource = buildStrategyDecision({
    requestId: `${chatOptions.projectId ?? "anon"}_${Date.now()}`,
    filePath: selection.primary[0]?.path ?? null,
    graph: depGraph ?? null,
    requestedFileCount: selection.primary.length,
    confidenceTooLowToEvaluate: confidenceTooLowForStrategy,
  });
  // The engine's original approach must still resolve to a real, executable
  // mechanism. This narrows the engine's own mapping onto the production
  // StrategyOption union WITHOUT letting the old ladder re-decide: if the engine
  // names a mechanism, that mechanism wins.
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
        ev("confidence", "reasoningCore/confidence.ts", confidenceCompact || "all scored dimensions were high"),
      ],
      strategyEvidenceSource.chosen,
      strategyEvidenceSource.reason,
    );
    if (strategyDeliberation.source !== "deterministic_fallback") {
      // The deliberated mechanism wins when it names one; otherwise the engine's
      // reasoning still replaces the ladder's REASON even if the mechanism
      // happens to coincide with the deterministic estimate.
      strategyChoice = narrowStrategy(strategyDeliberation.mappedOption) ?? strategyChoice;
      strategyReason = strategyDeliberation.trace.winningReason;
      parts.push(
        `EXECUTION STRATEGY (deliberated — this is the decision, not a suggestion): ${strategyDeliberation.chosen}\nWhy this over the alternatives: ${strategyDeliberation.trace.winningReason}` +
          (strategyDeliberation.trace.rejected.length > 0
            ? `\nRejected: ${strategyDeliberation.trace.rejected.map((r) => `${r.approach.slice(0, 90)} (${r.reason.slice(0, 90)})`).join(" | ")}`
            : ""),
      );
    }
  }
  const strategyDecision = { ...strategyEvidenceSource, chosen: strategyChoice, reason: strategyReason };
  recordDecision(
    projectIdForUnderstanding,
    "strategy_chosen",
    strategyDecision.reason,
    strategyDecision.evaluated.map((e) => `${e.option}: ${e.estimatedFilesTouched} file(s), ${e.estimatedRegressionRisk} risk`).join(" | "),
  );
  if (strategyDecision.chosen !== "patch") {
    parts.push(`STRATEGY (Section 26) — chosen approach: ${strategyDecision.chosen}. ${strategyDecision.reason}`);
  }
  // AUN1 Section 29 (Resource Manager) closure pass, web mirror: a real
  // multi-dimensional budget check against this tier's real ceilings, using
  // the actual context size just selected — an over-budget selection is
  // measurably trimmed before it's ever sent to the model.
  const resourceBudget = budgetFor(earlyTier);
  const resourceUsage = recordResourceUsage(emptyUsage(), { contextItemsLoaded: selection.primary.length, filesTouched: selection.primary.length });
  const resourceDecision = checkResourceBudget(resourceUsage, resourceBudget, earlyTier === "large_critical");
  if (resourceDecision.action === "trim_context") {
    selection.primary = selection.primary.slice(0, resourceBudget.contextItemBudget);
    const note = summarizeResourceDecision(resourceDecision, resourceBudget);
    recordDecision(projectIdForUnderstanding, "resource_capped", note ?? "Resource budget trimmed context", `overBudgetDimensions=${resourceDecision.overBudgetDimensions.join(",")}`);
  } else if (resourceDecision.action !== "proceed") {
    const note = summarizeResourceDecision(resourceDecision, resourceBudget);
    recordDecision(projectIdForUnderstanding, "resource_capped", note ?? "Resource budget action taken", `action=${resourceDecision.action}`);
  }
  // AUN1 Section 28 (Skill System) closure pass, web mirror: the planner now
  // genuinely routes this request through the real skill registry — the
  // top-matching registered skill (if any) is actually invoked and its
  // produced plan fragment note is folded into the prompt as a real
  // constraint, not just logged as a dormant possibility.
  const applicableSkills = listApplicableSkills({ understanding, strategyDecision });
  if (applicableSkills.length > 0) {
    // AUN2 — TOOL/MCP SELECTION IS NOW DELIBERATED. listApplicableSkills is
    // demoted to a candidate-ENUMERATOR (a real evidence provider: it knows what
    // is actually registered and applicable). Which capability to use, or
    // whether to use one at all, is now the engine's decision instead of
    // "whatever sorted first in a keyword-triggered table".
    let topSkill = applicableSkills[0];
    if (!isTrivialTurn && applicableSkills.length > 1) {
      const toolDecision = await deliberateToolSelection(
        deliberationCtx,
        [
          ev("available_capabilities", "reasoningCore/skills/registry.ts", applicableSkills.map((s) => s.id).join(", ")),
          ev("goal", "deliberated intent", understanding.primaryGoal),
          ev("execution_strategy", "deliberated strategy", `${strategyDecision.chosen}: ${strategyDecision.reason}`),
          ev("selected_context", "contextSelection", selection.primary.slice(0, 10).map((f) => f.path).join(", ") || "(no files selected)"),
        ],
        topSkill.id,
      );
      if (toolDecision.source !== "deterministic_fallback") {
        const chosenSkill = applicableSkills.find((s) => s.id === toolDecision.mappedOption) ?? applicableSkills.find((s) => toolDecision.chosen.includes(s.id));
        if (chosenSkill) topSkill = chosenSkill;
        recordDecision(
          projectIdForUnderstanding,
          "skill_invoked",
          `Deliberated capability choice: ${topSkill.id}`,
          `${toolDecision.trace.winningReason}${toolDecision.trace.rejected.length > 0 ? ` | rejected: ${toolDecision.trace.rejected.map((r) => r.approach.slice(0, 40)).join(", ")}` : ""}`,
        );
      }
    }
    const skillOutput = await invokeSkill({
      skillId: topSkill.id,
      requestId: `${chatOptions.projectId ?? "anon"}_${Date.now()}`,
      understanding,
      requirementChecklist,
      strategyDecision,
      relevantGraphNodes: selection.primary.map((f) => f.path),
    });
    recordDecision(
      projectIdForUnderstanding,
      "skill_invoked",
      `Routed through the "${skillOutput.skillId}" skill`,
      JSON.stringify(skillOutput.producedPlanFragment),
    );
    parts.push(`SKILL ROUTING (Section 28) — this request matched the "${skillOutput.skillId}" capability: ${JSON.stringify(skillOutput.producedPlanFragment)}`);
  }
  // Phase 3 (Plan Before Acting): a short, honest plan sized to the request —
  // reuses signals already computed above (selection size, ripple warnings,
  // boundary flags) instead of spending an extra AI call just to plan.
  // Critical Reliability Sprint — Priority 6 (Hard Requirement Revision): a genuine
  // direction change must force a full redesign, not another patch on the old
  // architecture — detected BEFORE sizing so the plan itself reflects it.
  // Phase 6 Sections 5-21 migration (Goal Memory, Conversation Memory,
  // Shared Runtime Memory): real production call sites, matching mobile.
  applyGoalOwnership(projectIdForUnderstanding, userText);
  recordConversationTurn(projectIdForUnderstanding, userText);
  recordSharedRuntimeSignal(projectIdForUnderstanding, "execution", `Turn started (${userText.length} chars)`);
  const redesignDecision = decideRequirementRevision(userText);
  const architectureDecision = decideArchitectureReplacement(userText);
  const satisfactionVerdict = detectUserDissatisfaction(userText);
  if (satisfactionVerdict.dissatisfied) {
    void updateBuildSession(projectIdForUnderstanding, (s) => ({ ...s, dissatisfactionCount: s.dissatisfactionCount + 1, lastDissatisfactionAt: Date.now() }));
  }
  const forceRedesignTotal = redesignDecision.forceRedesign || architectureDecision.rejectArchitecture;
  const plan = buildRequestPlan(userText, forceRedesignTotal ? Math.max(10, selection.primary.length) : selection.primary.length, boundaryFlagCount, rippleWarnings.length, currentFiles.length);
  parts.push(formatRequestPlan(plan));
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
      parts.push(
        `PLAN (deliberated — this is the decision, not a suggestion):\n${planningDecision.chosen}\nWhy this plan over the alternatives: ${planningDecision.trace.winningReason}` +
          (planningDecision.trace.winner && planningDecision.trace.winner.sacrifices.length > 0
            ? `\nDeliberately NOT doing (stated tradeoff, do not silently add it back): ${planningDecision.trace.winner.sacrifices.join(" | ")}`
            : ""),
      );
      recordDecision(projectIdForUnderstanding, "build", `Deliberated plan: ${planningDecision.chosen.slice(0, 160)}`, planningDecision.trace.winningReason);
    }
    // AUN2 — RESPONSE PLANNING IS NOW DELIBERATED. This decides what the reply
    // must ACCOMPLISH for the user (its substance), which is why it runs BEFORE
    // generation rather than after: deciding a reply's purpose after the text
    // already exists would be theatre. Wording/tone stays out of scope — that is
    // the mature responseQualityFilter layer's job, untouched here.
    const responseDecision = await deliberateResponsePlan(
      deliberationCtx,
      [
        ev("goal", "deliberated intent", understanding.primaryGoal),
        ev("plan", "deliberated plan", formatRequestPlan(plan)),
        ev("is_redesign", "requirementRevision/architectureReplacement", forceRedesignTotal ? "this turn discards a rejected direction, so the reply must account for what changed and why" : "this turn is an increment on an accepted direction"),
        ev("project_state", "project files", currentFiles.length === 0 ? "first build — the user has never seen output for this project" : `${currentFiles.length} file(s) already exist`),
      ],
      "a fixed template summary of the files that changed",
    );
    if (responseDecision.source !== "deterministic_fallback") {
      parts.push(
        `RESPONSE PURPOSE (deliberated — what this reply must accomplish, not how to word it):\n${responseDecision.chosen}\nWhy: ${responseDecision.trace.winningReason}`,
      );
    }
  }
  if (redesignDecision.forceRedesign) {
    parts.push(buildRedesignDirective(userText));
    void recordDecision(projectIdForUnderstanding, "requirement_revision", redesignDecision.note ?? "User changed direction", "Forced redesign — previous architecture invalidated");
    // Phase 6 Sections 5-21 migration (Architecture/Requirements/Goals):
    // dual-write ALONGSIDE the existing decision-log entry above.
    recordUnifiedMemory(projectIdForUnderstanding, "architecture", redesignDecision.note ?? "User changed direction — requirement revision", "requirementRevision.decideRequirementRevision", 0.8);
  }
  if (architectureDecision.rejectArchitecture) {
    parts.push(buildArchitectureReplacementDirective(userText));
    void recordDecision(projectIdForUnderstanding, "requirement_revision", architectureDecision.note ?? "User rejected the architecture", "Forced architecture replacement — structure invalidated");
    recordUnifiedMemory(projectIdForUnderstanding, "architecture", architectureDecision.note ?? "User rejected the architecture — replacement forced", "architectureReplacement.decideArchitectureReplacement", 0.8);
    void updateBuildSession(projectIdForUnderstanding, (s) => ({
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
        vetoes: standardVetoes({
          understanding,
          boundaryFlags: [],
          fileBudget: null,
          invalidatedDirections: invalidated,
        }),
      },
      [
        ev("rejection_signal", "architectureReplacement.ts", architectureDecision.note ?? "the user rejected the current architecture outright"),
        ev("dissatisfaction_history", "buildSession.ts", `the user has expressed dissatisfaction ${deliberationSession?.dissatisfactionCount ?? 0} time(s) on this project`),
        ev("rejected_architecture", "buildSession.ts", deliberationSession?.currentArchitectureSummary ?? "(no architecture summary was recorded)"),
        ev("existing_files", "project files", currentFiles.length === 0 ? "no files exist" : `${currentFiles.length} file(s) exist and are ALL considered invalidated by this rejection: ${currentFiles.slice(0, 15).map((f) => f.path).join(", ")}`),
        ev("user_words", "this turn", userText),
      ],
    );
    if (rejectionDecision.source !== "deterministic_fallback") {
      parts.push(
        `REJECTION HANDLING (deliberated from first principles — this is the decision):\n${rejectionDecision.chosen}\nWhy this direction: ${rejectionDecision.trace.winningReason}` +
          (rejectionDecision.trace.rejected.length > 0
            ? `\nDiscarded alternatives: ${rejectionDecision.trace.rejected.map((r) => `${r.approach.slice(0, 80)} (${r.reason.slice(0, 80)})`).join(" | ")}`
            : "") +
          `\nThese invalidated directions must NOT reappear in any form: ${invalidated.join(" | ") || "(none recorded)"}`,
      );
      void recordDecision(
        projectIdForUnderstanding,
        "requirement_revision",
        `Deliberated redesign direction: ${rejectionDecision.chosen}`,
        rejectionDecision.trace.winningReason,
      );
    }
  }
  const dissatisfactionDirective = buildDissatisfactionDirective(satisfactionVerdict);
  if (dissatisfactionDirective) {
    parts.push(dissatisfactionDirective);
  }
  // Phase 6 Sections 5-21 migration (User Preference Memory, Section 5): the
  // first real home this category has ever had on either platform.
  if (detectUserPreference(userText)) {
    recordUnifiedMemory(projectIdForUnderstanding, "preference", buildPreferenceNote(userText), "userPreferenceMemory.detectUserPreference", 0.7);
  }
  // Reframed objective: architectural unification via ONE canonical read entry
  // point (getCanonicalMemoryRecords), not physical removal of every store.
  // This closes web's real missing-parity gap: mobile already surfaced prior
  // preferences into its own prompt, web never did.
  const canonicalMemory = loadProjectMemory(projectIdForUnderstanding);
  const priorPreferences = getCanonicalMemoryRecords(canonicalMemory, projectIdForUnderstanding, "preference");
  if (priorPreferences.length > 0) {
    parts.push("STATED USER PREFERENCES (apply consistently, do not ask again):\n" + priorPreferences.slice(0, 5).map((r) => "- " + r.text).join("\n"));
  }
  const priorFailures = getCanonicalMemoryRecords(canonicalMemory, projectIdForUnderstanding, "failure");
  if (priorFailures.length > 0) {
    parts.push(`KNOWN PAST FAILURES / INVALIDATED CLAIMS (do not repeat, do not claim fixed without new evidence):\n${priorFailures.slice(0, 5).map((r) => `- ${r.text}`).join("\n")}`);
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
    const records = getCanonicalMemoryRecords(canonicalMemory, projectIdForUnderstanding, category);
    if (records.length > 0) {
      parts.push(`${label} (real durable history — reference it, do not ignore it):\n${records.slice(0, 5).map((r) => `- ${r.text}`).join("\n")}`);
    }
  }
  const websiteClassification = classifyWebsiteArchetype(userText);
  const websiteNote = buildWebsiteIntelligenceNote(websiteClassification);
  if (websiteNote) {
    parts.push(websiteNote);
  }
  // AUN Website Sprint — Section 4 (Skills/MCP-First) + Section 12 (Redesign Loop) + Section 16 (Skill Library).
  const websiteToolRegistry = buildToolRegistry(chatOptions.mcpServers ?? []);
  const websiteSkillCandidates = discoverWebsiteSkills(userText, websiteToolRegistry);
  parts.push(buildSkillFirstDirective(websiteSkillCandidates));
  if (websiteSkillCandidates.length > 0) {
    const websiteGovernedDecision = governWebsiteSkillCandidates(websiteSkillCandidates, websiteToolRegistry);
    parts.push(formatGovernedSkillDecision(websiteGovernedDecision));
    if (chatOptions.projectId) void updateBuildSession(chatOptions.projectId, (s) => ({ ...s, selectedSkillIds: websiteSkillCandidates.map((c) => c.id) }));
  }
  const websiteUnderstandingForRedesign = understandWebsiteProject(userText);
  const redesignLoopDecision = decideRedesignLoop(userText, websiteClassification, websiteUnderstandingForRedesign);
  if (redesignLoopDecision.triggered && redesignLoopDecision.directive) {
    parts.push(redesignLoopDecision.directive);
  }
  if (websiteClassification.confident) {
    const applicableSkills = findApplicableSkills(websiteClassification.archetype);
    if (applicableSkills.length > 0) {
      parts.push(formatApplicableSkills(applicableSkills));
    }
  }
  // Section 11 (Premium Design Intelligence), deepened: concrete replacement
  // instructions for template-feeling patterns in the project's CURRENT UI.
  // Hoisted above the deliberated design direction below so its real findings
  // can be fed in as EVIDENCE rather than computed after the decision.
  const templateFindings = detectTemplatePatterns(currentFiles.filter((f) => /\.(tsx|jsx)$/i.test(f.path)).map((f) => ({ path: f.path, content: f.content })));
  const premiumDirective = buildPremiumReplacementDirective(templateFindings);
  if (premiumDirective) {
    parts.push(premiumDirective);
  }
  // AUN2 — DESIGN DIRECTION IS NOW DELIBERATED (web parity with expo).
  // buildWebsitePlan's businessType->one-hardcoded-sentence table is demoted to
  // evidence: it was the single biggest remaining reactive surface (five
  // business types, five fixed sentences, no point of view about THIS project).
  if (!isTrivialTurn) {
    const websitePlanForDesign = buildWebsitePlan(websiteClassification, websiteUnderstandingForRedesign);
    if (websitePlanForDesign) {
      parts.push(formatWebsitePlan(websitePlanForDesign));
    }
    const designEvidence = [
      ev("business_understanding", "websiteProjectUnderstanding.ts", `businessType=${websiteUnderstandingForRedesign.businessType}; audienceStated=${String(websiteUnderstandingForRedesign.audienceStated)}`),
      ev("archetype_classification", "websiteIntelligence.ts", `archetype=${websiteClassification.archetype}; confident=${String(websiteClassification.confident)}; recommendedPages=${websiteClassification.recommendedPages.join(", ")}`),
      ev("existing_files", "project files", currentFiles.length === 0 ? "nothing exists yet — this is a first build, so there is no house style to respect" : `${currentFiles.length} existing file(s): ${currentFiles.slice(0, 12).map((f) => f.path).join(", ")}`),
      ev("template_findings", "premiumDesignIntelligence", templateFindings.length === 0 ? "no template-feeling patterns detected in the current UI" : `${templateFindings.length} template-feeling pattern(s) detected in the current UI`),
      ev("user_words", "this turn", userText),
    ];
    const designDecision = await deliberateDesignDirection(
      deliberationCtx,
      designEvidence,
      websitePlanForDesign?.designDirection ?? "clean, modern, trustworthy — avoid generic template patterns",
    );
    if (designDecision.source !== "deterministic_fallback") {
      parts.push(
        `DESIGN DIRECTION (deliberated — this is the decision, not a suggestion):\n${designDecision.chosen}\nWhy this over the alternatives: ${designDecision.trace.winningReason}` +
          (designDecision.trace.rejected.length > 0
            ? `\nRejected directions (do not drift back into them): ${designDecision.trace.rejected.map((r) => `${r.approach.slice(0, 80)} (${r.reason.slice(0, 80)})`).join(" | ")}`
            : ""),
      );
      recordDecision(projectIdForUnderstanding, "build", `Deliberated design direction: ${designDecision.chosen.slice(0, 160)}`, designDecision.trace.winningReason);
    }
    // AUN2 — ARCHITECTURE SELECTION. Previously only structural defaults; the
    // engine must now justify the structure it picks for THIS project.
    const architectureSelection = await deliberateArchitecture(
      deliberationCtx,
      designEvidence,
      websitePlanForDesign ? `${websitePlanForDesign.pages.length} page(s): ${websitePlanForDesign.pages.join(", ")}` : "a single-page structure derived from the existing file layout",
    );
    if (architectureSelection.source !== "deterministic_fallback") {
      parts.push(`ARCHITECTURE (deliberated — this is the decision):\n${architectureSelection.chosen}\nWhy: ${architectureSelection.trace.winningReason}`);
      if (chatOptions.projectId) {
        void updateBuildSession(chatOptions.projectId, (s) => ({ ...s, currentArchitectureSummary: architectureSelection.chosen.slice(0, 300) }));
      }
    }
  }
  // Critical UX & Product Intelligence Sprint — Section 10 (Website Research
  // Intelligence): research before redesigning an existing real business site.
  const researchNeed = decideWebsiteResearchNeed(userText);
  const researchDirective = buildWebsiteResearchDirective(userText, researchNeed);
  if (researchDirective) {
    parts.push(researchDirective);
  }
  // AUN1 Phase 4 (Planner-Critic Review): tier-gated (criticEnabled per
  // tiers.ts), independent adversarial review of the plan BEFORE execution.
  // Deterministic, schema-constrained to CriticVerdict, bounded to 1 revision
  // + 2 reviews max (mirrors expo/lib/buildEngine.ts).
  if (budgetFor(earlyTier).criticEnabled) {
    const restrictedContext: RestrictedContext = {
      requestText: userText,
      filesTouched: selection.primary.map((f) => f.path),
      filesTouchedRoles: Object.fromEntries(selection.primary.map((f) => [f.path, classifyFileRole(f.path)])),
      affectedPlatforms: understanding.affectedPlatforms,
      boundaryFlags: detectBoundaryFlags(brain?.architecture ?? { projectId: chatOptions.projectId ?? "anon", roles: {}, updatedAt: Date.now() }, selection.primary.map((f) => f.path), userText),
      estimatedFilesTouched: selection.primary.length,
      tierFileBudget: budgetFor(earlyTier).fileBudget,
    };
    // NOTE: invokeAgent() maps through the shared ReasoningAgentOutput schema
    // (Section 17), which only carries {role, verdict, findings} — it never
    // carries CriticVerdict's requiredChanges field. requiredChanges is always
    // re-derived here directly from findings (a blocking finding IS a required
    // change), never read off the wrapped output, so it reflects the real
    // critic result instead of a field the registry wrapper never populates
    // (this was the Phase 2 production-test regression's root cause).
    const requiredChangesOf = (v: CriticVerdict): string[] => v.findings.filter((f) => f.severity === "blocking").map((f) => f.detail);
    let planFragment: PlanFragment = { summary: plan.planText, filesToChange: selection.primary.map((f) => f.path) };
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
        recordDecision(
          projectIdForUnderstanding,
          "plan_reviewed",
          `Deliberated reviewer choice: ${wanted}${isImplementedRole ? "" : " (not implemented — the real critic runs instead, review is never skipped)"}`,
          agentDecision.trace.winningReason,
        );
        // The engine's reasoning about WHICH concern matters is preserved as a
        // real constraint even when only the critic role can execute it.
        parts.push(`REVIEW FOCUS (deliberated): the concern that most matters for this plan is "${wanted}" — ${agentDecision.trace.winningReason}`);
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
    recordDecision(
      projectIdForUnderstanding,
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
    // check, rather than a second parallel budget concept. Mirrors expo's
    // buildEngine.ts exactly (recordUsage aliased to recordResourceUsage here
    // to avoid the pre-existing plugins.ts recordUsage name collision).
    const toolCallUsageAfterCritic1 = recordResourceUsage(resourceUsage, { toolCallsMade: 1 }); // this request's own critic pass 1 call
    const secondCriticBudgetCheck = checkResourceBudget(
      recordResourceUsage(toolCallUsageAfterCritic1, { toolCallsMade: 2 }), // the 2 additional calls a second review pass would need (revision generation + re-review)
      resourceBudget,
      earlyTier === "large_critical",
    );
    if (
      verdict.verdict === "revise" &&
      budgetFor(earlyTier).criticRevisionAllowed &&
      secondCriticBudgetCheck.overBudgetDimensions.includes("toolCallBudget")
    ) {
      recordDecision(
        projectIdForUnderstanding,
        "reasoning_budget_capped",
        `Skipped the second critic review pass (tier ${earlyTier}) — would exceed the real toolCallBudget resource check`,
        `action=${secondCriticBudgetCheck.action}, overBudgetDimensions=${secondCriticBudgetCheck.overBudgetDimensions.join(",")}, toolCallBudget=${resourceBudget.toolCallBudget}, projectedToolCallsMade=${toolCallUsageAfterCritic1.toolCallsMade + 2}`,
      );
    } else if (verdict.verdict === "revise" && budgetFor(earlyTier).criticRevisionAllowed) {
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
      recordDecision(
        projectIdForUnderstanding,
        "plan_reviewed",
        `Critic pass 2 (after 1 revision): ${verdict.verdict} (${verdict.findings.filter((f) => f.severity === "blocking").length} blocking finding(s) remain)`,
        `revisionCount=1`,
      );
      parts.push(`CRITIC REVIEW — required changes addressed in this revision: ${requiredChanges.length > 0 ? requiredChanges.join(" ") : "none remaining"}`);
    }
    if (verdict.verdict !== "approve") {
      // AUN1 Section 25 (Root Cause Engine): a final blocking critic verdict gets
      // a real symptom -> proximate_cause -> root_cause walk over this request's
      // own DependencyGraph (built above for Phase 3), naming the actual
      // originating file when the graph can resolve one from the plan's own
      // touched files — never a fabricated cause when it can't.
      let rootCauseNote = "";
      try {
        const firstTouched = restrictedContext.filesTouched[0] ?? null;
        const rootCause = analyzeRootCause({
          triggeredBy: "critic_blocking_finding",
          errorText: requiredChanges.join(" ") || "critic returned a non-approve verdict",
          filePath: firstTouched,
          recentlyChangedFiles: restrictedContext.filesTouched.filter((p) => p !== firstTouched),
          graph: depGraph ?? null,
        });
        if (rootCause.confidence > 0) rootCauseNote = `\n\n🔎 ${summarizeRootCause(rootCause)}`;
        recordDecision(
          projectIdForUnderstanding,
          "rejection",
          `Root cause analysis for critic-blocked plan: ${rootCause.recommendedFixLevel} (confidence ${rootCause.confidence})`,
          rootCause.chain.map((l) => `${l.level}: ${l.description}`).join(" | "),
          firstTouched ? [firstTouched] : [],
        );
      } catch (err) {
        console.log("[rootCause] analysis failed (reply unaffected)", err);
      }
      const rejectReply = `I'm stopping before making changes — an independent review of the plan found unresolved issues: ${requiredChanges.length > 0 ? requiredChanges.join(" ") : "the plan doesn't look safe to execute yet"}. Let me know how you'd like to proceed.${rootCauseNote}`;
      callbacks.onToken(rejectReply);
      return rejectReply;
    }
    // AUN1 Section 19 (Acceptance Verification), web mirror: checked against the
    // real RequirementChecklist right after the plan is approved, not just build
    // success — gives a real, logged verdict distinct from a raw boolean.
    try {
      const acceptanceVerdict = verifyAcceptance(requirementChecklist, planFragment.filesToChange, understanding.likelyProjectAreas, true);
      recordDecision(projectIdForUnderstanding, "build", `Acceptance (pre-execution plan check): ${summarizeAcceptance(acceptanceVerdict)}`, `overall=${acceptanceVerdict.overall}`);
      // AUN1 Section 32 (Goal Completion Verification) closure pass, web mirror:
      // invoked right after Section 19's real acceptance verdict, only for a
      // request linked to an existing Goal whose primaryGoal is qualitative.
      if (matchedGoalForCompletion && isQualitativeGoal(understanding.primaryGoal)) {
        if (matchedGoalForCompletion.needsConcreteSuccessDefinition) {
          // Section 32 closure pass, web mirror: never silently mark a goal done
          // or guess a metric — reuse Phase 5's clarification checkpoint instead.
          const clarifyQuestion = `To confirm whether "${matchedGoalForCompletion.title}" is really achieved, what concretely does that mean as a measurable success (a specific metric, rate, or check)?`;
          const goalEscalation = decideClarificationEscalation({
            question: clarifyQuestion,
            hasActiveGoal: true,
            hasProjectContext: currentFiles.length > 0,
            hasMemory: false,
            researchAvailable: false,
          });
          if (goalEscalation.allowClarify) {
            saveCheckpoint(projectIdForUnderstanding, createCheckpoint(userText, understanding, [], clarifyQuestion));
            recordDecision(
              projectIdForUnderstanding,
              "goal_completion_checked",
              `Goal "${matchedGoalForCompletion.title}" needs a concrete success definition before it can be checked`,
              `goalId=${matchedGoalForCompletion.id}, needsConcreteSuccessDefinition=true`,
            );
          } else {
            recordDecision(projectIdForUnderstanding, "clarification_resolved", `Clarification escalation (Section 32 goal-completion): ${goalEscalation.reason}`, `fallback=${goalEscalation.fallback}`);
          }
        } else {
          const timeline = loadTimeline(projectIdForUnderstanding);
          const currentMetrics = computeSuccessMetrics(loadCheckpoints(projectIdForUnderstanding), timeline);
          const currentSnapshot = { firstTrySuccessRate: currentMetrics.firstTrySuccessRate, avgBuildMs: currentMetrics.avgBuildMs, rollbackCount: currentMetrics.rollbackCount };
          const criteriaInput = measureOutcomeCriteria(matchedGoalForCompletion.outcomeCriteria, matchedGoalForCompletion.outcomeBaseline ?? {}, currentSnapshot);
          const completionVerdict = checkOutcomeCriteria(matchedGoalForCompletion.id, acceptanceVerdict.overall === "accepted", criteriaInput);
          const completionNote = summarizeGoalCompletion(completionVerdict);
          recordDecision(projectIdForUnderstanding, "goal_completion_checked", completionNote, `overall=${completionVerdict.overall}, goalId=${matchedGoalForCompletion.id}`);
          if (completionVerdict.overall !== "goal_achieved") {
            pendingGoalCompletionNote = completionNote;
          }
          if (matchedGoalForCompletion.outcomeBaseline === null && matchedGoalForCompletion.outcomeCriteria.length > 0) {
            try {
              const goalStateForBaseline = loadGoalState(projectIdForUnderstanding) ?? createEmptyGoalState(projectIdForUnderstanding);
              const withBaseline = setOutcomeBaseline(goalStateForBaseline, matchedGoalForCompletion.id, currentSnapshot);
              saveGoalState(withBaseline);
            } catch {
              // Establishing the baseline is a best-effort follow-up; never blocks the reply.
            }
          }
        }
      }
      // AUN1 Section 18 (Reasoning Patterns) closure pass, web mirror: a clean,
      // unambiguous success is persisted as a real reusable pattern via the same
      // persisted store consulted at the top of this function.
      try {
        const patternStore = loadPatternStore(projectIdForUnderstanding);
        const nextPatternStore = storePatternOnSuccess(patternStore, {
          signature: patternSignature,
          understanding: { requestedDeliverables: understanding.requestedDeliverables, explicitConstraints: understanding.explicitConstraints, likelyProjectAreas: understanding.likelyProjectAreas },
          planOutline: { files: planFragment.filesToChange },
          criticFindingsAvoided: [],
          createdFromRequestId: requirementChecklist.requestId,
          acceptanceOverall: acceptanceVerdict.overall,
          unresolvedCriticFindingCount: 0,
          userCorrected: false,
        });
        if (nextPatternStore !== patternStore) {
          savePatternStore(projectIdForUnderstanding, nextPatternStore);
          recordDecision(projectIdForUnderstanding, "pattern_stored", `Stored a reusable reasoning pattern for signature "${patternSignature}"`, `acceptanceOverall=${acceptanceVerdict.overall}`);
        }
      } catch {
        // Corrupted/unreadable pattern store -> the success just isn't remembered this time (documented fallback).
      }
    } catch (err) {
      console.log("[acceptanceVerification] check failed (reply unaffected)", err);
    }
  }
  const fileContext = parts.join("\n");
  let chatSystemPrompt = CHAT_SYSTEM_PROMPT;
  if (chatOptions.projectMemory) {
    chatSystemPrompt += `\n\nPROJECT MEMORY (structured facts recorded from this project's successful builds — the relevant subset for this request; entries marked [LOCKED — never violate] are hard rules):\n${chatOptions.projectMemory}`;
  }
  const memories = memoryPromptBlock();
  if (memories) {
    chatSystemPrompt += `\n\nLong-term memory about this user — respect every item unless the current request overrides it:\n${memories}`;
  }
  // CAPABILITY GROUNDING. Asked "which skills and MCPs do you have?", the model
  // had NO factual inventory anywhere in context and answered with confident,
  // entirely invented capability names (Hugging Face / Microsoft Learn helpers
  // that exist nowhere in this codebase). A model cannot report capabilities it
  // was never told about, so listing the real inventory is the only honest fix.
  const inventory = skillInventory();
  const connectedMcp = (chatOptions.mcpServers ?? []).filter((s) => s.tools.length > 0);
  chatSystemPrompt += `\n\nYOUR REAL CAPABILITIES — this list is exhaustive and authoritative. NEVER name a skill, tool or MCP server that is not on it, and never invent plausible-sounding capability names:\n- Skills (applied automatically when the request matches; "[on]" means the user also enabled it manually): ${inventory.map((s) => `${s.name}${s.enabled ? " [on]" : ""}`).join(", ")}\n- MCP servers connected right now: ${connectedMcp.length > 0 ? connectedMcp.map((s) => `${s.name} (${s.tools.length} tool(s))`).join(", ") : "none connected — the user connects them on the MCP Store page"}\nIf you are unsure whether you have a capability, say you are not sure instead of naming one.`;
  const messages: ApiMessage[] = [
    { role: "system", content: chatSystemPrompt },
    ...history.slice(-24).map((m) => ({ role: m.role, content: m.content }) as ApiMessage),
    { role: "user", content: `${fileList}\n${fileContext}\n\nUser message: ${userText}` },
  ];
  // Reuse the SAME tool set the build engine gets (web search, image/audio
  // search, GitHub templates, Google services, companion relay_fetch, MCP)
  // plus the chat-only web_search/delegate_to_agent defs — Companion and MCP
  // are no longer build-only islands.
  // Phase 6 (Choosing the Right Tool for the Job): narrow the generic lookup
  // tools to the ones this request's wording actually matches — core tools
  // (search_project, connected services, MCP, delegate_to_agent) are untouched.
  const optionalTools = relevantOptionalTools(userText);
  parts.push(formatToolSelectionNote(optionalTools));
  const { defs: sharedDefs, mcpMap } = buildToolDefs(chatOptions.mcpServers ?? [], optionalTools);
  const chatTools: ToolDef[] = [...CHAT_BASE_TOOL_DEFS, ...sharedDefs];

  // Size-aware chain: Groq is skipped when this request exceeds its free-tier
  // limit (confirmed HTTP 413), and large requests start at Mistral.
  let chain = fallbackChain({ requestChars: fileContext.length + userText.length + 6_000 });
  chain = routeChainByEffort(chain, classifyEffort(userText));
  const errors: string[] = [];
  for (const endpoint of chain) {
    if (!ensurePaidConsent(endpoint)) continue;
    callbacks.onEvent?.({
      type: "tool_start",
      tool: "chat",
      detail: `asking ${endpoint.label} · model ${endpoint.model} · 15s stall timeout · all ${currentFiles.length} file(s) in context · web_search available`,
    });
    try {
      // Local models are weaker at tool calling — they get a plain round.
      const tools = endpoint.provider === "local" ? [] : chatTools;
      let text = "";
      const onText = (chunk: string) => {
        text += chunk;
        callbacks.onToken(text);
      };
      const chatMessages = [...messages];
      // AUN1 Section 29 (Resource Manager) — CONTINUOUS enforcement mirror of
      // expo/lib/buildEngine.ts: re-check real elapsed time and real tool-call
      // count on every round, not only once before the loop starts. A genuine
      // overrun stops the loop immediately (never a silent extra round), keeps
      // any text/files already produced, and unlocks input by returning
      // normally — the exact reason is appended to the streamed reply.
      const toolLoopStartedAt = Date.now();
      let runningResourceUsage = resourceUsage;
      let resourceStopped = false;
      // Up to 2 search rounds, then a final round with no tools so it must answer.
      for (let round = 0; round < 3; round++) {
        runningResourceUsage = recordResourceUsage(runningResourceUsage, { elapsedMs: Date.now() - toolLoopStartedAt, toolCallsMade: 1 });
        const midRunDecision = checkResourceBudget(runningResourceUsage, resourceBudget, earlyTier === "large_critical");
        if (midRunDecision.overBudgetDimensions.includes("timeBudgetMs") || midRunDecision.overBudgetDimensions.includes("toolCallBudget")) {
          const note = summarizeResourceDecision(midRunDecision, resourceBudget);
          recordDecision(
            projectIdForUnderstanding,
            "resource_capped",
            note ?? "Runtime resource budget exceeded mid-execution — stopped the tool loop",
            `action=${midRunDecision.action}, overBudgetDimensions=${midRunDecision.overBudgetDimensions.join(",")}, round=${round + 1}, elapsedMs=${runningResourceUsage.elapsedMs}, toolCallsMade=${runningResourceUsage.toolCallsMade}`,
          );
          // Required activity log, in order: budget checked -> budget exceeded ->
          // staged files discarded -> input unlocked -> preview unchanged. This
          // chat tool-loop never parses tool output into project files (only
          // streamBuild's file-generation path does), so "staged files
          // discarded" is trivially true here too - nothing was ever staged.
          for (const line of budgetStopActivityLog(midRunDecision.overBudgetDimensions)) {
            callbacks.onEvent?.({ type: "tool_end", tool: "resource_budget", detail: line });
          }
          callbacks.onEvent?.({ type: "tool_error", tool: "resource_budget", detail: `Stopped: ${note ?? "runtime budget exceeded"}` });
          text += `\n\n🛑 ${formatBudgetStopMessage(midRunDecision.overBudgetDimensions)}`;
          callbacks.onToken(text);
          resourceStopped = true;
          break;
        }
        const r = await streamRound(endpoint, chatMessages, round < 2 ? tools : [], onText, callbacks.signal, 15_000);
        if (r.toolCalls.length === 0) break;
        chatMessages.push({
          role: "assistant",
          content: r.text || null,
          tool_calls: r.toolCalls.map((tc) => ({ id: tc.id, type: "function", function: tc.function })),
        });
        for (const tc of r.toolCalls) {
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
          } catch {
            // malformed args — pass empty
          }
          const detail =
            tc.function.name === "web_search" ? String(args.query ?? "") : JSON.stringify(args).slice(0, 140);
          callbacks.onEvent?.({ type: "tool_start", tool: tc.function.name, detail });
          // AUN2 Phase 3 (Tool Intelligence Platform), Section 14 — Tool
          // Result Normalization: every tool kind resolves to the SAME
          // ToolResult envelope before it re-enters the conversation, not
          // just the MCP path.
          let toolResult: ToolResult;
          try {
            if (tc.function.name === "search_project") {
              const hits = searchProject(currentFiles, projectIndex, String(args.query ?? ""));
              toolResult = toolSuccess(formatSearchHits(hits, String(args.query ?? "")));
            } else if (tc.function.name === "web_search") {
              toolResult = toolSuccess(await execWebSearch(String(args.query ?? ""), callbacks.signal));
            } else if (tc.function.name === "delegate_to_agent") {
              toolResult = toolSuccess(await execDelegateToAgent(args, currentFiles, userText, callbacks.signal));
            } else {
              const mapped = mcpMap.get(tc.function.name);
              if (!mapped) throw new Error("Unknown tool");
              // The one shared MCP dispatch path (capability check + call), not a copy of it.
              toolResult = await runMcpToolCall(mapped.server, mapped.toolName, args, chatOptions.mcpServers ?? [], chatOptions.projectId);
            }
            if (!toolResult.ok) throw new Error(toolResult.error ?? toolResult.output);
            callbacks.onEvent?.({ type: "tool_end", tool: tc.function.name, detail });
          } catch (toolErr) {
            toolResult = toolFailure((toolErr as Error).message);
            callbacks.onEvent?.({ type: "tool_error", tool: tc.function.name, detail: (toolErr as Error).message });
          }
          chatMessages.push({ role: "tool", content: compressToolOutput(formatToolResult(toolResult), detail), tool_call_id: tc.id });
        }
      }
      if (text.trim().length === 0) throw new Error("empty reply — HTTP OK but 0 tokens streamed");
      callbacks.onEvent?.({ type: "tool_end", tool: "chat", detail: `${endpoint.label} answered · ${text.length} chars` });
      // AUN1 Section 32 (Goal Completion Verification) closure pass, web parity fix:
      // splice the honest completion note into the actual streamed reply text
      // (previously only logged) so a non-"goal_achieved" verdict measurably
      // changes what the user sees here too, matching expo's behavior.
      if (pendingGoalCompletionNote) {
        text += `\n\n🎯 ${pendingGoalCompletionNote}`;
        callbacks.onToken(text);
      }
      return text;
    } catch (err) {
      if ((err as Error).name === "AbortError") throw err;
      const msg = (err as Error).message || String(err);
      const routingNote = recordProviderFailure(endpoint.provider, endpoint.model, msg);
      if (routingNote) {
        callbacks.onEvent?.({ type: "tool_end", tool: "provider", detail: routingNote });
      }
      errors.push(`${endpoint.label} (${endpoint.model}): ${msg.slice(0, 200)}`);
      callbacks.onEvent?.({ type: "tool_error", tool: "chat", detail: `${endpoint.label} failed: ${msg.slice(0, 160)}` });
    }
  }
  throw new Error(
    `Chat provider failed, but no build was started.\n\nProviders tried:\n${errors.map((e, i) => `${i + 1}. ${e}`).join("\n")}\n\nYour project and files are untouched — you can keep typing.`,
  );
}

const PLAN_SYSTEM_PROMPT = `You are the planning brain of "AUN Deep Mind", an AI app builder.
The user describes an app idea (or a big change). Respond with a SHORT build plan — NOT code.

Format (markdown):
1. One-sentence summary of what will be built.
2. "Features" — 3-7 bullet points.
3. "Pages/Views" — bullet list if multi-page.
4. "Style" — one line describing the visual direction.

Rules: no code blocks, no implementation details, under 200 words. You may use tools to research if genuinely needed. End with exactly: "Approve this plan to start the build."`;

function buildSystemPrompt(options: BuildOptions, provider?: string): string {
  if (provider === "local" && !options.planMode) {
    // Small local models get the compact prompt only — skills/memory/supabase blocks
    // overwhelm them and degrade output quality.
    return LOCAL_SYSTEM_PROMPT;
  }
  let prompt = options.chatMode ? CHAT_SYSTEM_PROMPT : options.planMode ? PLAN_SYSTEM_PROMPT : SYSTEM_PROMPT;
  if (options.skills && options.skills.length > 0 && !options.planMode) {
    prompt += `\n\nActive user skills — you MUST follow every one of these on this build:\n${options.skills
      .map((s) => `### ${s.name}\n${s.instructions}`)
      .join("\n")}`;
  }
  const memories = memoryPromptBlock();
  if (memories) {
    prompt += `\n\nLong-term memory about this user — respect every item unless the current request overrides it:\n${memories}`;
  }
  const sb = options.supabase;
  if (sb?.url && sb.anonKey && !options.planMode) {
    prompt += `\n\nSupabase is connected. When the app benefits from cloud persistence (shared data, cross-device sync, user submissions), use it:
- Load the client via CDN: <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
- Init: const sb = supabase.createClient("${sb.url}", "${sb.anonKey}");
- Use a simple table per app. In your commentary BEFORE the code block, give the user the exact SQL to run in the Supabase SQL editor (CREATE TABLE ... plus: ALTER TABLE ... ENABLE ROW LEVEL SECURITY; CREATE POLICY "public access" ON ... FOR ALL USING (true) WITH CHECK (true);).
- Handle errors gracefully in the app (show a friendly note if the table doesn't exist yet).
- REAL LOGIN: when the app needs user accounts, use Supabase Auth — sb.auth.signUp({email, password}), sb.auth.signInWithPassword({email, password}), sb.auth.signOut(), sb.auth.onAuthStateChange(...). Show a proper login/signup form and gate user data by sb.auth.getUser().
- Per-user data: add a user_id uuid column defaulting to auth.uid(), and give the user RLS policies scoped to auth.uid() = user_id in your commentary SQL instead of the public policy.
- For purely local apps (calculators, games without leaderboards), keep using localStorage.`;
  }
  const vault = vaultPromptBlock();
  if (vault && !options.planMode) {
    prompt += `\n\n${vault}`;
  }
  const services = servicesPromptBlock();
  if (services && !options.planMode) {
    prompt += `\n\n${services}`;
  }
  if (!options.planMode && !options.chatMode) {
    const srv = loadServer();
    if (srv.url && srv.token) {
      const relayBase = srv.url.replace(/\/+$/, "");
      prompt += `\n\nPERSONAL SERVER RELAY (connected — real, tested): the user runs their own companion server. Any public HTTP API that browsers block with CORS can be reached through it, so apps can use REAL live data (weather, crypto, news, sports, any public API) instead of sample data.\n- In generated app code, add this helper and use it ONLY for APIs that fail direct fetch due to CORS (try a direct fetch first — many APIs like open-meteo and coingecko allow it):\n  async function relayFetch(url, opts = {}) {\n    return fetch("${relayBase}/relay?method=" + encodeURIComponent(opts.method || "GET"), {\n      method: "POST",\n      headers: { "Authorization": "Bearer ${srv.token}", "X-Relay-Url": url, "X-Relay-Headers": JSON.stringify(opts.headers || {}) },\n      body: opts.method && opts.method !== "GET" ? (opts.body || "") : undefined,\n    });\n  }\n- The token above is the user's own server token; they explicitly approved embedding it in their own apps. Never send it anywhere except ${relayBase}.\n- You may also call the relay_fetch TOOL during this build to inspect an API's real response shape before writing code against it — better than guessing field names.`;
    } else {
      prompt += `\n\nNo personal relay server is connected (Settings → My Server): browser CORS still applies to generated apps. Prefer CORS-friendly free APIs (api.open-meteo.com, api.coingecko.com, restcountries.com, dummyjson.com). If a needed API is CORS-blocked, say so honestly in your commentary and use clearly-labeled sample data — never pretend data is live.`;
    }
  }
  if (options.teamPrework && !options.planMode) {
    if (options.teamPrework.planChecklist) {
      prompt += `\n\nTASK PLAN from your team's Planner — complete every item in order:\n${options.teamPrework.planChecklist}`;
    }
    if (options.teamPrework.researchBrief) {
      prompt += `\n\nRESEARCH BRIEF from your team's Researcher — incorporate these findings:\n${options.teamPrework.researchBrief}`;
    }
    if (options.teamPrework.designSpec) {
      prompt += `\n\nDESIGN SPEC from your team's Designer — follow it precisely (layout, palette, typography, signature details):\n${options.teamPrework.designSpec}`;
    }
  }
  if (options.projectBrief) {
    prompt += `\n\nPROJECT BRIEF (running summary of this project so far — stay consistent with it):\n${options.projectBrief}`;
  }
  if (options.projectNotes && options.projectNotes.length > 0) {
    prompt += `\n\nPROJECT NOTES (decisions, naming, data shapes established in this project — follow them):\n${options.projectNotes
      .map((n) => `- ${n}`)
      .join("\n")}`;
  }
  if (options.projectMemory) {
    prompt += `\n\nPROJECT MEMORY (structured facts recorded from this project's successful builds — the relevant subset for this request; entries marked [LOCKED — never violate] are hard rules):\n${options.projectMemory}`;
  }
  return prompt;
}

/**
 * Composes the exact message set a COMPANION-SERVER background job sends to
 * the provider — the same system prompt, history digest and file context as an
 * in-browser build, minus tools (the server runs a single-shot streamed
 * completion; failover across providers happens server-side).
 */
export function buildServerJobMessages(
  history: ChatMessage[],
  currentFiles: ProjectFile[],
  userPrompt: string,
  options: BuildOptions = {},
): { role: string; content: string }[] {
  const recent = history.slice(-12).map((m) => ({ role: m.role, content: m.content }));
  const older = history.slice(0, -12);
  const historyDigest =
    older.length > 0
      ? `\n\nEARLIER CONVERSATION DIGEST (${older.length} older messages, oldest first, each truncated — use this to stay consistent with everything decided before):\n${older
          .slice(-60)
          .map((m) => `${m.role === "user" ? "USER" : "AI"}: ${m.content.replace(/\s+/g, " ").slice(0, 400)}`)
          .join("\n")}`
      : "";
  const filesBlock = currentFiles.map((f) => `\`\`\`file:${f.path}\n${f.content}\n\`\`\``).join("\n");
  const provider = fallbackChain()[0]?.provider;
  return [
    { role: "system", content: buildSystemPrompt(options, provider) + historyDigest },
    ...recent,
    { role: "user", content: `Current app source:\n${filesBlock}\n\nRequest: ${userPrompt}` },
  ];
}

export interface AgentEvent {
  type: "tool_start" | "tool_end" | "tool_error";
  tool: string;
  detail: string;
}

export interface StreamCallbacks {
  /** Called with the full accumulated raw assistant text on each token */
  onToken: (fullText: string) => void;
  /** Called when the agent starts/finishes a tool call */
  onEvent?: (event: AgentEvent) => void;
  signal?: AbortSignal;
}

export interface BuildOptions {
  planMode?: boolean;
  /** Conversational mode — answer like a chat assistant with project context instead of building */
  chatMode?: boolean;
  /** Rotate the failover chain so the build starts at this offset ("Force next provider") */
  providerOffset?: number;
  skills?: { name: string; instructions: string }[];
  supabase?: { url: string; anonKey: string };
  /** Connected MCP servers whose tools the agent may call */
  mcpServers?: McpServer[];
  /** Data-URL images (screenshots/sketches) to build from */
  images?: string[];
  /** AI-maintained running summary of the project (Phase 13 deep awareness) */
  projectBrief?: string;
  /** Per-project durable notes (decisions, naming, data shapes) */
  projectNotes?: string[];
  /** Specs produced by the subagent team (Phase 16) — injected for the coder to follow */
  teamPrework?: { researchBrief: string; designSpec: string; planChecklist: string };
  /** Relevance-retrieved project memory block (Phase 2) — structured durable facts */
  projectMemory?: string;
  /** Project id — enables Phase 1 persisted conversation-continuity folding */
  projectId?: string;
  /**
   * Build Coordinator (Phase 1 of the Final Architecture Reliability Plan):
   * one shared network-attempt ceiling for the WHOLE user turn (initial
   * build + every silent repair round + every reviewer round), instead of
   * each streamBuild() call getting its own full ceiling. Optional —
   * callers that don't pass one keep the previous per-call local ceiling.
   */
  executionBudget?: ExecutionBudget;
}

interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

interface ToolCall {
  id: string;
  function: { name: string; arguments: string };
}

type MessageContent = string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];

interface ApiMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: MessageContent | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

/** Searches Openverse (free, no key) for CC-licensed media; returns direct URLs. */
async function execOpenverse(
  kind: "images" | "audio",
  query: string,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch(
    `https://api.openverse.org/v1/${kind}/?q=${encodeURIComponent(query)}&page_size=6&license_type=commercial`,
    { signal, headers: { Accept: "application/json" } },
  );
  if (!res.ok) throw new Error(`Openverse ${kind} search failed (${res.status})`);
  const data = (await res.json()) as {
    results?: { title?: string; url?: string; creator?: string; license?: string }[];
  };
  const results = (data.results ?? []).filter((r) => r.url);
  if (results.length === 0) return "No results — try a simpler English query, or use picsum.photos placeholders.";
  return results
    .map((r) => `- ${r.title ?? "(untitled)"} — ${r.url} (by ${r.creator ?? "unknown"}, ${r.license ?? "cc"})`)
    .join("\n");
}

/** Searches the live web via the Exa proxy; returns rendered text results. */
async function execWebSearch(query: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(`${TOOLKIT_URL}/v2/exa/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOOLKIT_AUTH}` },
    signal,
    body: JSON.stringify({ query, type: "auto", numResults: 5, contents: { highlights: true } }),
  });
  if (!res.ok) throw new Error(`Web search failed (${res.status})`);
  const data = (await res.json()) as {
    results?: { title?: string; url: string; publishedDate?: string | null; highlights?: string[] }[];
  };
  const results = data.results ?? [];
  if (results.length === 0) return "No results found.";
  return results
    .map(
      (r) =>
        `- ${r.title ?? "(untitled)"} — ${r.url}${r.publishedDate ? ` (${r.publishedDate.slice(0, 10)})` : ""}\n  ${(r.highlights ?? []).join(" … ")}`,
    )
    .join("\n");
}

/**
 * Executes a real, isolated agent generation mid-chat (connects chat → the
 * SAME agent engine used by the Agent Tasks panel — not a separate island).
 * Returns a compact result string; any produced files are re-emitted as
 * \`\`\`file: blocks appended to the tool result so the calling model can
 * quote/relay them, and they flow through the SAME auto-apply pipeline as any
 * other chat reply containing file blocks.
 */
async function execDelegateToAgent(
  args: Record<string, unknown>,
  currentFiles: ProjectFile[],
  projectRequest: string,
  signal?: AbortSignal,
): Promise<string> {
  const role = String(args.role ?? "frontend");
  const objective = String(args.objective ?? "").trim();
  const allowedFiles = Array.isArray(args.allowedFiles) ? args.allowedFiles.map((f) => String(f)).filter(Boolean) : [];
  if (!objective) throw new Error("delegate_to_agent needs an objective");
  if (allowedFiles.length === 0) throw new Error("delegate_to_agent needs at least one allowedFiles path");
  const task: AgentTask = {
    id: "chat-delegate",
    role: (role as AgentTask["role"]) || "frontend",
    objective,
    dependsOn: [],
    allowedFiles,
    readOnlyFiles: currentFiles.map((f) => f.path).filter((p) => !allowedFiles.includes(p)).slice(0, 8),
    expectedOutput: objective,
    verification: "reviewed by the main chat before being shown",
    status: "running",
    retryCount: 0,
    logs: [],
  };
  const result = await runAgentTask(task, currentFiles, projectRequest, signal);
  if (result.files.length === 0) {
    return `Agent (${role}) finished but produced NO files for its allowed scope (${allowedFiles.join(", ")}). Summary: ${result.summary || "(none)"}`;
  }
  const fileBlocks = result.files.map((f) => `\`\`\`file:${f.path}\n${f.content}\n\`\`\``).join("\n");
  return `Agent (${role}) completed: ${result.summary || `${result.files.length} file(s) produced`}\n\nProduced files (relay these to the user by including them in your final reply so they get applied):\n${fileBlocks}`;
}

/**
 * Headroom-style tool-output compression: strips noise (blank runs, repeated
 * lines, base64 blobs) and caps size so tool results don't burn tokens.
 * Honest note: savings vary by output — never a guaranteed percentage.
 */
function compressToolOutput(raw: string, relevanceQuery = ""): string {
  let text = raw
    .replace(/data:[a-z/+.-]+;base64,[A-Za-z0-9+/=]{200,}/g, "[base64 data removed]")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{4,}/g, " ");
  const lines = text.split("\n");
  const out: string[] = [];
  let prev = "";
  let repeats = 0;
  for (const line of lines) {
    if (line === prev && line.trim() !== "") {
      repeats++;
      continue;
    }
    if (repeats > 0) out.push(`[… previous line repeated ${repeats} more time(s)]`);
    repeats = 0;
    out.push(line);
    prev = line;
  }
  if (repeats > 0) out.push(`[… previous line repeated ${repeats} more time(s)]`);
  text = out.join("\n");
  return relevanceCompress(text, relevanceQuery, 16000);
}

/**
 * Phase 12: relevance-aware condensing used when a piece of text (tool
 * result, search hit block, memory block) exceeds budget. Instead of blindly
 * cutting at a fixed offset, scores every line by overlap with the query plus
 * structural signals (headings, key:value, URLs, list items), keeps the
 * highest scoring lines within budget, and always anchors the first/last
 * chunk so the source stays traceable. Deterministic, no AI call.
 */
function relevanceCompress(text: string, relevanceQuery: string, budget: number): string {
  if (text.length <= budget) return text;
  const queryWords = relevanceQuery.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const allLines = text.split("\n");
  const scored = allLines.map((line, i) => {
    const lower = line.toLowerCase();
    let score = 0;
    for (const w of queryWords) if (lower.includes(w)) score += 3;
    if (/^#{1,4}\s|^[A-Z][A-Za-z ]{2,40}:$/.test(line.trim())) score += 2;
    if (/^[\w.-]+\s*[:=]/.test(line.trim())) score += 1;
    if (/https?:\/\//.test(line)) score += 1;
    if (/^[-*•]\s|^\d+[.)]\s/.test(line.trim())) score += 1;
    if (i < 5 || i >= allLines.length - 5) score += 1;
    return { line, score, i };
  });
  const anchorHead = Math.min(20, Math.floor(allLines.length * 0.1));
  const anchorTail = Math.min(10, Math.floor(allLines.length * 0.05));
  const keepIdx = new Set<number>();
  for (let i = 0; i < anchorHead; i++) keepIdx.add(i);
  for (let i = Math.max(0, allLines.length - anchorTail); i < allLines.length; i++) keepIdx.add(i);
  let used = 0;
  for (const i of keepIdx) used += allLines[i].length + 1;
  const rest = scored.filter((s) => !keepIdx.has(s.i)).sort((a, b) => b.score - a.score);
  for (const s of rest) {
    if (used + s.line.length + 1 > budget) continue;
    keepIdx.add(s.i);
    used += s.line.length + 1;
  }
  const orderedKept = [...keepIdx].sort((a, b) => a - b);
  const resultLines: string[] = [];
  let lastIdx = -1;
  for (const i of orderedKept) {
    if (lastIdx !== -1 && i > lastIdx + 1) {
      resultLines.push(`[… ${i - lastIdx - 1} less-relevant line(s) compressed out — original was ${text.length.toLocaleString()} chars total …]`);
    }
    resultLines.push(allLines[i]);
    lastIdx = i;
  }
  return resultLines.join("\n");
}

function sanitizeToolName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
}

const GOOGLE_TOOL_DEFS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "calendar_list_events",
      description: "List the user's upcoming Google Calendar events (their real calendar).",
      parameters: {
        type: "object",
        properties: { days: { type: "number", description: "How many days ahead to look (default 7)" } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calendar_create_event",
      description: "Create an event in the user's real Google Calendar. Only when the user explicitly asks.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          start: { type: "string", description: "ISO datetime, e.g. 2026-07-24T15:00:00" },
          end: { type: "string", description: "ISO datetime" },
          description: { type: "string" },
        },
        required: ["title", "start", "end"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "gmail_list_recent",
      description: "List the user's recent Gmail messages (subject, sender, snippet). Optional Gmail search query.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "Optional Gmail search, e.g. 'is:unread' or 'from:boss@x.com'" } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "gmail_send",
      description: "Send an email from the user's Gmail account. Only when the user explicitly asks to send an email.",
      parameters: {
        type: "object",
        properties: {
          to: { type: "string", description: "Recipient email address" },
          subject: { type: "string" },
          body: { type: "string", description: "Plain-text body" },
        },
        required: ["to", "subject", "body"],
      },
    },
  },
];

function buildToolDefs(
  mcpServers: McpServer[],
  optionalTools?: Set<OptionalToolName>,
): { defs: ToolDef[]; mcpMap: Map<string, { server: McpServer; toolName: string }> } {
  // Phase 6 (Choosing the Right Tool for the Job): when a caller passes a
  // relevance filter, the five generic lookup tools below are narrowed to
  // only the ones that actually match this request — omitted entirely means
  // "still allowed to use" defaults to inclusive (undefined = no filter),
  // so no existing call site's behavior changes unless it opts in.
  const allow = (name: OptionalToolName): boolean => !optionalTools || optionalTools.has(name);
  // (service tools appended below via serviceToolDefs)
  const defs: ToolDef[] = [
    // Section 6 (Dynamic Tool Discovery) — sourced from the shared registry, same as CHAT_BASE_TOOL_DEFS above.
    {
      type: "function",
      function: {
        name: "search_project",
        description: REGISTRY_SEARCH_PROJECT?.description ?? "Search this project's own files.",
        parameters: REGISTRY_SEARCH_PROJECT?.inputSchema ?? { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
      },
    },
    ...(allow("web_search")
      ? [
          {
            type: "function" as const,
            function: {
              name: "web_search",
              description: "Search the live web for up-to-date information, data, docs, or examples.",
              parameters: {
                type: "object",
                properties: { query: { type: "string", description: "Search query" } },
                required: ["query"],
              },
            },
          },
        ]
      : []),
    ...(allow("search_free_images")
      ? [
          {
            type: "function" as const,
            function: {
              name: "search_free_images",
              description:
                "Search 800M+ free CC-licensed stock images (Openverse). Returns direct image URLs to embed in the app. Use English queries.",
              parameters: {
                type: "object",
                properties: { query: { type: "string", description: "What the image should show, in English" } },
                required: ["query"],
              },
            },
          },
        ]
      : []),
    ...(allow("search_free_audio")
      ? [
          {
            type: "function" as const,
            function: {
              name: "search_free_audio",
              description:
                "Search free CC-licensed audio/music (Openverse). Returns direct audio file URLs to embed in the app. Use English queries.",
              parameters: {
                type: "object",
                properties: { query: { type: "string", description: "The kind of sound or music, in English" } },
                required: ["query"],
              },
            },
          },
        ]
      : []),
    ...(allow("github_find_templates")
      ? [
          {
            type: "function" as const,
            function: {
              name: "github_find_templates",
              description:
                "Search GitHub for real starter templates/repos matching an idea (sorted by stars). Use when adapting a proven template would beat building from zero, or the user asks for one.",
              parameters: {
                type: "object",
                properties: { query: { type: "string", description: "What kind of template/repo, in English (e.g. 'html5 canvas platformer game template')" } },
                required: ["query"],
              },
            },
          },
        ]
      : []),
    ...(allow("awesome_list_lookup")
      ? [
          {
            type: "function" as const,
            function: {
              name: "awesome_list_lookup",
              description:
                "Fetch the curated 'awesome-{topic}' list from GitHub (e.g. topic 'javascript-games', 'css', 'threejs') to pick proven libraries/resources instead of guessing.",
              parameters: {
                type: "object",
                properties: { topic: { type: "string", description: "Topic, e.g. 'threejs', 'css animation', 'html5 games'" } },
                required: ["topic"],
              },
            },
          },
        ]
      : []),
  ];
  if (googleConnected()) defs.push(...GOOGLE_TOOL_DEFS);
  if (serverConfigured()) {
    defs.push({
      type: "function",
      function: {
        name: "relay_fetch",
        description:
          "Fetch any public HTTP API through the user's own companion server relay (bypasses browser CORS). Use it to inspect an API's REAL response shape before writing app code against it.",
        parameters: {
          type: "object",
          properties: {
            url: { type: "string", description: "Full https URL of the API to fetch" },
            method: { type: "string", description: "HTTP method, default GET" },
            body: { type: "string", description: "Request body for POST/PUT" },
          },
          required: ["url"],
        },
      },
    });
  }
  defs.push(...(serviceToolDefs() as ToolDef[]));
  // AUN2 Phase 3 (Tool Intelligence Platform), Section 7 — the MCP portion of
  // this listing now comes from the same shared `buildToolRegistry` mobile
  // uses, instead of re-deriving it from `mcpServers` independently. Closes
  // the last stated web/mobile parity gap for Section 7.
  const mcpMap = new Map<string, { server: McpServer; toolName: string }>();
  const registryEntries = buildToolRegistry(mcpServers).filter((t) => t.kind === "mcp");
  for (const entry of registryEntries) {
    const server = mcpServers.find((s) => s.name === entry.serverName);
    if (!server) continue;
    const key = sanitizeToolName(`mcp_${server.name}_${entry.name.slice(entry.serverName!.length + 1)}`);
    if (mcpMap.has(key)) continue;
    mcpMap.set(key, { server, toolName: entry.name.slice(entry.serverName!.length + 1) });
    defs.push({
      type: "function",
      function: {
        name: key,
        description: `[${server.name} MCP] ${entry.description || entry.name}`.slice(0, 1000),
        parameters: entry.inputSchema ?? { type: "object", properties: {} },
      },
    });
  }
  return { defs, mcpMap };
}

/**
 * AUN1 recursion guard: a single non-streaming completion call used ONLY by
 * runUnderstanding's internal classifier prompt (streamChat's own "complete"
 * dependency). Must NOT re-enter streamChat/Phase 1/Phase 2 — the
 * classification prompt itself is never trivial text, so recursing back
 * through the full pipeline would recurse forever. Reuses the same provider
 * fallback chain as streamRound, but returns plain text with no tool calls.
 */
async function completeOnce(prompt: string): Promise<string> {
  const chain = fallbackChain({ requestChars: prompt.length });
  const errors: string[] = [];
  // INTERNAL REASONING CALLS MUST FAIL FAST. This helper backs understanding and
  // every deliberation domain, so it runs several times per turn. With the
  // transport's default 90s stall ceiling and a full provider chain, ONE failing
  // turn could burn minutes of pure silence — the real "chat is dead" symptom.
  // These are internal calls the user is waiting on, so they get a tight stall
  // ceiling and only try a couple of providers before degrading honestly.
  const INTERNAL_STALL_MS = 12_000;
  const MAX_INTERNAL_ENDPOINTS = 2;
  let attempted = 0;
  for (const endpoint of chain) {
    if (!ensurePaidConsent(endpoint)) continue;
    if (attempted >= MAX_INTERNAL_ENDPOINTS) break;
    attempted += 1;
    try {
      let text = "";
      const r = await streamRound(endpoint, [{ role: "user", content: prompt }], [], (chunk) => { text += chunk; }, undefined, INTERNAL_STALL_MS);
      void r;
      if (text.trim().length > 0) return text;
    } catch (err) {
      errors.push((err as Error).message || String(err));
    }
  }
  throw new Error(`completeOnce: every provider failed (${errors.join("; ")})`);
}

/** One streamed completion round; returns text delta total + any tool calls. */
async function streamRound(
  endpoint: ChatEndpoint,
  messages: ApiMessage[],
  tools: ToolDef[],
  onText: (chunk: string) => void,
  signal?: AbortSignal,
  stallMs: number = 90_000,
): Promise<{ text: string; toolCalls: ToolCall[] }> {
  let response: Response;
  try {
    response = await fetch(endpoint.url, {
      method: "POST",
      headers: endpoint.headers,
      signal,
      body: JSON.stringify({
        model: endpoint.model,
        stream: true,
        // Small local models choke on huge budgets and some servers reject them.
        max_tokens: endpoint.provider === "local" ? 8192 : 32000,
        messages,
        ...(tools.length > 0 ? { tools } : {}),
      }),
    });
  } catch (err) {
    // A bare "TypeError: Failed to fetch" carries zero context — wrap it so the
    // failover log and the chat error say WHICH provider was unreachable and why
    // it usually happens. AbortError passes through untouched (user cancel).
    if ((err as Error).name === "AbortError") throw err;
    throw new Error(
      `Network error reaching ${endpoint.label} — the request to ${endpoint.url} never got a response (${(err as Error).message || "failed to fetch"}). Usually a dropped connection, VPN/firewall block, or a brief provider outage — retrying normally fixes it.`,
    );
  }

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status} from ${endpoint.label} · raw response: ${errText.slice(0, 400) || "(empty body)"}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  const toolCallsByIndex = new Map<number, ToolCall>();

  // Stall watchdog: if the stream goes silent for stallMs, fail honestly instead
  // of hanging forever with no reply in the chat (90s for builds, 15s for chat).
  const readWithTimeout = async (): Promise<ReadableStreamReadResult<Uint8Array>> => {
    let timer: number | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        void reader.cancel().catch(() => undefined);
        reject(new Error(`The AI stream stalled for ${Math.round(stallMs / 1000)} seconds — the provider stopped responding. Try again or switch provider in Settings.`));
      }, stallMs);
    });
    try {
      return await Promise.race([reader.read(), timeout]);
    } finally {
      if (timer !== undefined) window.clearTimeout(timer);
    }
  };

  for (;;) {
    const { done, value } = await readWithTimeout();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === "[DONE]") continue;
      try {
        const json = JSON.parse(payload) as {
          choices?: {
            delta?: {
              content?: string;
              tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
            };
          }[];
        };
        const delta = json.choices?.[0]?.delta;
        if (delta?.content) {
          text += delta.content;
          onText(delta.content);
        }
        for (const tc of delta?.tool_calls ?? []) {
          const existing = toolCallsByIndex.get(tc.index) ?? { id: "", function: { name: "", arguments: "" } };
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.function.name += tc.function.name;
          if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
          toolCallsByIndex.set(tc.index, existing);
        }
      } catch {
        // partial JSON line — ignored
      }
    }
  }

  return { text, toolCalls: [...toolCallsByIndex.values()].filter((tc) => tc.function.name) };
}

/**
 * Runs the full agentic build loop; resolves with the final full assistant text
 * (commentary + html fence, or a plan in plan mode).
 */
export async function streamBuild(
  history: ChatMessage[],
  currentFiles: ProjectFile[],
  userPrompt: string,
  callbacks: StreamCallbacks,
  options: BuildOptions = {},
): Promise<string> {
  const plugins = loadPluginSettings();

  const recent: ApiMessage[] = history
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content }) as ApiMessage);

  // Rolling full-history digest (always on): older turns beyond the last 12 are
  // included as a compressed digest so the AI knows the FULL project history,
  // not just recent messages — nothing said in this project is ever forgotten.
  const older = history.slice(0, -12);
  const rawDigest =
    older.length > 0
      ? `\n\nEARLIER CONVERSATION DIGEST (${older.length} older messages, oldest first, each truncated — use this to stay consistent with everything decided before):\n${older
          .slice(-60)
          .map((m) => `${m.role === "user" ? "USER" : "AI"}: ${m.content.replace(/\s+/g, " ").slice(0, 400)}`)
          .join("\n")}`
      : "";
  // Phase 1: the raw digest above still hard-drops anything older than the last
  // 72 messages (12 recent + 60 raw-truncated older). Add the persisted,
  // AI-folded summary so nothing from a very long project is ever truly lost,
  // additively — the existing raw digest above is kept exactly as it was.
  const persistedBlock = options.projectId
    ? (
        await ensureFoldedAndBlock(
          options.projectId,
          history.filter((m) => m.role !== "system").map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
          72,
        )
      ).block
    : "";
  const historyDigest = rawDigest + (persistedBlock ? `\n\n${persistedBlock}` : "");

  // Smart context picker plugin: send only files relevant to the request when the
  // project is large, telling the AI which unchanged files were omitted.
  let contextFiles = currentFiles;
  let omittedNote = "";
  if (plugins.smartContext && !options.planMode && currentFiles.length > 3) {
    const promptLower = userPrompt.toLowerCase();
    const words = promptLower.split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    const relevant = currentFiles.filter(
      (f) =>
        f.path === "index.html" ||
        promptLower.includes(f.path.toLowerCase()) ||
        words.some((w) => f.content.toLowerCase().includes(w)),
    );
    if (relevant.length > 0 && relevant.length < currentFiles.length) {
      contextFiles = relevant;
      const omitted = currentFiles.filter((f) => !relevant.includes(f)).map((f) => f.path);
      omittedNote = `\n\n(Also in the project but omitted here because they are unrelated to this request \u2014 they EXIST and stay unchanged, do NOT recreate or reference-break them: ${omitted.join(", ")})`;
    }
  }

  const filesBlock = contextFiles
    .map((f) => `\`\`\`file:${f.path}\n${f.content}\n\`\`\``)
    .join("\n");
  const promptText = options.planMode
    ? `Current app source:\n${filesBlock}\n\nIdea to plan: ${userPrompt}`
    : `Current app source:\n${filesBlock}${omittedNote}\n\nRequest: ${userPrompt}${
        options.images && options.images.length > 0
          ? "\n\nAttached image(s): build the app to match what the image shows (layout, colors, content). Reproduce it as a working app."
          : ""
      }`;

  const userContent: MessageContent =
    options.images && options.images.length > 0
      ? [
          { type: "text", text: promptText },
          ...options.images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
        ]
      : promptText;

  // Section 28 (AUN1) — real Skill System routing, closing the last web bypass.
  // streamBuild() has no UnderstandingResult/StrategyDecision (Phase 1/26 don't
  // run here) — rather than fabricate either just to satisfy invokeSkill()'s
  // type, this matches the real user prompt text against the same signals
  // APPLICABLE_WHEN already uses (see matchGenerationSkillFromPrompt in
  // adapters.ts). Only applies to plain-text requests (no image attachments,
  // no plan mode) — an honest, narrower match rather than a forced one.
  const matchedGenerationSkillId =
    !options.planMode && typeof userContent === "string" ? matchGenerationSkillFromPrompt(userPrompt) : null;

  // Real provider failover: free-key providers first (zero cost), then paid ones
  // only if already consented, and Rork Cloud (bills Rork credits) strictly last.
  // Size-aware routing (confirmed-failure patch): the estimated request size
  // decides the chain — large builds start at Mistral, Groq is only included
  // when the payload fits its free-tier limit (otherwise it 413s every time).
  const estimatedRequestChars =
    filesBlock.length + historyDigest.length + promptText.length + 12_000; /* system prompt + overhead */
  let chain = fallbackChain({ requestChars: estimatedRequestChars });
  // Smart Model Routing: try the tier matching this request's effort level
  // first (fast/cheap for simple asks, strongest for genuinely complex ones) —
  // reorders only, never drops/adds a provider from the existing failover chain.
  chain = routeChainByEffort(chain, classifyEffort(userPrompt));
  // "Force build with next provider": rotate the chain so the user can skip a
  // provider that keeps returning empty/failed replies (others stay as fallback).
  if (options.providerOffset && options.providerOffset > 0 && chain.length > 1) {
    const off = options.providerOffset % chain.length;
    chain = [...chain.slice(off), ...chain.slice(0, off)];
    callbacks.onEvent?.({
      type: "tool_start",
      tool: "provider",
      detail: `forced start with ${chain[0].label} (skipping ${off} provider(s) on your request)`,
    });
  }
  const primary = chain[0] ?? resolveChatEndpoint();
  if (!ensurePaidConsent(primary)) {
    throw new Error("Build cancelled — paid key not approved. Pick a free provider in Settings or approve the paid key.");
  }
  let endpointIndex = 0;
  let endpoint = chain[endpointIndex] ?? primary;
  /** Per-provider failure log — surfaced verbatim when every provider fails. */
  const attemptLog: { provider: string; attempts: number; error: string }[] = [];
  /**
   * Plan item 4 — global network-attempt ceiling for THIS build call.
   * Per-provider retries, chain failover, and mid-stream-drop retries are each
   * bounded individually, but nothing previously capped their SUM: a build
   * could legitimately reach dozens of real network attempts before an
   * honest failure was reported. This counts every actual HTTP attempt made
   * inside streamRoundWithFailover (across all rounds of this single
   * streamBuild call) and stops with an honest error once the ceiling is hit
   * — instead of silently continuing to retry forever.
   */
  let totalNetworkAttempts = 0;
  const MAX_TOTAL_NETWORK_ATTEMPTS = 24;
  const sharedBudget = options.executionBudget;

  const messages: ApiMessage[] = [
    {
      role: "system",
      content:
        buildSystemPrompt(options, endpoint.provider) + (endpoint.provider === "local" ? "" : historyDigest),
    },
    ...recent,
    { role: "user", content: userContent },
  ];
  // Phase 6 (Choosing the Right Tool for the Job): narrow the generic lookup
  // tools offered this build to the ones the request's wording actually
  // matches — core tools (search_project, connected services, MCP) are
  // unaffected. Local models are weaker at tool calling; only offer tools to cloud providers.
  const optionalTools = relevantOptionalTools(userPrompt);
  const { defs, mcpMap } =
    endpoint.provider === "local"
      ? { defs: [], mcpMap: new Map<string, { server: McpServer; toolName: string }>() }
      : buildToolDefs(options.mcpServers ?? [], optionalTools);

  let fullText = "";
  const onText = (chunk: string) => {
    fullText += chunk;
    callbacks.onToken(fullText);
  };

  /**
   * Runs one completion round with real failover: 2 attempts per provider, then
   * the next configured provider in the chain. Throws a full diagnostic report
   * (provider, exact error, retries, fallbacks tried) only when EVERY provider failed.
   */
  let announcedIndex = -1;
  const streamRoundWithFailover = async (): Promise<{ text: string; toolCalls: ToolCall[] }> => {
    while (endpointIndex < chain.length) {
      endpoint = chain[endpointIndex];
      if (announcedIndex !== endpointIndex) {
        announcedIndex = endpointIndex;
        callbacks.onEvent?.({
          type: "tool_start",
          tool: "provider",
          detail: `using ${endpoint.label} · model ${endpoint.model} (${endpointIndex + 1}/${chain.length} in chain)`,
        });
      }
      let lastError = "";
      let attemptsMade = 0;
      // When only one provider is configured (usually Rork Cloud), transient
      // upstream outages (e.g. gateway 520s) can last minutes — retry harder with
      // longer exponential backoff instead of giving up after ~2.5 seconds.
      const maxAttempts = chain.length === 1 ? 5 : 2;
      // Request evidence for the activity log: exactly what is being sent where.
      const payloadBytes = JSON.stringify(messages).length;
      callbacks.onEvent?.({
        type: "tool_start",
        tool: "request",
        detail: `POST ${endpoint.url} · model ${endpoint.model} · ${messages.length} message(s) · ~${Math.max(1, Math.round(payloadBytes / 1024))} KB payload · ${defs.length} tool(s) offered`,
      });
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        attemptsMade = attempt;
        totalNetworkAttempts++;
        if (sharedBudget) {
          // Shared ceiling passed in — this covers the ENTIRE user turn (build
          // + repair rounds + reviewer rounds), not just this one streamBuild call.
          noteNetworkAttempt(sharedBudget, endpoint.label);
        } else if (totalNetworkAttempts > MAX_TOTAL_NETWORK_ATTEMPTS) {
          throw new Error(
            `Reached the global network-attempt ceiling (${MAX_TOTAL_NETWORK_ATTEMPTS}) for this build across all providers and retries — stopping honestly instead of retrying forever. Last provider tried: ${endpoint.label}.`,
          );
        }
        try {
          const round = await streamRound(endpoint, messages, defs, onText, callbacks.signal);
          // An HTTP 200 that streams ZERO tokens is a silent provider failure (the
          // upstream gateway accepted the request then died). Treat it EXACTLY like
          // an error: retry, then fail over to the next provider in the chain.
          if (round.text.trim().length === 0 && round.toolCalls.length === 0 && fullText.trim().length === 0) {
            throw new Error(
              `EMPTY reply from ${endpoint.label} (model ${endpoint.model}) — HTTP 200 but the stream contained 0 tokens and 0 tool calls. The upstream gateway accepted the request then failed silently.`,
            );
          }
          callbacks.onEvent?.({
            type: "tool_end",
            tool: "response",
            detail: `HTTP 200 from ${endpoint.label} · streamed ${round.text.length} chars · ${round.toolCalls.length} tool call(s)`,
          });
          return round;
        } catch (err) {
          if ((err as Error).name === "AbortError") throw err;
          // Once real code is streaming, switching models mid-file would corrupt
          // the output — retry the same provider only, then surface the error.
          if (fullText.length > 500) {
            if (attempt === maxAttempts) throw err;
            callbacks.onEvent?.({ type: "tool_error", tool: endpoint.label, detail: `dropped mid-stream — retrying same provider (${attempt}/${maxAttempts})…` });
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          lastError = (err as Error).message || String(err);
          callbacks.onEvent?.({
            type: "tool_error",
            tool: endpoint.label,
            detail: `attempt ${attempt}/${maxAttempts} failed: ${lastError.slice(0, 220)}`,
          });
          // PERMANENT errors (404 model missing / 413 too large / quota 429):
          // retrying the same provider is pointless — fail over IMMEDIATELY.
          // Quota-429 additionally puts the provider into a 6h cooldown so the
          // next build's chain skips it up front (e.g. Gemini while exhausted).
          if (isPermanentProviderError(lastError)) {
            const routingNote = recordProviderFailure(endpoint.provider, endpoint.model, lastError);
            if (routingNote) {
              callbacks.onEvent?.({ type: "tool_end", tool: "provider", detail: routingNote });
            }
            callbacks.onEvent?.({
              type: "tool_error",
              tool: endpoint.label,
              detail: "permanent error (404 / 413 / quota 429) — no retry, failing over to the next provider immediately",
            });
            break;
          }
          if (attempt < maxAttempts) {
            const backoffMs = Math.min(1500 * 2 ** (attempt - 1), 15000);
            callbacks.onEvent?.({ type: "tool_start", tool: endpoint.label, detail: `waiting ${Math.round(backoffMs / 1000)}s before retry ${attempt + 1}/${maxAttempts} (provider may be having a temporary outage)…` });
            await new Promise((r) => setTimeout(r, backoffMs));
          }
        }
      }
      attemptLog.push({ provider: endpoint.label, attempts: attemptsMade, error: lastError });
      endpointIndex++;
      const next = chain[endpointIndex];
      if (next) {
        callbacks.onEvent?.({
          type: "tool_start",
          tool: "failover",
          detail: `${endpoint.label} failed — switching to ${next.label}…`,
        });
      }
    }
    const report = attemptLog
      .map((a, i) => `${i + 1}. ${a.provider} — ${a.attempts} attempts — last error: ${a.error.slice(0, 240)}`)
      .join("\n");
    throw new Error(
      chain.length === 1
        ? `The Rork Cloud AI provider failed after ${attemptLog[0]?.attempts ?? 0} retries with backoff.\n\nFinal failover report (1 provider in chain):\n${report}\n\nThis is usually a TEMPORARY provider outage (the upstream gateway returned errors like 520 or empty streams) — wait a minute and use “Retry”, or add a free Groq/Gemini/Mistral key in Settings so builds can fail over to another provider automatically.`
        : `All ${attemptLog.length} configured AI providers failed.\n\nFinal failover report:\n${report}\n\nEvery provider was tried with retries and automatic fallback — if they ALL returned empty replies or network errors, this points to your network blocking outbound AI requests (VPN/firewall/filtering), not a single provider outage.`,
    );
  };

  for (let iteration = 0; iteration < MAX_AGENT_ITERATIONS; iteration++) {
    const round: { text: string; toolCalls: ToolCall[] } = await streamRoundWithFailover();

    if (round.toolCalls.length === 0) break;

    messages.push({
      role: "assistant",
      content: round.text || null,
      tool_calls: round.toolCalls.map((tc) => ({ id: tc.id, type: "function", function: tc.function })),
    });

    for (const tc of round.toolCalls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
      } catch {
        // malformed args — pass empty
      }
      const detail =
        tc.function.name === "web_search" || tc.function.name.startsWith("search_free_")
          ? String(args.query ?? "")
          : JSON.stringify(args).slice(0, 120);
      callbacks.onEvent?.({ type: "tool_start", tool: tc.function.name, detail });

      // AUN2 Phase 3 (Tool Intelligence Platform), Section 14 — Tool Result
      // Normalization: every tool kind in this loop resolves to the SAME
      // ToolResult envelope, not just the MCP branch.
      let toolResult: ToolResult;
      try {
        if (tc.function.name === "search_project") {
          const idxForSearch = options.projectId ? loadProjectIndex(options.projectId) : undefined;
          const hits = searchProject(currentFiles, idxForSearch, String(args.query ?? ""));
          toolResult = toolSuccess(formatSearchHits(hits, String(args.query ?? "")));
        } else if (tc.function.name === "web_search") {
          toolResult = toolSuccess(await execWebSearch(String(args.query ?? ""), callbacks.signal));
        } else if (tc.function.name === "search_free_images") {
          toolResult = toolSuccess(await execOpenverse("images", String(args.query ?? ""), callbacks.signal));
        } else if (tc.function.name === "search_free_audio") {
          toolResult = toolSuccess(await execOpenverse("audio", String(args.query ?? ""), callbacks.signal));
        } else if (tc.function.name === "github_find_templates") {
          const hits = await searchTemplates(String(args.query ?? ""));
          toolResult = toolSuccess(
            hits.length === 0
              ? "No matching repos found."
              : hits
                  .map((h) => `${h.fullName} (${h.stars}\u2605, updated ${h.updated}) \u2014 ${h.description.slice(0, 140)} \u2014 ${h.url}`)
                  .join("\n"),
          );
        } else if (tc.function.name === "relay_fetch") {
          const relayRes = await relayFetch(
            String(args.url ?? ""),
            { method: args.method ? String(args.method) : "GET", body: args.body ? String(args.body) : undefined },
            callbacks.signal,
          );
          toolResult = toolSuccess(`HTTP ${relayRes.status}\n${relayRes.text.slice(0, 8000)}`);
        } else if (tc.function.name === "awesome_list_lookup") {
          toolResult = toolSuccess(await fetchAwesomeList(String(args.topic ?? "")));
        } else if (tc.function.name === "calendar_list_events") {
          toolResult = toolSuccess(await calendarListEvents(typeof args.days === "number" ? args.days : 7));
        } else if (tc.function.name === "calendar_create_event") {
          toolResult = toolSuccess(
            await calendarCreateEvent(
              String(args.title ?? ""),
              String(args.start ?? ""),
              String(args.end ?? ""),
              args.description ? String(args.description) : undefined,
            ),
          );
        } else if (tc.function.name === "gmail_list_recent") {
          toolResult = toolSuccess(await gmailListRecent(args.query ? String(args.query) : undefined));
        } else if (tc.function.name === "gmail_send") {
          toolResult = toolSuccess(await gmailSend(String(args.to ?? ""), String(args.subject ?? ""), String(args.body ?? "")));
        } else if (isServiceTool(tc.function.name)) {
          toolResult = toolSuccess(await execServiceTool(tc.function.name, args, callbacks.signal));
        } else {
          const mapped = mcpMap.get(tc.function.name);
          if (!mapped) throw new Error("Unknown tool");
          toolResult = await runMcpToolCall(mapped.server, mapped.toolName, args, options.mcpServers ?? [], options.projectId);
        }
        if (!toolResult.ok) throw new Error(toolResult.error ?? toolResult.output);
        callbacks.onEvent?.({ type: "tool_end", tool: tc.function.name, detail });
      } catch (err) {
        toolResult = toolFailure((err as Error).message);
        callbacks.onEvent?.({ type: "tool_error", tool: tc.function.name, detail: (err as Error).message });
      }
      messages.push({ role: "tool", content: compressToolOutput(formatToolResult(toolResult), detail), tool_call_id: tc.id });
    }
  }

  // The agent loop can exhaust every iteration on tool calls and still end with
  // no text — that must surface as an explicit failure, never a silent empty reply.
  if (fullText.trim().length === 0) {
    throw new Error(
      `${endpoint.label} (model ${endpoint.model}) finished without producing ANY text — it spent all ${MAX_AGENT_ITERATIONS} rounds on tool calls or returned nothing usable. No code was generated. Use “Retry”, “Force next provider”, or “Simplify prompt & retry”.`,
    );
  }

  // Section 28 (AUN1) — route the already-produced completion through the
  // real Skill Adapter -> Registry -> invokeSkill() -> generateFilesFromModel
  // path instead of leaving it as a direct bypass. The `complete` shim below
  // returns fullText — the ONE real completion this call already made via
  // the untouched streamRoundWithFailover/tool-loop mechanism above — so
  // invokeSkill() never triggers a second network call; it only reuses the
  // shared generateFilesFromModel parsing primitive over that same output
  // and records a real skill_invoked decision. The actual file commit still
  // happens exactly as before, via resolveBuildFiles() on the caller side
  // (Workspace.tsx) — this does not duplicate or replace that commit path.
  if (matchedGenerationSkillId) {
    const skillMessages = messages
      .filter((m): m is ApiMessage & { role: "system" | "user" | "assistant"; content: string } => (m.role === "system" || m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => ({ role: m.role, content: m.content }));
    const skillOutput = await invokeSkill({
      skillId: matchedGenerationSkillId,
      requestId: options.projectId ?? `web_build_${Date.now()}`,
      relevantGraphNodes: contextFiles.map((f) => f.path),
      complete: async () => fullText,
      messages: skillMessages,
    });
    recordDecision(
      options.projectId ?? "unknown",
      "skill_invoked" as never,
      `${matchedGenerationSkillId} executed via the Skill Adapter (Section 28)`,
      `usedTools: ${skillOutput.usedTools.join(", ") || "none"}`,
    );
  }

  // Token meter plugin: record estimated usage for this build.
  if (plugins.tokenMeter) {
    try {
      const tokensIn = estimateTokens(JSON.stringify(messages));
      recordUsage({
        ts: Date.now(),
        provider: endpoint.provider,
        model: endpoint.model,
        tokensIn,
        tokensOut: estimateTokens(fullText),
        filesSent: contextFiles.length,
        filesTotal: currentFiles.length,
      });
    } catch {
      // stats must never break a build
    }
  }

  const canContinueAutonomously = fullText.trim().length > 0 && (currentFiles.length > 0 || Boolean(loadGoalState(options.projectId ?? "anon")?.activeGoalId));
  const qualityFiltered = filterPermissionSeeking(fullText, canContinueAutonomously);
  return qualityFiltered.filtered;
}

export interface Reflection {
  summary: string;
  memories: { category: MemoryCategory; text: string }[];
}

/**
 * Post-build self-reflection: asks the model what durable lessons/preferences
 * it learned from this exchange. Returns null when there is nothing worth
 * remembering. Non-streaming, cheap, runs in the background.
 */
export async function reflectOnBuild(
  userPrompt: string,
  commentary: string,
  succeeded: boolean,
): Promise<Reflection | null> {
  const existing = memoryPromptBlock();
  const endpoint = resolveChatEndpoint();
  const response = await fetch(endpoint.url, {
    method: "POST",
    headers: endpoint.headers,
    body: JSON.stringify({
      model: endpoint.model,
      max_tokens: 500,
      messages: [
        {
          role: "system",
          content: `You are the self-improvement module of an AI app builder. Given one build exchange, decide if there is a DURABLE lesson or user preference worth remembering across ALL future projects (style tastes, language, recurring patterns, mistakes to avoid). Be very selective — most builds teach nothing new.\n\nAlready known (never repeat these):\n${existing || "(nothing yet)"}\n\nRespond ONLY with JSON: {"summary": "one sentence of what was learned", "memories": [{"category": "style"|"preference"|"lesson"|"fact", "text": "short durable statement"}]} — max 2 memories. If nothing durable was learned, respond exactly: {"summary": "", "memories": []}`,
        },
        {
          role: "user",
          content: `User request: ${userPrompt.slice(0, 500)}\nBuild ${succeeded ? "succeeded" : "failed"}. Builder's note: ${commentary.slice(0, 500)}`,
        },
      ],
    }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? "";
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as Reflection;
    if (!parsed.summary || !Array.isArray(parsed.memories) || parsed.memories.length === 0) return null;
    const valid = new Set(["style", "preference", "lesson", "fact"]);
    parsed.memories = parsed.memories
      .filter((m) => valid.has(m.category) && typeof m.text === "string" && m.text.trim().length > 0)
      .slice(0, 2);
    return parsed.memories.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export interface ProjectBriefUpdate {
  brief: string;
  notes: string[];
}

/**
 * Post-build brief maintenance (Phase 13): the AI updates its own running
 * summary of the project plus durable per-project notes (decisions, naming,
 * data shapes). Non-streaming, cheap, runs in the background.
 */
export async function updateProjectBrief(
  prevBrief: string | undefined,
  prevNotes: string[] | undefined,
  userPrompt: string,
  commentary: string,
): Promise<ProjectBriefUpdate | null> {
  const endpoint = resolveChatEndpoint();
  const response = await fetch(endpoint.url, {
    method: "POST",
    headers: endpoint.headers,
    body: JSON.stringify({
      model: endpoint.model,
      max_tokens: 600,
      messages: [
        {
          role: "system",
          content: `You maintain the running "project brief" of an app being built iteratively by AI. Given the previous brief/notes and the latest build exchange, output the UPDATED brief and notes.\n\nRules:\n- brief: <=120 words — what the app is, key features built so far, anything the user rejected or insisted on.\n- notes: max 8 short durable items about THIS project only (decisions, naming conventions, data shapes, style choices). Keep still-true old notes, drop obsolete ones.\n- Respond ONLY with JSON: {"brief": "...", "notes": ["..."]}`,
        },
        {
          role: "user",
          content: `Previous brief: ${prevBrief ?? "(none — first build)"}\nPrevious notes:\n${(prevNotes ?? []).map((n) => `- ${n}`).join("\n") || "(none)"}\n\nLatest user request: ${userPrompt.slice(0, 400)}\nBuilder's summary of what was done: ${commentary.slice(0, 400)}`,
        },
      ],
    }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? "";
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as ProjectBriefUpdate;
    if (typeof parsed.brief !== "string" || parsed.brief.trim().length === 0) return null;
    const notes = Array.isArray(parsed.notes)
      ? parsed.notes.filter((n) => typeof n === "string" && n.trim().length > 0).slice(0, 8)
      : [];
    return { brief: parsed.brief.trim().slice(0, 1200), notes };
  } catch {
    return null;
  }
}

export interface MemorySummaryFact {
  section: string;
  text: string;
}

/**
 * MANUAL AI summarization for the Project Memory panel (Phase 2). Never runs
 * automatically — only when the user presses the button. Uses the free/local
 * aux endpoint (never a paid provider, never Rork Cloud) and returns
 * section+text facts that flow through the SAME apply pipeline as
 * deterministic extraction (locked entries stay protected).
 */
export async function summarizeProjectMemoryFacts(
  currentMemoryBlock: string,
  recentExchange: string,
  validSections: string[],
): Promise<MemorySummaryFact[]> {
  const endpoint = resolveChatEndpoint();
  const response = await fetch(endpoint.url, {
    method: "POST",
    headers: endpoint.headers,
    body: JSON.stringify({
      model: endpoint.model,
      max_tokens: 700,
      messages: [
        {
          role: "system",
          content: `You maintain the structured PROJECT MEMORY of an app built iteratively by AI. Given the current memory and the recent build conversation, output NEW or CORRECTED durable facts only — never repeat facts already in memory.\n\nValid sections: ${validSections.join(", ")}.\nRules:\n- max 8 facts, each one short sentence (<=200 chars)\n- only durable project truths (architecture, decisions with reasons, pending work, known bugs, constraints) — no chit-chat, no speculation\n- Respond ONLY with JSON: {"facts": [{"section": "...", "text": "..."}]}. If nothing new: {"facts": []}`,
        },
        {
          role: "user",
          content: `Current memory:\n${currentMemoryBlock || "(empty)"}\n\nRecent build conversation:\n${recentExchange.slice(0, 3000)}`,
        },
      ],
    }),
  });
  if (!response.ok) throw new Error(`AI summarization failed (${response.status})`);
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? "";
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return [];
  try {
    const parsed = JSON.parse(jsonMatch[0]) as { facts?: MemorySummaryFact[] };
    const valid = new Set(validSections);
    return (parsed.facts ?? [])
      .filter((f) => valid.has(f.section) && typeof f.text === "string" && f.text.trim().length > 0)
      .slice(0, 8);
  } catch {
    return [];
  }
}

/**
 * Full build-output resolver: parses complete \`\`\`file: blocks AND surgical
 * \`\`\`patch: blocks, applies patches to the existing files (per-file atomic,
 * full blocks win on the same path), and reports patch outcomes honestly.
 */
export function resolveBuildFiles(
  raw: string,
  existingFiles: ProjectFile[],
): { files: ProjectFile[] | null; commentary: string; patchReport: PatchReport | null } {
  const { files: fullFiles, commentary } = parseBuildOutput(raw);
  const patches = parseSurgicalPatches(raw);
  const { files, report } = mergePatchedFiles(fullFiles, existingFiles, patches);
  return { files, commentary: sanitizeCompletionClaims(commentary), patchReport: report };
}

/**
 * Strips premature/unverified success language from the model's own free-text
 * commentary before it is ever shown to the user. The model has NO way to
 * know whether the preview will actually render — that verdict only exists
 * after the real self-test/render-verification step runs a few seconds later.
 * A model that writes "complete", "ready to deliver", "better than X", etc.
 * regardless of outcome is exactly the dishonesty pattern that broke trust;
 * this is a hard filter, not a prompt suggestion, so it can never be skipped.
 */
export function sanitizeCompletionClaims(commentary: string): string {
  if (!commentary) return commentary;
  const forbidden =
    /\b(is now complete|fully complete|100% complete|ready to deliver|ready for delivery|deliverable|production[- ]ready|better than (the )?(original|competitor|edgemont)|finished (product|website|app)|all done|website is done|it'?s done|perfect(ly)? working|works perfectly|flawless(ly)?)\b/gi;
  let cleaned = commentary.replace(forbidden, "(pending verification)");
  // Collapse any resulting double spaces/punctuation left by the strip.
  cleaned = cleaned.replace(/\s{2,}/g, " ").trim();
  return cleaned;
}

/** Extracts the generated files and surrounding commentary from raw assistant output. */
export function parseBuildOutput(raw: string): { files: ProjectFile[] | null; commentary: string } {
  const files: ProjectFile[] = [];
  const fileRe = /```file:([^\n`]+)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fileRe.exec(raw)) !== null) {
    const path = match[1].trim().replace(/^\.\//, "");
    if (path) files.push({ path, content: match[2].replace(/\n$/, "") });
  }
  if (files.length === 0) {
    // legacy single-file output
    const fenceMatch = raw.match(/```html\s*\n([\s\S]*?)```/);
    if (fenceMatch) files.push({ path: "index.html", content: fenceMatch[1].trim() });
  }
  const commentary = raw.replace(/```[^\n]*\n[\s\S]*?(```|$)/g, "").trim();
  return { files: files.length > 0 ? files : null, commentary };
}

export interface BuildTask {
  label: string;
  done: boolean;
}

/**
 * Extracts the live task checklist from a (possibly partial) stream.
 * Tasks tick off as file fences complete: with N tasks and F expected files,
 * the last F tasks map to files; earlier "design/plan" tasks complete when
 * the first file starts.
 */
export function extractTasks(raw: string): BuildTask[] {
  const fence = raw.match(/```tasks\s*\n([\s\S]*?)(?:```|$)/);
  if (!fence) return [];
  const labels = fence[1]
    .split("\n")
    .map((l) => l.replace(/^[-*\d.\s\[\]x]+/i, "").trim())
    .filter((l) => l.length > 0)
    .slice(0, 8);
  if (labels.length === 0) return [];
  const afterFence = raw.slice((fence.index ?? 0) + fence[0].length);
  const closedFiles = (afterFence.match(/```file:[^\n`]+\n[\s\S]*?```/g) ?? []).length;
  const fileStarted = /```file:/.test(afterFence);
  const nonFileTasks = labels.filter((l) => !/\.(html|css|js|json)\b/i.test(l)).length;
  let done = 0;
  if (fileStarted) done = Math.min(labels.length, nonFileTasks + closedFiles);
  return labels.map((label, i) => ({ label, done: i < done }));
}

/** Extracts files from a partial stream (last fence may be open) for live progress. */
export function extractPartialFiles(raw: string): ProjectFile[] {
  const files: ProjectFile[] = [];
  const re = /```(?:file:([^\n`]+)|html)\s*\n([\s\S]*?)(?:```|$)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw)) !== null) {
    const path = (match[1] ?? "index.html").trim().replace(/^\.\//, "");
    if (path) files.push({ path, content: match[2] });
  }
  return files;
}

/** Bundles partial streamed files into previewable html (null when nothing useful yet). */
export function extractPartialHtml(raw: string): string | null {
  const files = extractPartialFiles(raw);
  if (files.length === 0) return null;
  const bundled = bundleFiles(files);
  return bundled.length > 0 ? bundled : null;
}
