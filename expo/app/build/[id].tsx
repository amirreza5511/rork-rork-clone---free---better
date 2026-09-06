import { Stack, useLocalSearchParams } from "expo-router";
import { Brain, Clock, Code2, MessageCircle, Send, Smartphone, UploadCloud } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import Colors from "@/constants/colors";
import { publishFromPhone } from "@/lib/companion";
import { useCompanion } from "@/lib/CompanionContext";
import { addMemoryEntry, loadMemory, relevantEntries, recordFeedbackSignal, type ProjectMemory } from "@/lib/buildMemory";
import { verifyFileFunctionality } from "@/lib/functionalVerification";
import { verifyAllDomains, formatDomainVerdicts } from "@/lib/verificationDomains";
import { isWholeProjectInspectionRequest, inspectWholeProject, inspectWholeProjectDeep, formatWholeProjectInspection } from "@/lib/pageInspection";
import { evaluateCompletionClaim, buildCompletionGateInstruction } from "@/lib/completionGate";
import { evaluateWebsiteCompletion, buildWebsiteCompletionInstruction } from "@/lib/websiteCompletionStandard";
import { classifyWebsiteArchetype } from "@/lib/websiteIntelligence";
import { understandWebsiteProject } from "@/lib/websiteProjectUnderstanding";
import { buildWebsitePlan } from "@/lib/websitePlanningEngine";
import { newChatMessage, runBuildChat } from "@/lib/buildEngine";
import type { BuildProject, ProjectFile } from "@/lib/buildProjects";
import { bundlePreviewHtml, loadProject, mergeFiles, saveProject } from "@/lib/buildProjects";
import { refreshProjectIndex } from "@/lib/projectIndex";
import { classifyVerification, formatVerification } from "@/lib/buildVerification";
import { assessRepairRisk, computeRepairConfidence, formatRepairConfidence } from "@/lib/repairRiskConfidence";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { recordCodeChange } from "@/lib/codeChangeMemory";
import { recordProcedure } from "@/lib/semanticProceduralMemory";
import { recordEpisode } from "@/lib/conversationEpisodicMemory";
import { updateBuildSession, resumeBuildSession } from "@/lib/buildSession";
import {
  beginRound,
  buildDebugPrompt,
  createDebugSession,
  decideDebugAction,
  formatDebugReport,
  recordVerification,
  type Diagnosis,
  type DebugSession,
} from "@/lib/selfDebug";
import { invokeSkillDirect } from "@/lib/reasoningCore/skills/registry";
import { connectDefault, loadMcpServers, MCP_DEFAULTS, type McpServer } from "@/lib/mcp";
import { computeAllowance, formatBudgetStop, type EffortAllowance } from "@/lib/effortBudget";
import type { BuildEvent } from "@/lib/buildEngine";
import { checkRegression, shouldAutoRevert } from "@/lib/regressionCheck";
import { recordDecision, loadTimeline, type DecisionTimeline } from "@/lib/decisionTimeline";
import { deployTo, lastGoodDeploy, rollbackDeploy, availableDeployTargets, type DeployTarget } from "@/lib/deployTargets";
import { computeSuccessMetrics, formatDuration } from "@/lib/successMetrics";
import { recordFixLesson, recordPrereleaseFixLesson, recordRegressionLesson } from "@/lib/lessonExtraction";
import { findRelevantLessons, formatProactiveLessons } from "@/lib/proactiveLessons";
import { recordRuntimeStage, finishRuntimeRun, reconcileStaleRuns } from "@/lib/runtimeCoordinator";
import { loadCheckpoints, saveCheckpoints, recordCheckpoint } from "@/lib/checkpoints";

/**
 * Phase 18 evidence bridge: injected into the preview WebView so the phone
 * gets REAL runtime evidence for the first time (window.onerror + console
 * overrides), posted back to RN via postMessage. Mirrors web's iframe
 * postMessage bridge (Workspace.tsx).
 */
const EVIDENCE_BRIDGE = [
  "(function(){",
  "function send(type, payload){ try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: type, payload: payload })); } catch(e){} }",
  "window.onerror = function(message, source, lineno, colno, error){",
  "  send('error', String(message) + (source ? ' [' + source.split('/').pop() + ':' + lineno + ']' : ''));",
  "  return false;",
  "};",
  "window.addEventListener('unhandledrejection', function(e){",
  "  send('error', 'Unhandled promise rejection: ' + (e.reason && e.reason.message ? e.reason.message : String(e.reason)));",
  "});",
  "['log','info','warn','error'].forEach(function(level){",
  "  var orig = console[level];",
  "  console[level] = function(){",
  "    var msg = Array.prototype.slice.call(arguments).map(function(a){ try { return typeof a === 'string' ? a : JSON.stringify(a); } catch(e){ return String(a); } }).join(' ');",
  "    send('console', { level: level, message: msg });",
  "    orig && orig.apply(console, arguments);",
  "  };",
  "});",
  "setTimeout(function(){",
  "  var hasContent = document.body && document.body.innerText && document.body.innerText.trim().length > 0;",
  "  var hasVisibleEl = document.body && document.body.children && document.body.children.length > 0;",
  "  send('white-screen-check', !hasContent && !hasVisibleEl);",
  "}, 900);",
  "true;",
  "})();",
].join("\n");

const P = Colors.palette;

type Stage = "idle" | "thinking" | "writing" | "checking";

const STAGE_LABEL: Record<Stage, string> = {
  idle: "",
  thinking: "Thinking…",
  writing: "Writing files…",
  checking: "Checking result…",
};

/** The real phone build chat — same memory + build loop as the studio, running standalone on-device. */
export default function BuildProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = typeof id === "string" ? id : "";
  const [project, setProject] = useState<BuildProject | null>(null);
  const [memory, setMemory] = useState<ProjectMemory | null>(null);
  const [tab, setTab] = useState<"chat" | "preview" | "files" | "memory" | "timeline">("chat");
  const [timeline, setTimeline] = useState<DecisionTimeline | null>(null);
  const [input, setInput] = useState<string>("");
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lastRecalled, setLastRecalled] = useState<string[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServer[]>([]);
  const [connectingMcp, setConnectingMcp] = useState<string | null>(null);
  // Phase 22: an honest, real progress trail — events fire exactly when each
  // real step happens (recall, tool call, delegation, generation, parsing).
  const [buildEvents, setBuildEvents] = useState<BuildEvent[]>([]);
  const [publishing, setPublishing] = useState<boolean>(false);
  const { config, configured } = useCompanion();
  const scrollRef = useRef<ScrollView>(null);

  // Phase 18: real evidence captured from the preview WebView via the bridge above.
  const previewErrorsRef = useRef<string[]>([]);
  const previewConsoleRef = useRef<{ level: "log" | "info" | "warn" | "error"; message: string }[]>([]);
  const [whiteScreen, setWhiteScreen] = useState<boolean>(false);
  const [previewErrorCount, setPreviewErrorCount] = useState<number>(0);
  const debugSessionRef = useRef<DebugSession | null>(null);
  const autoDebugTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const projectRef = useRef<BuildProject | null>(null);
  /** Phase 20: effort budget sized once per user-initiated request, reused across its auto-debug rounds. */
  const effortAllowanceRef = useRef<EffortAllowance>(computeAllowance(""));

  const onPreviewMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as { type: string; payload: unknown };
      if (msg.type === "error") {
        previewErrorsRef.current = [...previewErrorsRef.current, String(msg.payload)].slice(-8);
        setPreviewErrorCount(previewErrorsRef.current.length);
      } else if (msg.type === "console") {
        const p = msg.payload as { level: "log" | "info" | "warn" | "error"; message: string };
        previewConsoleRef.current = [...previewConsoleRef.current, p].slice(-30);
      } else if (msg.type === "white-screen-check") {
        setWhiteScreen(Boolean(msg.payload));
      }
    } catch {
      // malformed bridge message — ignore, never crash the app over a preview event
    }
  }, []);

  const reload = useCallback(() => {
    if (!projectId) return;
    void loadProject(projectId).then((p) => {
      setProject(p);
      projectRef.current = p;
      // Interrupted-task recovery: a project can carry a pendingPrompt across a
      // refresh/restart if the app was killed mid-request — surface it plainly
      // instead of silently dropping the user's request.
      if (p?.pendingPrompt) {
        // Resume, not Start Over: the prompt + any files already written survive
        // in the project as-is — tapping Send replays only the interrupted
        // request, it never wipes or restarts already-committed work.
        setError(`⏸ Resuming: your last message ("${p.pendingPrompt.slice(0, 60)}") was interrupted before it finished. Tap Send to resume it — nothing already saved is lost.`);
        void resumeBuildSession(p.id);
      } else if (p?.lastStage === "debugging" && p.debugRoundInFlight !== undefined) {
        // Idempotent auto-resume: this round was marked in-flight BEFORE its
        // network call, so it never actually completed — resuming it is not a
        // replay of finished work, just finishing the interrupted round.
        setError(`⏸ Resuming an interrupted auto-fix round (round ${p.debugRoundInFlight + 1})…`);
        setTimeout(() => void runAutoDebugRef.current?.(p.debugRoundInFlight ?? 0), 400);
      } else if (p?.lastStage && p.lastStage !== "idle") {
        // Phase 19: the app was killed mid-flight after the prompt cleared (e.g. during
        // the auto-debug loop) — report exactly where it stopped instead of staying silent.
        setError(`Work was interrupted during ${p.lastStage} and did not finish. Nothing was silently lost — send a new message to continue.`);
      }
    });
    void loadMemory(projectId).then(setMemory);
    void loadTimeline(projectId).then(setTimeline);
    // AUN2 Phase 1 (Section 15 — Recovery Engine): reads back any run left
    // dangling (outcome still null) from a real crash/kill mid-run and
    // honestly marks it "stopped", instead of leaving it forever incomplete
    // or silently treating it as still in flight.
    void reconcileStaleRuns(projectId);
  }, [projectId]);

  useEffect(reload, [reload]);
  useEffect(() => {
    void loadMcpServers().then(setMcpServers);
  }, []);

  /** CT-3 (Phase 3 enforcement, mobile mirror): user explicitly confirmed "Commit
   * anyway" on a build that was held for exceeding its pre-generation scope —
   * applies the exact files/reply already produced, no re-generation. */
  const applyHeldScopeDrift = useCallback(
    async (baseProject: BuildProject, promptText: string, result: { reply: string; files: ProjectFile[]; patchReport: BuildProject["files"] extends never ? never : { hunksApplied: number; patchedPaths: string[] } | null }) => {
      setStage("writing");
      const nextFiles = mergeFiles(baseProject.files, result.files);
      const verificationNote = `\n\n${formatVerification(classifyVerification({ hasFiles: true, errors: [], whiteScreen: false, windowElapsed: false }))}`;
      const assistantMsg = newChatMessage("assistant", result.reply + verificationNote);
      setStage("checking");
      setBuildEvents([]);
      const finalProject: BuildProject = {
        ...baseProject,
        messages: [...baseProject.messages, assistantMsg],
        files: nextFiles,
        pendingPrompt: undefined,
        lastStage: "debugging",
      };
      setProject(finalProject);
      projectRef.current = finalProject;
      await saveProject(finalProject);
      const patchNote = result.patchReport && result.patchReport.hunksApplied > 0 ? ` (surgical patch: ${result.patchReport.hunksApplied} hunk(s) on ${result.patchReport.patchedPaths.join(", ")})` : "";
      const nextMem = await addMemoryEntry(baseProject.id, "decisions", `Built/updated: ${result.files.map((f) => f.path).join(", ")}${patchNote} — from "${promptText.slice(0, 80)}" (committed after explicit plan-scope override)`);
      setMemory(nextMem);
      void recordDecision(
        baseProject.id,
        "build",
        `Built/updated ${result.files.length} file(s)${patchNote}`,
        `From request: "${promptText.slice(0, 100)}" — committed after explicit plan-scope override.`,
        result.files.map((f) => f.path),
      );
      void refreshProjectIndex(baseProject.id, nextFiles);
      previewErrorsRef.current = [];
      previewConsoleRef.current = [];
      setWhiteScreen(false);
      setPreviewErrorCount(0);
      if (autoDebugTimerRef.current) clearTimeout(autoDebugTimerRef.current);
      autoDebugTimerRef.current = setTimeout(() => void runAutoDebugRef.current?.(0), 1400);
      setStage("idle");
    },
    [],
  );

  const connectTool = async (name: string) => {
    setConnectingMcp(name);
    try {
      await connectDefault(name);
      setMcpServers(await loadMcpServers());
    } catch (err) {
      setError(err instanceof Error ? `Couldn't connect ${name}: ${err.message}` : `Couldn't connect ${name}.`);
    } finally {
      setConnectingMcp(null);
    }
  };

  const send = async () => {
    const text = (project?.pendingPrompt || input).trim();
    if (!text || !project || stage !== "idle") return;
    setInput("");
    setError(null);
    const userMsg = newChatMessage("user", text);
    // Critical Reliability Sprint — Priority 1/4 (Intent Stability + Memory
    // Reliability): the real live-turn hook — before this project's memory is
    // ever read for prompt-building again, check whether the user is telling
    // us a prior claim was wrong or is redirecting requirements, and durably
    // record that correction FIRST so it can never be silently missed.
    try {
      const feedbackOutcome = await recordFeedbackSignal(project.id, text);
      if (feedbackOutcome !== "none") {
        setMemory(await loadMemory(project.id));
      }
    } catch (err) {
      console.log("[feedbackSignals] recordFeedbackSignal failed (build itself unaffected)", err);
    }
    effortAllowanceRef.current = computeAllowance(text);
    // Phase 26: proactively surface relevant past lessons BEFORE the build
    // starts, only for a fresh user request.
    const heads = formatProactiveLessons(await findRelevantLessons(text));
    const withHeads: BuildProject = heads
      ? { ...project, messages: [...project.messages, userMsg, newChatMessage("assistant", heads)] }
      : { ...project, messages: [...project.messages, userMsg] };
    const withUser: BuildProject = { ...withHeads, pendingPrompt: text, lastStage: "thinking" };
    setProject(withUser);
    projectRef.current = withUser;
    await saveProject(withUser); // persisted BEFORE the request — a refresh mid-flight can retry instead of losing it
    // AUN2 Phase 1 (Section 16 — Checkpoint & Resume, mobile): a pre-build
    // save-point tagged "before this request" so an interruption mid-build has
    // a real, restorable last-known-good state to fall back to.
    try {
      const cpStore = await loadCheckpoints(project.id);
      const cpNext = recordCheckpoint(cpStore, withUser.files, { kind: "pre-build", label: `Before: ${text.slice(0, 90)}`, prompt: text });
      await saveCheckpoints(cpNext);
    } catch (err) {
      console.log("[checkpoints/mobile] pre-build record failed (build itself unaffected)", err);
    }
    setStage("thinking");
    setBuildEvents([]);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const mem = memory ?? { projectId: project.id, version: 0, entries: [], history: [], updatedAt: 0 };
      const result = await runBuildChat(withUser, mem, text, controller.signal, (event) => setBuildEvents((prev) => [...prev.slice(-7), event]));
      setLastRecalled(result.recalledMemory);
      // CT-3 (Phase 3 enforcement, mobile mirror): a build that materially exceeded
      // its pre-generation scope is held here — NOT merged into the project — until
      // the user explicitly confirms or asks for a narrower retry. Files being
      // generated is not the same as files being authorized for this project.
      if (result.scopeDrift) {
        setBuildEvents([]);
        const held: BuildProject = { ...withUser, pendingPrompt: undefined, lastStage: "idle" };
        setProject(held);
        projectRef.current = held;
        await saveProject(held);
        const drift = result.scopeDrift;
        Alert.alert(
          "Plan scope exceeded",
          `Planned ~${drift.plannedScopeSize} file(s) before starting, but this result touches ${drift.actualCount}, including these outside that scope: ${drift.outside.slice(0, 8).join(", ")}${drift.outside.length > 8 ? ", \u2026" : ""}.\n\nNothing has been applied yet.`,
          [
            {
              text: "Discard",
              style: "cancel",
              onPress: () => setStage("idle"),
            },
            {
              text: "Commit anyway",
              onPress: () => void applyHeldScopeDrift(withUser, text, result),
            },
          ],
        );
        return;
      }
      if (result.files.length > 0) {
        setStage("writing");
        const writing: BuildProject = { ...withUser, lastStage: "writing" };
        setProject(writing);
        projectRef.current = writing;
        await saveProject(writing);
      }
      // Phase 15: an honest verdict instead of assuming success — files-only chat
      // replies aren't a "build" to verify; a files reply gets a plain, real label.
      const buildVerdict = result.files.length > 0 ? classifyVerification({ hasFiles: true, errors: [], whiteScreen: false, windowElapsed: false }) : null;
      const verificationNote = buildVerdict ? `\n\n${formatVerification(buildVerdict)}` : "";
      if (buildVerdict) {
        void updateBuildSession(withUser.id, (s) => ({ ...s, lastVerificationVerdict: buildVerdict.status === "passed" ? "passed" : buildVerdict.status === "failed" ? "failed" : "unverified", lastRuntimeRunId: lastRuntimeRunIdRef.current ?? s.lastRuntimeRunId }));
      }
      const nextFiles = result.files.length > 0 ? mergeFiles(withUser.files, result.files) : withUser.files;
      // Critical Reliability Sprint — Priority 2/5 (Real Functional Verification
      // + Autonomous UI Inspection): scan the real committed files for broken
      // interactive wiring — either just the touched files, or the WHOLE
      // project when the user explicitly asked to "check everything".
      const wholeProjectAsked = isWholeProjectInspectionRequest(text);
      // Critical UX & Product Intelligence Sprint — Section 9 (Autonomous
      // Whole-Project Review), broadened: a genuine "check everything" request
      // also runs the navigation-link + product-quality scans, not just wiring.
      const deepReview = wholeProjectAsked && result.files.length > 0 ? inspectWholeProjectDeep(nextFiles) : null;
      const functionalReports = result.files.length > 0
        ? (deepReview ? deepReview.functional : result.files.map((f) => verifyFileFunctionality(f.path, f.content, nextFiles.map((nf) => nf.path))))
        : [];
      const functionalNote = deepReview
        ? `\n\n${deepReview.summary}`
        : (functionalReports.length > 0 && functionalReports.some((r) => r.findings.length > 0)
          ? `\n\n${functionalReports.map((r) => r.findings.map((f) => `- [${f.severity === "error" ? "BROKEN" : "CHECK"}] ${r.file} — ${f.detail}`).join("\n")).filter(Boolean).join("\n")}`
          : "");
      // Phase 7 (Verification & Self-Healing), Sections 7-12: real UI/API/database/
      // performance/security/accessibility domain checks, folded into the same
      // per-turn evidence note the user already sees — not a standalone unused report.
      const domainVerdicts = nextFiles.length > 0 ? verifyAllDomains(nextFiles) : [];
      const domainNote = formatDomainVerdicts(domainVerdicts);
      const domainNoteBlock = domainNote ? `\n\n${domainNote}` : "";
      // Priority 8 (Self-Critique Before Completion): a real evidence-derived
      // gate — if the reply is about to claim Done/Fixed/Completed/Verified,
      // this checks whether real evidence (this turn's build + functional
      // verification) actually supports it, and appends an honest correction
      // note rather than silently trusting the model's own wording.
      const completionVerdict = evaluateCompletionClaim({ build: buildVerdict, functional: functionalReports.length > 0 ? functionalReports : null, filesChanged: result.files.length > 0 });
      let gateNote = !completionVerdict.allowed && /\b(done|fixed|completed|verified)\b/i.test(result.reply) ? `\n\n${buildCompletionGateInstruction(completionVerdict)}` : "";
      void updateBuildSession(withUser.id, (s) => ({ ...s, completionState: completionVerdict.allowed ? "completed" : result.files.length > 0 ? "in_progress" : s.completionState }));
      // AUN Website Sprint — Section 19 (Production Wiring): the verification-shaped
      // modules built across Sections 3/5/6/7/9/10/13/14/15/18 are now genuinely
      // invoked here, at the real live post-generation completion-gate call site,
      // not just defined and tested in isolation — only for confidently-classified
      // website requests, so ordinary app requests are unaffected.
      const websiteClassificationForCompletion = classifyWebsiteArchetype(text);
      if (websiteClassificationForCompletion.confident && /\b(done|fixed|completed|verified)\b/i.test(result.reply)) {
        const websiteUnderstandingForCompletion = understandWebsiteProject(text);
        const websitePlanForCompletion = buildWebsitePlan(websiteClassificationForCompletion, websiteUnderstandingForCompletion);
        const websiteCompletionVerdict = evaluateWebsiteCompletion(
          { build: buildVerdict, functional: functionalReports.length > 0 ? functionalReports : null, filesChanged: result.files.length > 0 },
          text,
          websitePlanForCompletion,
          nextFiles,
          nextFiles.map((f) => f.path),
        );
        if (!websiteCompletionVerdict.allowed) {
          gateNote += `\n\n${buildWebsiteCompletionInstruction(websiteCompletionVerdict)}`;
        }
      }
      // AUN2 Phase 1 (Runtime Coordinator, Sections 9 & 20): this screen owns the
      // remaining three stages of the run started inside runBuildChat — real
      // verification (below, evidence-gated via classifyVerification), save
      // (saveProject, right after), and memory_update (addMemoryEntry/recordDecision,
      // right after that). "learning" fires later, from the real auto-debug pass,
      // on the SAME run id, once evidence actually exists to learn from.
      // AUN2 Phase 1 (Section 13/22/28): tracked so the auto-debug loop below
      // (a separate callback, no access to this local `result`) can record
      // "learning"/"stopped" against the SAME run instead of losing track of it.
      lastRuntimeRunIdRef.current = result.runtimeRunId;
      void recordRuntimeStage(
        project.id,
        result.runtimeRunId,
        "verification",
        result.files.length > 0 ? "Evidence not yet available this turn — recorded as unverified, pending the post-load observation window" : "No files produced — nothing to verify",
        result.files.length > 0 ? "ok" : "skipped",
      );
      const assistantMsg = newChatMessage("assistant", result.reply + verificationNote + functionalNote + domainNoteBlock + gateNote);
      if (result.files.length > 0) setStage("checking"); // honest "checked" step: files parsed + merged before shown as done
      setBuildEvents([]);
      const finalProject: BuildProject = {
        ...withUser,
        messages: [...withUser.messages, assistantMsg],
        files: nextFiles,
        pendingPrompt: undefined,
        lastStage: result.files.length > 0 ? "debugging" : "idle",
      };
      setProject(finalProject);
      projectRef.current = finalProject;
      await saveProject(finalProject);
      void recordRuntimeStage(project.id, result.runtimeRunId, "save", `Persisted project (${finalProject.files.length} file(s) total)`);
      // AUN2 Phase 1 (Section 16 — Checkpoint & Resume, mobile): a post-build
      // save-point tagged with the SAME tracked run id (Section 9 correlation),
      // right after the real committed state is known — mirrors web's
      // recordProjectCheckpoint("post-build", ...) call.
      if (result.files.length > 0) {
        try {
          const cpStore = await loadCheckpoints(project.id);
          const cpNext = recordCheckpoint(cpStore, finalProject.files, {
            kind: "post-build",
            label: text.slice(0, 100),
            prompt: text,
            runtimeRunId: result.runtimeRunId,
          });
          await saveCheckpoints(cpNext);
          const newestCp = cpNext.checkpoints[cpNext.checkpoints.length - 1];
          if (newestCp) void updateBuildSession(project.id, (s) => ({ ...s, lastCheckpointId: newestCp.id }));
        } catch (err) {
          console.log("[checkpoints/mobile] post-build record failed (build itself unaffected)", err);
        }
      }
      // Auto-save an important decision to memory (mirrors web's auto-fact capture).
      if (result.files.length > 0) {
        const patchNote = result.patchReport && result.patchReport.hunksApplied > 0 ? ` (surgical patch: ${result.patchReport.hunksApplied} hunk(s) on ${result.patchReport.patchedPaths.join(", ")})` : "";
        const nextMem = await addMemoryEntry(project.id, "decisions", `Built/updated: ${result.files.map((f) => f.path).join(", ")}${patchNote} — from "${text.slice(0, 80)}"`);
        setMemory(nextMem);
        void recordRuntimeStage(project.id, result.runtimeRunId, "memory_update", `Recorded decision + memory fact for ${result.files.length} file(s)`);
        // Decision Timeline (Phase 3 of the 5-piece plan): log the "why" for this
        // exact set of files, alongside the existing project-memory fact.
        void recordCodeChange(
          project.id,
          {
            files: result.files.map((f) => f.path),
            reasoning: `From request: "${text.slice(0, 100)}"`,
            verificationOutcome: "unverified",
            futureRelevance: patchNote ? "Surgical patch — touches existing behavior, not a fresh file" : undefined,
          },
          "buildEngine.runBuildChat (primary commit)",
          0.75,
        );
        void recordDecision(
          project.id,
          "build",
          `Built/updated ${result.files.length} file(s)${patchNote}`,
          `From request: "${text.slice(0, 100)}"`,
          result.files.map((f) => f.path),
        );
        // Phase 7: keep the project's structural map up to date — incremental,
        // only re-parses files whose content actually changed this commit.
        void refreshProjectIndex(project.id, nextFiles);
        // Phase 18: give the WebView bridge a moment to load + report evidence,
        // then run the same evidence-first debug pipeline web uses.
        previewErrorsRef.current = [];
        previewConsoleRef.current = [];
        setWhiteScreen(false);
        setPreviewErrorCount(0);
        if (autoDebugTimerRef.current) clearTimeout(autoDebugTimerRef.current);
        autoDebugTimerRef.current = setTimeout(() => void runAutoDebugRef.current?.(0), 1400);
      } else {
        void finishRuntimeRun(project.id, result.runtimeRunId, "completed");
      }
    } catch (err) {
      if (controller.signal.aborted) {
        // stopBuild() already set the honest "Stopped" message and cleared state — don't overwrite it.
      } else {
        setError(err instanceof Error ? err.message : "Request failed — check your connection and try again.");
        const cleared = projectRef.current ? { ...projectRef.current, lastStage: "idle" as const } : null;
        if (cleared) {
          setProject(cleared);
          projectRef.current = cleared;
          await saveProject(cleared);
        }
      }
    } finally {
      abortRef.current = null;
      setStage("idle");
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    }
  };

  /**
   * Multi-destination Deployment (Phase 5 of the 5-piece plan): the phone can
   * now publish to your own companion server (Gap B, unchanged) OR to GitHub
   * Pages (githubPublish.ts) — a real choice of hosting destination instead
   * of one fixed path. A failed deploy auto-rolls back to the last known-good
   * deploy on the SAME target instead of leaving it broken. Never fires
   * without an explicit user confirmation first.
   */
  const runDeploy = async (target: DeployTarget) => {
    if (!project) return;
    setPublishing(true);
    try {
      const url = await deployTo(project.id, target, project.name, project.files, target === "own-server" ? config : undefined);
      Alert.alert("Published", `Live at:\n${url}`);
      void recordDecision(project.id, "deploy", `Deployed to ${target === "own-server" ? "your own server" : "GitHub Pages"}`, `Published ${project.files.length} file(s).`);
      // Phase 6 Sections 5-21 migration (Deployment History): dual-write a real
      // "deployment" category unified record alongside the existing decision-log
      // entry above — the first real store this category has ever had.
      void recordUnifiedMemory(project.id, "deployment", `Deployed to ${target === "own-server" ? "your own server" : "GitHub Pages"} — ${url}`, "deployTargets.deployTo", 0.9);
      // Phase 6 Sections 5-21 migration (Procedural Memory, Section 21): a
      // real, repeatable deploy procedure this project has now proven works.
      recordProcedure(project.id, "deploy", `Deploy to ${target} via deployTo(project.id, target, name, files, config?) then verify the returned URL.`, "deployTargets.deployTo");
    } catch (err) {
      Alert.alert("Publish failed", err instanceof Error ? err.message : String(err));
      const good = await lastGoodDeploy(project.id, target);
      if (good) {
        try {
          await rollbackDeploy(project.id, target, project.name, project.files, target === "own-server" ? config : undefined);
          Alert.alert("Auto-rolled back", `Restored the last working deploy on ${target === "own-server" ? "your server" : "GitHub Pages"}.`);
          void recordDecision(project.id, "rollback", `Auto-rolled back a broken deploy on ${target === "own-server" ? "your server" : "GitHub Pages"}`, `Deploy attempt failed: ${err instanceof Error ? err.message : String(err)}`);
        } catch {
          // rollback attempt itself failed — the failure above is already reported honestly
        }
      }
    } finally {
      setPublishing(false);
    }
  };

  const publishProject = async () => {
    if (!project || project.files.length === 0) return;
    const targets = await availableDeployTargets(configured);
    const ready = targets.filter((t) => t.ready);
    if (ready.length === 0) {
      Alert.alert("Not connected", "Connect your companion server (Connect tab) or add a GitHub token (Settings) first — publishing needs at least one destination.");
      return;
    }
    if (ready.length === 1) {
      Alert.alert(
        "Publish this project?",
        `This uploads all ${project.files.length} file(s) to ${ready[0].label}. Nothing is published without this confirmation.`,
        [{ text: "Cancel", style: "cancel" }, { text: "Publish", onPress: () => void runDeploy(ready[0].id) }],
      );
      return;
    }
    Alert.alert(
      "Where do you want to publish?",
      `${project.files.length} file(s) ready to publish — pick a destination.`,
      [
        { text: "Cancel", style: "cancel" },
        ...ready.map((t) => ({ text: t.label, onPress: () => void runDeploy(t.id) })),
      ],
    );
  };

  /** Stop-button gap closure: one shared AbortController per in-flight build/debug round, so Stop actually cancels the network call, not just the UI state. */
  const abortRef = useRef<AbortController | null>(null);
  /** AUN2 Phase 1 (Section 13, Cancellation Engine mobile mirror): the runtimeRunId of whatever build/debug round is currently in flight, so a user-initiated Stop can close its trace out honestly. */
  const lastRuntimeRunIdRef = useRef<string | null>(null);

  const stopBuild = useCallback(() => {
    if (autoDebugTimerRef.current) {
      clearTimeout(autoDebugTimerRef.current);
      autoDebugTimerRef.current = null;
    }
    abortRef.current?.abort();
    setStage("idle");
    const p = projectRef.current;
    if (p && (p.lastStage === "debugging" || p.pendingPrompt)) {
      const stopped: BuildProject = { ...p, lastStage: "idle", debugRoundInFlight: undefined, pendingPrompt: undefined };
      setProject(stopped);
      projectRef.current = stopped;
      void saveProject(stopped);
    }
    // AUN2 Phase 1 (Section 13, Cancellation Engine): a user-initiated stop is a
    // real terminal outcome for the tracked run — close it out honestly as
    // "stopped" instead of leaving it open forever with no finish record.
    if (p?.id && lastRuntimeRunIdRef.current) {
      void finishRuntimeRun(p.id, lastRuntimeRunIdRef.current, "stopped");
      lastRuntimeRunIdRef.current = null;
    }
    setError("Stopped — anything already written stays saved; the in-flight request/auto-fix round was cancelled.");
  }, []);

  const runAutoDebugRef = useRef<((round: number) => Promise<void>) | null>(null);

  /** Phase 18 auto-debug loop — bounded, evidence-only, mirrors web's runSelfDebug. */
  const runAutoDebug = useCallback(
    async (round: number) => {
      const p = projectRef.current;
      if (!p) return;
      const debugBudget = effortAllowanceRef.current.maxDebugRounds;
      if (round >= debugBudget) {
        const withStop: BuildProject = { ...p, messages: [...p.messages, newChatMessage("assistant", formatBudgetStop(effortAllowanceRef.current, "debug rounds"))], lastStage: "idle", debugRoundInFlight: undefined };
        setProject(withStop);
        projectRef.current = withStop;
        await saveProject(withStop);
        return;
      }
      const errors = previewErrorsRef.current;
      // Phase 19: mark this debug round as in-flight BEFORE doing any work, so an
      // interruption mid-round reports honestly on next load instead of vanishing.
      const inFlight: BuildProject = { ...p, lastStage: "debugging", debugRoundInFlight: round };
      setProject(inFlight);
      projectRef.current = inFlight;
      await saveProject(inFlight);
      // A white screen with no captured JS error (hung load, missing render)
      // must not be silently treated as "nothing to fix" — evidence it as a
      // real failure so the bounded repair round below actually runs.
      const effectiveErrors =
        errors.length > 0
          ? errors
          : whiteScreen
            ? ["WHITE SCREEN: the preview rendered no visible content and no JS error was thrown — likely a hung load or missing render."]
            : [];
      const verdict = classifyVerification({ hasFiles: true, errors: effectiveErrors, whiteScreen, windowElapsed: true });
      void updateBuildSession(p.id, (s) => ({ ...s, lastVerificationVerdict: verdict.status === "passed" ? "passed" : verdict.status === "failed" ? "failed" : "unverified", lastRuntimeRunId: lastRuntimeRunIdRef.current ?? s.lastRuntimeRunId }));
      // Phase 7 (Verification & Self-Healing), Sections 26/27: a real, evidence-derived
      // risk/confidence readout for this repair round — reused evidence only, no new signal.
      const repairRisk = assessRepairRisk(round, false, p.files.length);
      const repairConfidence = computeRepairConfidence(verdict, round, repairRisk);
      const verdictMsg = newChatMessage("assistant", `${formatVerification(verdict)}\n${formatRepairConfidence(repairConfidence, repairRisk)}`);
      // Phase 6 Sections 5-21 migration (Verification History): dual-write a
      // real "verification" category unified record alongside the existing
      // chat-message verdict — additive, does not change what's shown to the user.
      void recordUnifiedMemory(p.id, "verification", formatVerification(verdict), "buildVerification.classifyVerification", 0.8);
      // Phase 6 Sections 5-21 migration (Episodic Memory, Section 19): the
      // first live call site for this category — one discrete completed
      // request→result episode, distinct from the raw conversation turn and
      // the verdict alone.
      recordEpisode(p.id, `Debug round ${round} → ${verdict.status}`, "buildEngine.debugRound");
      if (effectiveErrors.length === 0) {
        // Phase 25: the round before this one actually fixed things (verified
        // by real evidence, not assumed) — record it as a durable lesson.
        const lastRound = debugSessionRef.current?.rounds[debugSessionRef.current.rounds.length - 1];
        if (lastRound) {
          // Phase 6 Sections 5-21 migration (Successful Fix Memory): now passing
          // the real projectId through so the dual-write inside recordFixLesson
          // actually fires at this LIVE call site, closing the gap the Third
          // Audit Pass explicitly flagged as "real but not yet live".
          void recordFixLesson(lastRound, p.id);
          // AUN2 Phase 1 (Section 22/28): a real lesson was recorded — this is
          // mobile's "learning" stage, mirroring web's Workspace.tsx recording,
          // on the SAME tracked run the request/verification stages used.
          if (lastRuntimeRunIdRef.current) {
            void recordRuntimeStage(p.id, lastRuntimeRunIdRef.current, "learning", `Recorded a fix lesson for category "${lastRound.category}"`);
          }
        }
        // Phase 8: mobile has no separate hidden-sandbox pre-release loop like
        // web, so this IS the mobile equivalent of "a repair round actually fixed
        // it" — wire the previously-unused mirror function here instead of
        // leaving it dead. Uses the same evidence (errors before the fix, how
        // many rounds it took) already computed above for recordFixLesson.
        const roundsTaken = debugSessionRef.current?.rounds.length ?? 0;
        if (lastRound && roundsTaken > 0) {
          void recordPrereleaseFixLesson(lastRound.errorsBefore, roundsTaken);
          if (lastRuntimeRunIdRef.current) {
            void recordRuntimeStage(p.id, lastRuntimeRunIdRef.current, "learning", `Recorded a pre-release-fix lesson after ${roundsTaken} round(s)`);
          }
        }
        const withVerdict: BuildProject = { ...inFlight, messages: [...inFlight.messages, verdictMsg], lastStage: "idle", debugRoundInFlight: undefined };
        setProject(withVerdict);
        projectRef.current = withVerdict;
        await saveProject(withVerdict);
        debugSessionRef.current = null;
        return;
      }
      let session = debugSessionRef.current ?? createDebugSession(p.id);
      session = recordVerification(session, effectiveErrors);
      const evidence = { errors: effectiveErrors, consoleLogs: previewConsoleRef.current, whiteScreen, files: p.files as ProjectFile[] };
      // AUN1 Section 28: routed through the fix_build Skill Adapter
      // (Skill Adapter -> Skill Registry -> invokeSkillDirect) instead of
      // calling selfDebug.classifyFailure directly — classifyFailure is now
      // only ever called from inside the fix_build adapter's run().
      const fixBuildOutput = await invokeSkillDirect("fix_build", p.id, { debugEvidence: evidence, relevantGraphNodes: [] });
      const diagnosis = fixBuildOutput.producedPlanFragment as Diagnosis;
      const action = decideDebugAction(session, diagnosis, errors);
      const report = formatDebugReport({ roundNumber: action.act === "patch" ? session.rounds.length + 1 : session.rounds.length, diagnosis, action });
      if (action.act !== "patch") {
        // Phase 25: budget/confidence exhausted with real errors still present —
        // check whether this final state is a regression vs. the empty baseline
        // and record a cautionary lesson when it genuinely is.
        const regression = checkRegression([], errors);
        const reverted = shouldAutoRevert(regression, true);
        void recordRegressionLesson(diagnosis, regression, reverted);
        // AUN2 Phase 1 (Section 22/28): a real regression-caution lesson was
        // recorded — mobile's "learning" stage for this outcome, mirroring web.
        if (regression.isRegression && lastRuntimeRunIdRef.current) {
          void recordRuntimeStage(p.id, lastRuntimeRunIdRef.current, "learning", `Recorded a regression-caution lesson for category "${diagnosis.category}"`);
        }
        if (regression.isRegression) {
          void recordDecision(
            p.id,
            "rollback",
            reverted ? "Auto-reverted after a detected regression" : "Regression detected (not auto-reverted)",
            regression.detail,
          );
        }
        debugSessionRef.current = session;
        const withReport: BuildProject = { ...inFlight, messages: [...inFlight.messages, verdictMsg, newChatMessage("assistant", report)], lastStage: "idle", debugRoundInFlight: undefined };
        setProject(withReport);
        projectRef.current = withReport;
        await saveProject(withReport);
        return;
      }
      debugSessionRef.current = beginRound(session, diagnosis, errors);
      const withReport: BuildProject = { ...inFlight, messages: [...inFlight.messages, verdictMsg, newChatMessage("assistant", report)] };
      setProject(withReport);
      projectRef.current = withReport;
      await saveProject(withReport);
      const mem = memory ?? { projectId: p.id, version: 0, entries: [], history: [], updatedAt: 0 };
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const result = await runBuildChat(withReport, mem, buildDebugPrompt(diagnosis, effectiveErrors), controller.signal);
        const nextFiles = result.files.length > 0 ? mergeFiles(withReport.files, result.files) : withReport.files;
        const finalProject: BuildProject = {
          ...withReport,
          messages: [...withReport.messages, newChatMessage("assistant", result.reply)],
          files: nextFiles,
          lastStage: round < 2 ? "debugging" : "idle",
          debugRoundInFlight: round < 2 ? round + 1 : undefined,
        };
        setProject(finalProject);
        projectRef.current = finalProject;
        await saveProject(finalProject);
        if (result.files.length > 0) void refreshProjectIndex(p.id, nextFiles);
        previewErrorsRef.current = [];
        previewConsoleRef.current = [];
        setWhiteScreen(false);
        setPreviewErrorCount(0);
        if (round + 1 < debugBudget && !controller.signal.aborted) {
          if (autoDebugTimerRef.current) clearTimeout(autoDebugTimerRef.current);
          autoDebugTimerRef.current = setTimeout(() => void runAutoDebugRef.current?.(round + 1), 1400);
        }
      } catch {
        // debug round failed to reach the network (or was cancelled via Stop) — the report above stays
        // the honest final word this pass; lastStage stays "debugging" so an interruption here is
        // reported honestly, not silently dropped, unless stopBuild() already cleared it.
      } finally {
        abortRef.current = null;
      }
    },
    [memory, whiteScreen],
  );
  runAutoDebugRef.current = runAutoDebug;

  if (!project) {
    return (
      <View style={[styles.screen, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={P.primary} />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: project.name }} />
      <View style={styles.screen}>
        <View style={styles.tabRow}>
          {(
            [
              ["chat", MessageCircle, "Chat"],
              ["preview", Smartphone, "Preview"],
              ["files", Code2, "Files"],
              ["memory", Brain, "Memory"],
              ["timeline", Clock, "Timeline"],
            ] as const
          ).map(([key, Icon, label]) => (
            <Pressable key={key} onPress={() => setTab(key)} style={[styles.tabBtn, tab === key && styles.tabActive]} testID={`build-tab-${key}`}>
              <Icon color={tab === key ? P.primary : P.textDim} size={15} />
              <Text style={[styles.tabText, tab === key && { color: P.primary }]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {tab === "chat" && (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
            <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.chatList} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
              {project.messages.length === 0 && (
                <Text style={styles.dimText}>Describe an app, or ask a question — this chat remembers past decisions, builds real files, can use connected tools, and can delegate big requests to specialist sub-agents.</Text>
              )}
              <View style={styles.toolsRow}>
                {MCP_DEFAULTS.map((d) => {
                  const connected = mcpServers.some((s) => s.url === d.url);
                  return (
                    <Pressable
                      key={d.name}
                      onPress={() => (connected ? undefined : connectTool(d.name))}
                      style={[styles.toolChip, connected && styles.toolChipOn]}
                      testID={`mcp-chip-${d.name}`}
                    >
                      {connectingMcp === d.name ? (
                        <ActivityIndicator color={P.primary} size="small" />
                      ) : (
                        <Text style={[styles.toolChipText, connected && { color: P.primary }]}>{connected ? `✓ ${d.name}` : `+ ${d.name}`}</Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
              {project.messages.map((m) => (
                <View key={m.id} style={[styles.bubble, m.role === "user" ? styles.bubbleUser : styles.bubbleAssistant]}>
                  <Text style={styles.bubbleText}>{m.content}</Text>
                </View>
              ))}
              {lastRecalled.length > 0 && (
                <View style={styles.recallCard}>
                  <Text style={styles.recallTitle}>Recalled from memory:</Text>
                  {lastRecalled.map((t, i) => (
                    <Text key={i} style={styles.recallText}>
                      • {t}
                    </Text>
                  ))}
                </View>
              )}
              {stage !== "idle" && (
                <View style={styles.stageRow}>
                  <ActivityIndicator color={P.primary} size="small" />
                  <Text style={styles.stageText}>{STAGE_LABEL[stage]}</Text>
                </View>
              )}
              {stage !== "idle" && buildEvents.length > 0 && (
                <View style={styles.eventsBox}>
                  {buildEvents.map((e, i) => (
                    <Text
                      key={i}
                      style={[
                        styles.eventText,
                        e.type === "tool_start" && { color: P.primary },
                        e.type === "tool_error" && { color: "#f87171" },
                      ]}
                      numberOfLines={1}
                    >
                      {e.type === "tool_start" ? "\u2022 " : "\u2713 "}
                      {e.tool}: {e.detail}
                    </Text>
                  ))}
                </View>
              )}
              {error && <Text style={styles.errText}>{error}</Text>}
            </ScrollView>
            <View style={styles.inputRow}>
              <TextInput
                style={styles.textInput}
                value={input}
                onChangeText={setInput}
                placeholder="Message…"
                placeholderTextColor={P.textDim}
                multiline
                editable={stage === "idle"}
                testID="build-chat-input"
              />
              {stage !== "idle" ? (
                <Pressable style={styles.stopBtn} onPress={stopBuild} testID="build-chat-stop">
                  <Text style={styles.stopBtnText}>Stop</Text>
                </Pressable>
              ) : (
                <Pressable style={styles.sendBtn} onPress={send} disabled={stage !== "idle"} testID="build-chat-send">
                  <Send color="#04121A" size={17} />
                </Pressable>
              )}
            </View>
          </KeyboardAvoidingView>
        )}

        {tab === "preview" && (
          <View style={styles.previewShell}>
            <WebView
              originWhitelist={["*"]}
              source={{ html: bundlePreviewHtml(project.files) }}
              style={styles.webview}
              javaScriptEnabled
              domStorageEnabled
              injectedJavaScript={EVIDENCE_BRIDGE}
              onMessage={onPreviewMessage}
            />
            {previewErrorCount > 0 && (
              <View style={styles.evidenceBadge}>
                <Text style={styles.evidenceBadgeText}>⚠️ {previewErrorCount} real error(s) captured</Text>
              </View>
            )}
          </View>
        )}

        {tab === "files" && (
          <ScrollView contentContainerStyle={styles.chatList}>
            {project.files.length > 0 && (
              <Pressable onPress={publishProject} disabled={publishing} style={[styles.publishBtn, publishing && { opacity: 0.5 }]} testID="publish-project-btn">
                {publishing ? <ActivityIndicator color={P.primary} size="small" /> : <UploadCloud color={P.primary} size={15} />}
                <Text style={styles.publishBtnText}>{publishing ? "Publishing…" : "Publish to your server"}</Text>
              </Pressable>
            )}
            {project.files.length === 0 ? (
              <Text style={styles.dimText}>No files yet.</Text>
            ) : (
              project.files.map((f) => (
                <View key={f.path} style={styles.card}>
                  <Text style={styles.fileTitle}>{f.path}</Text>
                  <Text style={styles.fileContent} numberOfLines={12}>
                    {f.content}
                  </Text>
                </View>
              ))
            )}
          </ScrollView>
        )}

        {tab === "timeline" && (
          <ScrollView contentContainerStyle={styles.chatList}>
            <Text style={styles.dimText}>
              {timeline && timeline.entries.length > 0
                ? `${timeline.entries.length} decision(s) logged for this project.`
                : "Empty — every build, reuse, rejection, or rollback logs a decision here as it happens."}
            </Text>
            {timeline && timeline.entries.length > 0 && (() => {
              const metrics = computeSuccessMetrics(timeline);
              return (
                <View style={styles.metricsGrid}>
                  <View style={styles.metricCell}>
                    <Text style={styles.dimTextSmall}>First-try success</Text>
                    <Text style={styles.metricValue}>{metrics.totalBuilds > 0 ? `${Math.round(metrics.firstTrySuccessRate * 100)}%` : "—"}</Text>
                  </View>
                  <View style={styles.metricCell}>
                    <Text style={styles.dimTextSmall}>Builds</Text>
                    <Text style={styles.metricValue}>{metrics.totalBuilds}</Text>
                  </View>
                  <View style={styles.metricCell}>
                    <Text style={styles.dimTextSmall}>Reused work</Text>
                    <Text style={styles.metricValue}>{metrics.reuseCount}</Text>
                  </View>
                  <View style={styles.metricCell}>
                    <Text style={styles.dimTextSmall}>Rollbacks</Text>
                    <Text style={styles.metricValue}>{metrics.rollbackCount}</Text>
                  </View>
                  {metrics.avgBuildMs !== null && (
                    <View style={[styles.metricCell, { flexBasis: "100%" as const }]}>
                      <Text style={styles.dimTextSmall}>Avg time between builds</Text>
                      <Text style={styles.metricValue}>{formatDuration(metrics.avgBuildMs)}</Text>
                    </View>
                  )}
                </View>
              );
            })()}
            {(timeline?.entries ?? [])
              .slice()
              .reverse()
              .map((e) => (
                <View key={e.id} style={styles.card}>
                  <Text style={styles.recallTitle}>{e.kind.toUpperCase()}</Text>
                  <Text style={styles.entryText}>{e.summary}</Text>
                  <Text style={styles.dimTextSmall}>{e.reason}</Text>
                  {e.files && e.files.length > 0 && (
                    <Text style={styles.dimTextSmall} numberOfLines={2}>
                      Files: {e.files.join(", ")}
                    </Text>
                  )}
                  <Text style={styles.dimTextSmall}>{new Date(e.createdAt).toLocaleString()}</Text>
                </View>
              ))}
          </ScrollView>
        )}

        {tab === "memory" && (
          <ScrollView contentContainerStyle={styles.chatList}>
            <Text style={styles.dimText}>
              {memory && memory.entries.length > 0
                ? `${memory.entries.length} remembered fact(s) for this project — updated ${new Date(memory.updatedAt).toLocaleString()}.`
                : "Nothing remembered yet — build something and decisions get saved automatically."}
            </Text>
            {(memory?.entries ?? [])
              .slice()
              .reverse()
              .map((e) => (
                <View key={e.id} style={styles.card}>
                  <Text style={styles.recallTitle}>{e.section}</Text>
                  <Text style={styles.entryText}>{e.text}</Text>
                  <Text style={styles.dimTextSmall}>{new Date(e.createdAt).toLocaleString()}</Text>
                </View>
              ))}
          </ScrollView>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: P.background },
  tabRow: { flexDirection: "row" as const, gap: 6, padding: 10 },
  tabBtn: { flex: 1, flexDirection: "row" as const, alignItems: "center", justifyContent: "center", gap: 5, borderColor: P.border, borderWidth: 1, borderRadius: 11, paddingVertical: 9, backgroundColor: P.card },
  tabActive: { borderColor: "rgba(34,211,238,0.5)", backgroundColor: "rgba(34,211,238,0.08)" },
  tabText: { color: P.textDim, fontSize: 11.5, fontWeight: "700" as const },
  chatList: { padding: 14, gap: 10 },
  dimText: { color: P.textDim, fontSize: 12.5 },
  dimTextSmall: { color: "#5A6C8C", fontSize: 10 },
  bubble: { borderRadius: 14, padding: 12, maxWidth: "88%" as const },
  bubbleUser: { alignSelf: "flex-end" as const, backgroundColor: "rgba(34,211,238,0.14)", borderColor: "rgba(34,211,238,0.3)", borderWidth: 1 },
  bubbleAssistant: { alignSelf: "flex-start" as const, backgroundColor: P.card, borderColor: P.border, borderWidth: 1 },
  metricsGrid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8 },
  metricCell: { flexBasis: "47%" as const, backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 12, padding: 10, gap: 3 },
  metricValue: { color: P.text, fontSize: 16, fontWeight: "800" as const },
  bubbleText: { color: P.text, fontSize: 13.5, lineHeight: 19 },
  stageRow: { flexDirection: "row" as const, alignItems: "center", gap: 8, paddingVertical: 4 },
  stageText: { color: P.textDim, fontSize: 12 },
  eventsBox: { paddingLeft: 4, paddingBottom: 4, gap: 2 },
  eventText: { color: P.textDim, fontSize: 11, fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) },
  errText: { color: P.danger, fontSize: 12 },
  toolsRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
  toolChip: { borderColor: P.border, borderWidth: 1, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: P.card },
  toolChipOn: { borderColor: "rgba(34,211,238,0.5)", backgroundColor: "rgba(34,211,238,0.08)" },
  toolChipText: { color: P.textDim, fontSize: 10.5, fontWeight: "700" as const },
  recallCard: { backgroundColor: "rgba(167,139,250,0.08)", borderColor: "rgba(167,139,250,0.3)", borderWidth: 1, borderRadius: 12, padding: 10, gap: 3 },
  recallTitle: { color: P.accent, fontSize: 10.5, fontWeight: "800" as const, textTransform: "uppercase" as const },
  recallText: { color: P.textDim, fontSize: 11.5 },
  inputRow: { flexDirection: "row" as const, gap: 8, padding: 10, borderTopColor: P.border, borderTopWidth: 1, alignItems: "flex-end" },
  textInput: { flex: 1, backgroundColor: P.cardSoft, borderColor: P.border, borderWidth: 1, borderRadius: 12, padding: 10, color: P.text, fontSize: 13.5, maxHeight: 120 },
  sendBtn: { backgroundColor: P.primary, borderRadius: 12, width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  stopBtn: { backgroundColor: "rgba(239,68,68,0.16)", borderColor: "rgba(239,68,68,0.5)", borderWidth: 1, borderRadius: 12, height: 42, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  stopBtnText: { color: "#FCA5A5", fontSize: 13, fontWeight: "800" as const },
  previewShell: { flex: 1, margin: 12, borderRadius: 14, overflow: "hidden" as const, borderColor: P.border, borderWidth: 1, backgroundColor: "#0a0b14" },
  evidenceBadge: { position: "absolute" as const, bottom: 10, left: 10, right: 10, backgroundColor: "rgba(239,68,68,0.16)", borderColor: "rgba(239,68,68,0.4)", borderWidth: 1, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 10 },
  evidenceBadgeText: { color: "#FCA5A5", fontSize: 11, fontWeight: "700" as const },
  webview: { flex: 1, backgroundColor: "#0a0b14" },
  card: { backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 4 },
  publishBtn: { flexDirection: "row" as const, alignItems: "center", justifyContent: "center", gap: 7, borderColor: "rgba(34,211,238,0.45)", borderWidth: 1, backgroundColor: "rgba(34,211,238,0.10)", borderRadius: 11, paddingVertical: 11, minHeight: 44 },
  publishBtnText: { color: P.primary, fontSize: 13, fontWeight: "700" as const },
  fileTitle: { color: P.text, fontSize: 12.5, fontWeight: "700" as const, fontFamily: "monospace" as const },
  fileContent: { color: P.textDim, fontSize: 10.5, fontFamily: "monospace" as const },
  entryText: { color: P.text, fontSize: 12.5, lineHeight: 18 },
});
