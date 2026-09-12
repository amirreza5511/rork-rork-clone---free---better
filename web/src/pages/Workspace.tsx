import {
  ArrowLeft,
  Bell,
  Check,
  ClipboardList,
  Copy,
  Download,
  FileCode2,
  Github,
  Globe,
  History,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Mic,
  Maximize2,
  Minimize2,
  Monitor,
  MoreHorizontal,
  PanelLeft,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Rocket,
  Scissors,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  Tablet,
  Terminal,
  Trash2,
  Upload,
  UserPlus,
  Users2,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isConversationOwnershipOverride } from "@/lib/feedbackSignals";
import type { SmokeResult } from "@/lib/bundle";
import {
  annotateErrorsWithContext,
  bundleFiles,
  bundleFilesForPreview,
  bundleFilesForSmokeTest,
  cssOnlyDiff,
  mergeFiles,
  previewFallbackDoc,
  runOffscreenSmokeTest,
  sortFiles,
} from "@/lib/bundle";
import { assertVerifiableOutcome, classifyBuildOutcome, shouldUpgradeChatToBuild } from "@/lib/buildOutcome";
import { computeFinalVerdict, createExecutionBudget, createAsyncGuard, beginAsync, isActiveAsync } from "@/lib/buildCoordinator";
import type { BuildJob } from "@/lib/jobs";
import {
  buildResumePrompt,
  checkpointJob,
  clearJob,
  createJob,
  finishJob,
  isJobLive,
  loadActiveJob,
  recoverCompletedFiles,
} from "@/lib/jobs";
import { attachServerJob, createServerJob, fetchServerJob, reattachAction, serverBuildAvailable } from "@/lib/serverJobs";
import { validateCdnUrls } from "@/lib/quality";
import { loadConnections } from "@/lib/connections";
import { fallbackChain } from "@/lib/providers";
import { diffLines, diffStats } from "@/lib/diff";
import { exportProjectZip } from "@/lib/zipio";
import { loadMcpServers } from "@/lib/mcp";
import { skillTextsForRequest } from "@/lib/skills";
import { cn } from "@/lib/utils";
import { autoCommitMessage, createGist, publishProject, pushProject } from "@/services/github";
import { publishToServer, serverConfigured } from "@/lib/server";
import { deployTo, lastGoodDeploy, rollbackDeploy } from "@/lib/deployTargets";
import { recordProcedure } from "@/lib/semanticProceduralMemory";
import { updateBuildSession, resumeBuildSession, recordParserRecovery, PRESERVED_RAW_LIMIT } from "@/lib/buildSession";
import { loadProjectGoal } from "@/lib/goalMemoryStore";
import type { AgentEvent, BuildTask, MessageMode } from "@/services/aiEngine";
import {
  buildServerJobMessages,
  decideRoute,
  extractPartialFiles,
  extractTasks,
  isConversational,
  localGreetingReply,
  parseBuildOutput,
  resolveBuildFiles,
  streamBuild,
  streamChat,
  summarizeProjectMemoryFacts,
} from "@/services/aiEngine";
import { detectIncompleteBlock } from "@/lib/surgicalEdits";
import { recoverTruncatedOutput } from "@/lib/parserRecovery";
import type { TeamMemberState } from "@/services/subagents";
import { isBigBuild, loadTeamSettings, runReviewer, runTeamPrework, saveTeamSettings } from "@/services/subagents";
import type { SandboxStatus } from "@/lib/webcontainer";
import { isNodeProject, runNodeSandbox, sandboxAvailability } from "@/lib/webcontainer";
import { CheckpointPanel } from "@/components/deepmind/CheckpointPanel";
import { TimelinePanel } from "@/components/deepmind/TimelinePanel";
import { loadTimeline } from "@/lib/decisionTimeline";
import { MemoryPanel } from "@/components/deepmind/MemoryPanel";
import { QueuePanel } from "@/components/deepmind/QueuePanel";
import { TaskBoardPanel } from "@/components/deepmind/TaskBoardPanel";
import { EvolutionPanel } from "@/components/deepmind/EvolutionPanel";
import type { TaskGraph } from "@/lib/agentTasks";
import {
  approveMerge,
  beginMerge,
  clearTaskGraph,
  completeMerge,
  createTaskGraph,
  failTask,
  holdForApproval,
  loadTaskGraph,
  mergeRequiresApproval,
  mergeVerificationFailed,
  nextMergeCandidate,
  recordGeneration,
  recoverTaskGraphOnLoad,
  rejectMerge,
  retryTask,
  runnableTasks,
  saveTaskGraph,
  startTask,
  validatePlannedTasks,
} from "@/lib/agentTasks";
import { planTaskGraph, runAgentTask } from "@/services/taskAgents";
import { recordAgentMetric, summarizeAgentMetrics } from "@/lib/agentMetrics";
import { collectConsensusSignals, resolveConsensus } from "@/lib/agentConsensus";
import { recordSharedFinding, clearSharedMemory } from "@/lib/agentSharedMemory";
import { verifyAgentOutput } from "@/lib/agentVerification";
import type { Checkpoint, CheckpointKind, CheckpointMeta, CheckpointStore } from "@/lib/checkpoints";
import { recordDecision } from "@/lib/decisionTimeline";
import {
  canRollback,
  latestStable,
  loadCheckpoints,
  recordCheckpoint,
  restoreSingleFile,
  rollbackToCheckpoint,
  saveCheckpoints,
  toggleStable,
} from "@/lib/checkpoints";
import type { DebugEvidence, DebugSession } from "@/lib/selfDebug";
import { classifyVerification, formatVerification } from "@/lib/buildVerification";
import { assessRepairRisk, computeRepairConfidence, formatRepairConfidence } from "@/lib/repairRiskConfidence";
import { recordEpisode } from "@/lib/conversationEpisodicMemory";
import { recordUnifiedMemory } from "@/lib/memoryUnification";
import { recordCodeChange } from "@/lib/codeChangeMemory";
import { recordFeedbackSignal } from "@/lib/projectMemory";
import { verifyFileFunctionality } from "@/lib/functionalVerification";
import { verifyAllDomains, formatDomainVerdicts } from "@/lib/verificationDomains";
import { isWholeProjectInspectionRequest, inspectWholeProject, formatWholeProjectInspection } from "@/lib/pageInspection";
import { evaluateCompletionClaim, buildCompletionGateInstruction } from "@/lib/completionGate";
import { evaluateWebsiteCompletion, buildWebsiteCompletionInstruction } from "@/lib/websiteCompletionStandard";
import { classifyWebsiteArchetype } from "@/lib/websiteIntelligence";
import { understandWebsiteProject } from "@/lib/websiteProjectUnderstanding";
import { buildWebsitePlan } from "@/lib/websitePlanningEngine";
import { checkRegression, shouldAutoRevert, formatRegressionNotice } from "@/lib/regressionCheck";
import { recordFixLesson, recordPrereleaseFixLesson, recordRegressionLesson } from "@/lib/lessonExtraction";
import { findRelevantLessons, formatProactiveLessons } from "@/lib/proactiveLessons";
import {
  beginRound,
  buildDebugPrompt,
  createDebugSession,
  decideDebugAction,
  formatDebugReport,
  recordVerification,
  type Diagnosis,
} from "@/lib/selfDebug";
import { invokeSkillDirect } from "../lib/reasoningCore/skills/registry";
import { buildProjectSnapshot, buildProjectSource, getLocalStamp, pullState, pushState, REPULL_INTERVAL_MS, setLocalStamp, shouldRepull, stateSyncAvailable, syncDecision } from "@/lib/stateSync";
import { activeBrainConfig } from "@/lib/brainConfig";
import { computeAllowance, formatBudgetStop, type EffortAllowance } from "@/lib/effortBudget";
import type { EvolutionBundle, RouteRecord } from "@/lib/selfImprove";
import {
  adoptEvolutionBundle,
  detectRoutingMistake,
  exportEvolutionBundle,
  measuredMemoryBlockFor,
  performAutoRollbackIfNeeded,
  recordEvidence,
} from "@/lib/selfImprove";
import type { MemorySection, ProjectMemory } from "@/lib/projectMemory";
import {
  evaluateMission,
  resolveMissionOutcome,
  storePendingMission,
  getPendingMission,
  clearPendingMission,
  isPendingConfirmation,
  type ExecutionPath,
} from "@/lib/missionController";
import { refreshProjectIndex, loadProjectIndex } from "@/lib/projectIndex";
import { selectRelevantContext } from "@/lib/contextSelector";
import { buildRequestPlan } from "@/lib/requestPlanner";
import { startRuntimeRun, recordRuntimeStage, finishRuntimeRun, getRecentRuntimeRuns, formatRuntimeRun, formatToolInvocationEvidence, reconcileStaleRuns } from "@/lib/runtimeCoordinator";
import {
  MEMORY_SECTIONS,
  applyBuildFacts,
  extractBuildFacts,
  loadProjectMemory,
  normalizeKey,
  projectMemoryBlock,
  rollbackMemoryTo,
  saveProjectMemory,
} from "@/lib/projectMemory";
import type { BuildVerdict, PromptQueue, QueueRecoveryVerdict } from "@/lib/promptQueue";
import {
  addRunningItem,
  recoverQueueOnLoad,
  afterItemFinished,
  appendItemLog,
  finishItemByServerJob,
  nextQueueItem,
  queueRecoveryVerdict,
  resolveRecovery,
  setItemServerJob,
  setItemStatus,
} from "@/lib/promptQueue";
import { usePromptQueue } from "@/hooks/usePromptQueue";
import { useProjects } from "@/store/ProjectsContext";

type Viewport = "phone" | "tablet" | "desktop";
type MainTab = "preview" | "code" | "history";

const VIEWPORT_WIDTHS: Record<Viewport, string> = {
  phone: "390px",
  tablet: "768px",
  desktop: "100%",
};

const DEVICE_DIMS: Record<Exclude<Viewport, "desktop">, { w: number; h: number }> = {
  phone: { w: 390, h: 780 },
  tablet: { w: 768, h: 1024 },
};

interface ConsoleEntry {
  level: "log" | "info" | "warn" | "error";
  message: string;
  time: number;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Downscales an image file to a data URL (max 1024px, JPEG) to stay under upload limits. */
async function fileToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

// Build persistence lives in @/lib/jobs — every build gets a Job ID and
// continuously checkpoints step/provider/stream/logs/retries so a refresh
// reconnects to the job instead of restarting it.

function timeLabel(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { getProject, updateProject, appendMessage, commitBuild, restoreVersion } = useProjects();

  const project = id ? getProject(id) : undefined;

  const [input, setInput] = useState<string>("");
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [previewKey, setPreviewKey] = useState<number>(0);
  const [fullscreen, setFullscreen] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [building, setBuilding] = useState<boolean>(false);
  /** Chat brain is running — completely separate from `building`; never shows build UI or touches the preview. */
  const [chatting, setChatting] = useState<boolean>(false);
  const [chatModeLabel, setChatModeLabel] = useState<string>("AI_CHAT");
  const [streamText, setStreamText] = useState<string>("");
  const [mainTab, setMainTab] = useState<MainTab>("preview");
  const [diffVersionId, setDiffVersionId] = useState<string | null>(null);
  const [pushing, setPushing] = useState<boolean>(false);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [planMode, setPlanMode] = useState<boolean>(false);
  const [pendingPlan, setPendingPlan] = useState<boolean>(false);
  /** CT-3 (Phase 3 enforcement): a build whose actual file scope materially exceeded the
   * pre-generation plan — held, NOT committed, until the user explicitly approves or
   * asks for a narrower retry. Replaces the old post-hoc "Plan drift" report line, which
   * only reported drift after the files were already committed. */
  const [pendingScopeDrift, setPendingScopeDrift] = useState<{ plannedScopeSize: number; actualCount: number; outside: string[] } | null>(null);
  const pendingScopeCommitRef = useRef<{ run: () => void; text: string } | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [agentEvents, setAgentEvents] = useState<AgentEvent[]>([]);
  const [recording, setRecording] = useState<boolean>(false);
  const [stoppedMidBuild, setStoppedMidBuild] = useState<boolean>(false);
  /** Set whenever a build ends with NO files written — drives recovery buttons + the preview explanation banner. */
  const [lastFailure, setLastFailure] = useState<{ prompt: string; images: string[]; reason: string } | null>(null);
  /** "Force build with next provider": rotates the failover chain for the NEXT build only. */
  const forcedOffsetRef = useRef<number>(0);
  const [landscape, setLandscape] = useState<boolean>(false);
  const [showConsole, setShowConsole] = useState<boolean>(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [smokeHtml, setSmokeHtml] = useState<string | null>(null);
  // AUN2 Phase 1 (Section 20 — Runtime Observability): a real in-app surface for
  // getRecentRuntimeRuns/formatRuntimeRun — previously these existed and were
  // tested but nothing in the running app showed them to a user.
  const [showRuntimeTrace, setShowRuntimeTrace] = useState<boolean>(false);
  const [teamEnabled, setTeamEnabled] = useState<boolean>(() => loadTeamSettings().enabled);
  const [teamMembers, setTeamMembers] = useState<TeamMemberState[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const previewErrorsRef = useRef<string[]>([]);
  const [previewErrorCount, setPreviewErrorCount] = useState<number>(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const prevFilesRef = useRef<{ path: string; content: string }[] | null>(null);
  const lastGoodRef = useRef<string>("");
  const currentDocRef = useRef<string>("");
  const [previewDoc, setPreviewDoc] = useState<string>("");
  /** Last time the STREAMING preview was refreshed — throttles mid-build iframe reloads (anti-flicker). */
  const lastStreamDocAtRef = useRef<number>(0);
  const [whiteScreen, setWhiteScreen] = useState<boolean>(false);
  const autoFixTimerRef = useRef<number | null>(null);
  /**
   * State-based success gate: holds the self-test verdict for the CURRENT
   * build only (null = not reported yet). Reset to null the instant a new
   * build's smoke test is dispatched, set true/false when the hidden iframe
   * actually reports back. classifyVerification() requires this to be `true`
   * before it will ever return "passed" — so a "Succeeded" final state can
   * never be shown from wording alone, only from this real signal.
   */
  const selfTestPassedRef = useRef<boolean | null>(null);
  /**
   * Tags which build/round the CURRENT hidden smoke-test dispatch belongs to.
   * A build immediately followed by an auto-fix or reviewer round can dispatch
   * a second smoke test before the first one's iframe has finished reporting
   * back — without an id, that late/stale report could be misattributed to
   * the wrong round. Only a report whose testId matches this ref is accepted.
   */
  const activeSmokeTestIdRef = useRef<string | null>(null);
  /**
   * Generalized stale-result guard (Phase 1): tags the CURRENTLY active build
   * job id so a late reviewer result from an OLD job (e.g. the user started a
   * new build before the old reviewer round replied) can't act on stale data.
   */
  const activeJobGuardRef = useRef(createAsyncGuard());
  const [nodeStatus, setNodeStatus] = useState<SandboxStatus | null>(null);
  const [nodeLogs, setNodeLogs] = useState<string>("");
  const nodeStopRef = useRef<(() => void) | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const files = useMemo(() => project?.files ?? [], [project]);
  const html = useMemo(() => bundleFiles(files), [files]);

  /**
   * Project Persistent Memory (Phase 2). The ref holds the live copy so async
   * build callbacks never work on a stale closure; the tick re-renders the panel.
   */
  const memoryRef = useRef<ProjectMemory | null>(null);
  const [memoryTick, setMemoryTick] = useState<number>(0);
  const [memAiBusy, setMemAiBusy] = useState<boolean>(false);
  const projectMemory = useMemo(() => {
    if (!project) return null;
    if (!memoryRef.current || memoryRef.current.projectId !== project.id) {
      memoryRef.current = loadProjectMemory(project.id);
    }
    void memoryTick;
    return memoryRef.current;
  }, [project, memoryTick]);
  const mutateMemory = useCallback(
    (fn: (m: ProjectMemory) => ProjectMemory) => {
      if (!project) return;
      const base =
        memoryRef.current && memoryRef.current.projectId === project.id ? memoryRef.current : loadProjectMemory(project.id);
      const next = fn(base);
      if (next === base) return;
      memoryRef.current = next;
      saveProjectMemory(next);
      setMemoryTick((t) => t + 1);
    },
    [project],
  );
  /**
   * THE Phase 2 gate: project memory updates happen here and ONLY here — every
   * call site sits directly after a commitBuild that physically succeeded.
   * Failed/cancelled builds never reach this function. Extraction is
   * deterministic (no AI request); a memory failure never breaks the build.
   */
  const recordBuildInMemory = useCallback(
    (buildId: string, prompt: string, committedFiles: { path: string; content: string }[], firstBuild: boolean) => {
      if (!project || committedFiles.length === 0) return;
      try {
        const facts = extractBuildFacts({ prompt, committedFiles, firstBuild });
        mutateMemory(
          (m) => applyBuildFacts(m, facts, { buildId, prompt, files: committedFiles.map((f) => f.path) }).memory,
        );
      } catch (err) {
        console.error("[projmem] recording failed (the build itself is unaffected)", err);
      }
    },
    [project, mutateMemory],
  );
  /** Manual AI summarization — the ONLY non-deterministic memory path, never automatic. */
  const handleMemoryAiSummarize = useCallback(async () => {
    if (!project || memAiBusy) return;
    setMemAiBusy(true);
    try {
      const mem =
        memoryRef.current && memoryRef.current.projectId === project.id ? memoryRef.current : loadProjectMemory(project.id);
      const recent = project.messages
        .slice(-8)
        .map((m) => `${m.role === "user" ? "USER" : "AI"}: ${m.content.replace(/\s+/g, " ").slice(0, 300)}`)
        .join("\n");
      const facts = await summarizeProjectMemoryFacts(projectMemoryBlock(mem.entries), recent, MEMORY_SECTIONS);
      if (facts.length === 0) {
        toast.info("AI summarization found nothing new worth remembering");
        return;
      }
      let added = 0;
      let updated = 0;
      let conflicts = 0;
      mutateMemory((m) => {
        const r = applyBuildFacts(
          m,
          facts.map((f) => ({ section: f.section as MemorySection, key: normalizeKey(f.text), text: f.text })),
          { buildId: "ai-summary", prompt: "Manual AI summarization", files: [] },
          "Manual AI summarization",
        );
        added = r.added;
        updated = r.updated;
        conflicts = r.conflicts;
        return r.memory;
      });
      toast.success(
        `AI summarization: ${added} added, ${updated} updated${conflicts > 0 ? `, ${conflicts} conflict(s) with locked entries need your decision` : ""}`,
      );
    } catch (err) {
      toast.error(`AI summarization failed: ${((err as Error).message || "unknown").slice(0, 140)}`);
    } finally {
      setMemAiBusy(false);
    }
  }, [project, memAiBusy, mutateMemory]);

  /**
   * Checkpoint & Rollback (Phase 3) — ref + tick, same pattern as memory.
   * Checkpoints are recorded before every build and after every successful
   * commit; stored as diffs (see lib/checkpoints.ts).
   */
  const checkpointsRef = useRef<CheckpointStore | null>(null);
  const [checkpointTick, setCheckpointTick] = useState<number>(0);
  const checkpointStore = useMemo(() => {
    if (!project) return null;
    if (!checkpointsRef.current || checkpointsRef.current.projectId !== project.id) {
      checkpointsRef.current = loadCheckpoints(project.id);
    }
    void checkpointTick;
    return checkpointsRef.current;
  }, [project, checkpointTick]);
  const mutateCheckpoints = useCallback(
    (fn: (s: CheckpointStore) => CheckpointStore) => {
      if (!project) return;
      const base =
        checkpointsRef.current && checkpointsRef.current.projectId === project.id
          ? checkpointsRef.current
          : loadCheckpoints(project.id);
      const next = fn(base);
      if (next === base) return;
      checkpointsRef.current = next;
      saveCheckpoints(next);
      setCheckpointTick((t) => t + 1);
    },
    [project],
  );
  /** Never breaks a build — checkpoint failures are logged, not thrown. */
  const recordProjectCheckpoint = useCallback(
    (kind: CheckpointKind, label: string, cpFiles: { path: string; content: string }[], meta?: Partial<CheckpointMeta>) => {
      let createdCheckpoint: Checkpoint | null = null;
      try {
        mutateCheckpoints((s) => {
          const next = recordCheckpoint(s, cpFiles, { kind, label, memoryVersion: memoryRef.current?.version, ...meta });
          createdCheckpoint = next.checkpoints[next.checkpoints.length - 1] ?? null;
          return next;
        });
        // Decision Timeline: log the "why" alongside the checkpoint, not just the state snapshot.
        if (project && (kind === "post-build" || kind === "rollback")) {
          recordDecision(
            project.id,
            kind === "rollback" ? "rollback" : "build",
            label,
            kind === "rollback"
              ? "Restored to a previous checkpoint after a regression or explicit rollback request."
              : (meta?.prompt ? `Built from request: "${meta.prompt}"` : "Build committed."),
            cpFiles.map((f) => f.path),
          );
          // Section 10 (Code Change Memory): the plain, unconditional "file X changed
          // for reason Y" fact, distinct from the "fix" category which only records
          // a change after it's PROVEN successful.
          recordCodeChange(
            project.id,
            {
              files: cpFiles.map((f) => f.path),
              reasoning: kind === "rollback"
                ? "Restored to a previous checkpoint after a regression or explicit rollback request."
                : (meta?.prompt ? `Built from request: "${meta.prompt}"` : "Build committed."),
              verificationOutcome: "unverified",
              rollbackOf: kind === "rollback" ? label : undefined,
            },
            "Workspace.recordProjectCheckpoint (primary commit/rollback path)",
            0.75,
          );
          if (kind === "post-build" && runtimeRunIdRef.current) {
            recordRuntimeStage(project.id, runtimeRunIdRef.current, "save", `Checkpoint committed: ${label}`);
            recordRuntimeStage(project.id, runtimeRunIdRef.current, "memory_update", "Recorded decision + checkpoint metadata");
          }
        }
      } catch (err) {
        console.error("[checkpoints] recording failed (the build itself is unaffected)", err);
      }
      return createdCheckpoint;
    },
    [mutateCheckpoints, project],
  );

  /** During a build, merge partially streamed files over the current set */
  const liveFiles = useMemo(() => {
    if (!building) return files;
    const partial = extractPartialFiles(streamText);
    return partial.length > 0 ? mergeFiles(files, partial) : files;
  }, [building, streamText, files]);

  const liveHtml = useMemo(() => {
    // Not streaming: real bundle, or an HONEST fallback when it can't render
    // (Node backend project / build without index.html) — never a silent blank.
    if (!building) return bundleFilesForPreview(files) || previewFallbackDoc(files);
    const bundled = bundleFilesForPreview(liveFiles);
    return bundled.length > 200 ? bundled : html;
  }, [building, liveFiles, files, html]);

  /** Hot-swap preview (Phase 21): css-only edits are patched into the running
   *  iframe via postMessage instead of a full reload — no flash, state kept. */
  useEffect(() => {
    if (building) {
      prevFilesRef.current = null;
      // ANTI-FLICKER: during a build the stream produces new HTML every few
      // hundred ms; reloading the iframe each time made the preview blink
      // on/off constantly. Refresh the streaming preview at most every 5s
      // (the first snapshot shows immediately). The FINAL result always
      // renders right away via the non-building branch below.
      const now = Date.now();
      if (currentDocRef.current && now - lastStreamDocAtRef.current < 5000) return;
      lastStreamDocAtRef.current = now;
      setPreviewDoc(liveHtml);
      currentDocRef.current = liveHtml;
      return;
    }
    lastStreamDocAtRef.current = 0;
    const prev = prevFilesRef.current;
    prevFilesRef.current = files;
    if (prev) {
      const cssPatch = cssOnlyDiff(prev, files);
      if (cssPatch && iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ type: "aun-hotswap-css", styles: cssPatch }, "*");
        return;
      }
    }
    setPreviewDoc(liveHtml);
    currentDocRef.current = liveHtml;
  }, [liveHtml, building, files]);

  /** Collects runtime errors + console logs reported by the sandboxed preview */
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; message?: string; level?: string } | null;
      if (data?.type === "aun-preview-error" && typeof data.message === "string") {
        if (previewErrorsRef.current.length < 10 && !previewErrorsRef.current.includes(data.message)) {
          previewErrorsRef.current.push(data.message);
          setPreviewErrorCount(previewErrorsRef.current.length);
        }
      }
      if (data?.type === "aun-preview-ok") {
        lastGoodRef.current = currentDocRef.current;
        setWhiteScreen(false);
      }
      if (data?.type === "aun-preview-error" && typeof data.message === "string" && data.message.startsWith("WHITE SCREEN")) {
        setWhiteScreen(true);
      }
      if (data?.type === "aun-preview-log" && typeof data.message === "string") {
        const level: ConsoleEntry["level"] =
          data.level === "warn" || data.level === "error" || data.level === "info" ? data.level : "log";
        setConsoleLogs((prev) => [...prev.slice(-199), { level, message: data.message ?? "", time: Date.now() }]);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => () => {
    if (autoFixTimerRef.current !== null) window.clearTimeout(autoFixTimerRef.current);
  }, []);

  // AUN2 Phase 1 (Section 15 — Recovery Engine, web parity): reads back any run
  // left dangling (outcome still null) from a real crash/tab-close mid-run and
  // honestly marks it "stopped", matching mobile's equivalent call on load.
  useEffect(() => {
    if (!project) return;
    reconcileStaleRuns(project.id);
  }, [project?.id]);

  /** Receives the hidden smoke-test iframe's pass/fail report (Phase 13 self-testing) */
  useEffect(() => {
    if (!project) return;
    const projectId = project.id;
    const onSmoke = (event: MessageEvent) => {
      const data = event.data as { type?: string; results?: SmokeResult[]; testId?: string } | null;
      if (data?.type !== "aun-smoke-report" || !Array.isArray(data.results)) return;
      // Reject a stale report from a previous build/round's smoke dispatch.
      if (activeSmokeTestIdRef.current !== null && data.testId !== activeSmokeTestIdRef.current) return;
      setSmokeHtml(null);
      const results = data.results;
      const failed = results.filter((r) => !r.pass);
      selfTestPassedRef.current = failed.length === 0;
      if (failed.length === 0) {
        appendMessage(projectId, {
          role: "assistant",
          content: `\u{1F9EA} Self-test passed \u2014 ${results.length}/${results.length} checks OK: ${results.map((r) => r.name).join(", ")}.`,
        });
      } else {
        appendMessage(projectId, {
          role: "assistant",
          content: `\u{1F9EA} Self-test: ${results.length - failed.length}/${results.length} checks passed. Failures:\n${failed
            .map((f) => `- ${f.name}${f.detail ? `: ${f.detail}` : ""}`)
            .join("\n")}`,
        });
        for (const f of failed) {
          const msg = `Self-test failure \u2014 ${f.name}${f.detail ? `: ${f.detail}` : ""}`;
          if (previewErrorsRef.current.length < 10 && !previewErrorsRef.current.includes(msg)) {
            previewErrorsRef.current.push(msg);
            setPreviewErrorCount(previewErrorsRef.current.length);
          }
        }
      }
    };
    window.addEventListener("message", onSmoke);
    return () => window.removeEventListener("message", onSmoke);
  }, [project, appendMessage]);

  const sortedFiles = useMemo(() => sortFiles(building ? liveFiles : files), [building, liveFiles, files]);
  const [selectedPath, setSelectedPath] = useState<string>("index.html");
  const selectedFile = useMemo(
    () => sortedFiles.find((f) => f.path === selectedPath) ?? sortedFiles[0],
    [sortedFiles, selectedPath],
  );

  /** Live task checklist parsed from the stream (Rork-style todos) */
  const buildTasks = useMemo<BuildTask[]>(
    () => (building ? extractTasks(streamText) : []),
    [building, streamText],
  );

  /** Elapsed seconds since the build started — so "Thinking…" never looks frozen */
  const [buildElapsed, setBuildElapsed] = useState<number>(0);
  useEffect(() => {
    if (!building) {
      setBuildElapsed(0);
      return;
    }
    const start = Date.now();
    const t = window.setInterval(() => setBuildElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [building]);

  /** Which file is being written right now + how many are done (live activity) */
  const liveWriting = useMemo<{ current: string | null; count: number }>(() => {
    if (!building || streamText.length === 0) return { current: null, count: 0 };
    const partial = extractPartialFiles(streamText);
    return { current: partial.slice(-1)[0]?.path ?? null, count: partial.length };
  }, [building, streamText]);

  /** While streaming, auto-follow the file currently being written */
  useEffect(() => {
    if (!building) return;
    const partial = extractPartialFiles(streamText);
    const last = partial.slice(-1)[0];
    if (last) setSelectedPath(last.path);
  }, [building, streamText]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [project?.messages.length, building, streamText.length > 0]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const runBuildRef = useRef<
    ((text: string, usePlan: boolean, imgs: string[], fixRound?: number, routedAsBuild?: boolean) => Promise<void>) | null
  >(null);

  /** Interrupted/live persistent job for this project — drives the reconnect banner. */
  const [interruptedJob, setInterruptedJob] = useState<{
    job: BuildJob;
    recovered: ReturnType<typeof recoverCompletedFiles>;
    live: boolean;
  } | null>(null);

  /** Warn before leaving mid-build — the AI stream lives in this tab and dies with it. */
  useEffect(() => {
    if (!building) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [building]);

  /**
   * SYNCHRONOUS execution lock — the single owner of the workspace. React
   * state (`building`/`chatting`) updates asynchronously, so two rapid calls
   * (e.g. a double-click on “Approve plan & start build”) could BOTH pass the
   * state guard and run the same build twice. This ref locks instantly on
   * entry and releases in finally — BUILD, chat, and server-job reattach can
   * never own the workspace at the same time.
   */
  const busyLockRef = useRef<boolean>(false);
  /** Mission Controller: execution path selected by the gate (or resumed from
   * a held pending decision) for the CURRENT runBuild call — consulted right
   * below when sizing the effort allowance / agent delegation. */
  const missionExecutionPathRef = useRef<ExecutionPath>("standard_build");
  /** AUN2 Phase 1 (Runtime Coordinator, Section 9 web mirror): the in-flight run id shared across the sanity gate, planning, verification, and learning call sites below. */
  const runtimeRunIdRef = useRef<string | null>(null);

  /** Agent Tasks (Phase 5) — in-flight generation ids (duplicate prevention) + per-task aborts + sync merge lock. */
  const taskInFlightRef = useRef<Set<string>>(new Set());
  const taskAbortsRef = useRef<Map<string, AbortController>>(new Map());
  const taskMergingRef = useRef<boolean>(false);

  /** Evidence-first self-debugger session (Phase 4) — resets on every user-initiated build. */
  const debugSessionRef = useRef<DebugSession | null>(null);
  /** Phase 20: effort budget sized once per user-initiated request (fixRound 0), reused across its debug rounds. */
  const effortAllowanceRef = useRef<EffortAllowance>(computeAllowance(""));
  const selfDebugRef = useRef<((currentFiles: { path: string; content: string }[], nextRound: number) => void) | null>(null);

  /** Server job ids that proved unreachable — for these the local checkpoint banner is the fallback. */
  const serverUnreachableRef = useRef<Set<string>>(new Set());
  /** One-shot guard so a server job is auto-reattached only once per id. */
  const reattachedRef = useRef<string | null>(null);

  // ---- Prompt Queue (patch — additive) ------------------------------------
  /** Per-project persistent FIFO prompt queue (survives reload/restart). */
  const { queue, updateQueue } = usePromptQueue(project?.id ?? "");
  /** Honest outcome of the LAST runBuild call — "success" only when files were physically committed. */
  const buildVerdictRef = useRef<BuildVerdict>("failed");
  /** While a queue item runs, every build activity line is mirrored into its live log. */
  const queueLogSinkRef = useRef<((line: string) => void) | null>(null);
  /** Id of the queue item currently executing — synchronous re-entry guard for the runner. */
  const queueActiveItemRef = useRef<string | null>(null);
  /** While a queue/manual item runs, the server job id is linked to it the moment the server build starts. */
  const queueServerJobSinkRef = useRef<((serverJobId: string) => void) | null>(null);
  /** Items whose recovery check is currently in flight — prevents double-fetching the same verdict. */
  const queueRecoveryBusyRef = useRef<Set<string>>(new Set());

  /**
   * Job reconnect (Phase 24): on mount — and every 2.5s while the banner may be
   * relevant — look up the persistent job for this project. A fresh heartbeat
   * means the job is executing LIVE in another tab: subscribe read-only (via
   * storage events + polling) and NEVER restart it. A stale heartbeat means the
   * tab died mid-build: offer checkpoint resume (recovered files are kept).
   */
  useEffect(() => {
    if (!project) return;
    if (building) {
      setInterruptedJob(null);
      return;
    }
    const projectId = project.id;
    const refresh = () => {
      const job = loadActiveJob(projectId);
      // Automatic fix rounds are never offered for resume — the original build
      // already committed; a leftover fix-round job is just cleared.
      if (job && job.fixRound > 0) {
        clearJob(projectId);
        setInterruptedJob(null);
        return;
      }
      // Jobs running on the COMPANION SERVER are auto-reattached by the effect
      // below (never restarted) — no local resume banner for them, unless the
      // server proved unreachable (then the local checkpoint is the fallback).
      if (job?.serverJobId && !serverUnreachableRef.current.has(job.serverJobId)) {
        setInterruptedJob(null);
        return;
      }
      if (!job) {
        setInterruptedJob(null);
        return;
      }
      setInterruptedJob({ job, recovered: recoverCompletedFiles(job, parseBuildOutput), live: isJobLive(job) });
    };
    refresh();
    const timer = window.setInterval(refresh, 2500);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", refresh);
    };
  }, [project?.id, building]);

  const runBuild = useCallback(
    async (text: string, usePlan: boolean, imgs: string[], fixRound: number = 0, routedAsBuild: boolean = false) => {
      if (!project || building) return;
      if (busyLockRef.current) {
        console.warn("[build] duplicate execution blocked — the workspace is already owned by a running build/chat");
        return;
      }
      busyLockRef.current = true;
      // Queue verdict: pessimistic by default — flipped to "success" ONLY at the
      // physical commit point below (files written + version snapshot saved).
      buildVerdictRef.current = "failed";
      // Phase 6 observer: a fix-flavored prompt right after builds exist = user correction.
      if (fixRound === 0 && (project.versions ?? []).length > 0 && /\b(fix|broken|wrong|not working|doesn't work|does not work)\b/i.test(text)) {
        recordEvidence("user-correction", text.slice(0, 140));
      }
      appendMessage(project.id, {
        role: fixRound > 0 ? "assistant" : "user",
        content:
          fixRound > 0
            ? `🔧 Self-fix round ${fixRound}/${effortAllowanceRef.current.maxDebugRounds} — the preview reported errors, fixing them now…`
            : imgs.length > 0
              ? `${text}\n📎 ${imgs.length} image(s) attached`
              : text,
      });
      // AUN2 Phase 1 (Runtime Coordinator, Section 9 & 28 web mirror): one
      // tracked run per real user request, same ten-stage contract as expo's
      // runtimeCoordinator.ts. "intake" fires right here, before the sanity
      // gate below runs — mirrors buildEngine.ts's startRuntimeRun call site.
      const runtimeRunId = fixRound === 0 ? startRuntimeRun(project.id, text) : (runtimeRunIdRef.current ?? startRuntimeRun(project.id, text));
      runtimeRunIdRef.current = runtimeRunId;
      if (fixRound === 0) recordRuntimeStage(project.id, runtimeRunId, "intake", `Fresh request: "${text.slice(0, 80)}"`);
      // Phase 26: proactively surface relevant past lessons BEFORE the build
      // starts, only for a fresh user request (self-fix rounds already get
      // the same memory passively via the system prompt, no need to repeat).
      if (fixRound === 0) {
        const heads = formatProactiveLessons(findRelevantLessons(text));
        if (heads) appendMessage(project.id, { role: "assistant", content: heads });
        // Mission Controller: check against project memory BEFORE spending real
        // effort. Pending-decision flow: if a PRIOR message was held
        // (blocked/reject_low_value) and THIS message reads as an explicit
        // confirmation, resume the ORIGINAL held request verbatim — the user
        // never has to rewrite/repeat it — bypassing the gate entirely.
        const mem = memoryRef.current && memoryRef.current.projectId === project.id ? memoryRef.current : loadProjectMemory(project.id);
        const pending = getPendingMission(project.id);
        missionExecutionPathRef.current = "standard_build";
        if (pending && isPendingConfirmation(text)) {
          clearPendingMission(project.id);
          appendMessage(project.id, { role: "assistant", content: `👍 Resuming the held request: "${pending.originalText}"` });
          missionExecutionPathRef.current = pending.verdict.selectedExecutionPath;
          text = pending.originalText;
        } else {
          const mission = evaluateMission(text, mem);
          if (mission.userMessage) {
            appendMessage(project.id, { role: "assistant", content: mission.userMessage });
          }
          if (mission.decision !== "proceed") {
            recordDecision(
              project.id,
              mission.decision === "reuse" ? "reuse" : mission.holdForConfirmation ? "rejection" : "build",
              mission.userMessage || mission.reason,
              mission.reason,
            );
          }
          // AUN2 Phase 1 (Section 18, Human Approval Gates — web mirror of
          // buildEngine.ts's mobile sanity_gate recording): record the SAME
          // real mission-controller verdict as the sanity_gate stage's status
          // ("held" for a confirmation-required hold, "blocked" for any other
          // non-proceed verdict, "ok" once it actually proceeds) so a run's
          // trace on web shows the true gate outcome, not just that intake fired.
          recordRuntimeStage(
            project.id,
            runtimeRunId,
            "sanity_gate",
            `${mission.decision}: ${mission.reason}`,
            mission.holdForConfirmation ? "held" : mission.decision === "proceed" ? "ok" : "blocked",
          );
          if (mission.holdForConfirmation) {
            storePendingMission(project.id, text, mission);
          }
          const outcome = resolveMissionOutcome(mission);
          if (outcome.shortCircuit) {
            setBuilding(false);
            return;
          }
          missionExecutionPathRef.current = outcome.proceedWithPath;
        }
      }
      setBuilding(true);
      setStreamText("");
      setAgentEvents([]);
      setPendingPlan(false);
      setStoppedMidBuild(false);
      setInterruptedJob(null);
      setTeamMembers([]);
      setLastFailure(null);
      const forcedOffset = forcedOffsetRef.current;
      forcedOffsetRef.current = 0;
      // Persistent job (Phase 24): unique Job ID + continuous checkpoints so a
      // refresh reconnects to this job instead of restarting it.
      const job = createJob(project.id, text, fixRound);
      // Phase 4: a USER-initiated build starts a fresh debug session — old
      // diagnoses never leak into the next feature request.
      if (fixRound === 0) {
        debugSessionRef.current = null;
        // Phase 20: size this request's allowance ONCE, before any work starts —
        // reused for every self-fix round it triggers.
        // Mission Controller: a selected minimal_patch/full_planning path
        // overrides the normal agent-delegation heuristic for THIS request —
        // reduce_scope/cheaper_path genuinely skip agent delegation instead of
        // just being an annotation, and full_planning genuinely forces it on.
        const missionPath = missionExecutionPathRef.current;
        const forcedDelegation = missionPath === "minimal_patch" ? false : missionPath === "full_planning" ? true : teamEnabled || isBigBuild(text, project.files.length === 0);
        effortAllowanceRef.current = computeAllowance(text, { needsAgentDelegation: forcedDelegation });
      }
      // Phase 3: checkpoint BEFORE every build (deduped when the state is
      // already checkpointed — no noise, no wasted quota).
      const preBuildCp = recordProjectCheckpoint("pre-build", `Before: ${text.slice(0, 90)}`, project.files, {
        buildId: job.id,
        prompt: text,
        queueItemId: queueActiveItemRef.current ?? undefined,
        runtimeRunId: runtimeRunIdRef.current ?? undefined,
      });
      if (preBuildCp) void updateBuildSession(project.id, (s) => ({ ...s, lastCheckpointId: preBuildCp.id }));
      const controller = new AbortController();
      abortRef.current = controller;
      // Build Coordinator (Phase 1): ONE shared network-attempt ceiling for this
      // whole user turn — the initial build below AND every silent repair round
      // it triggers share this same counter instead of each getting its own.
      const executionBudget = createExecutionBudget(job.id);
      // Stale-result guard (Phase 1): this job id becomes the active one — any
      // reviewer/delayed result tagged with an OLDER job id is ignored below.
      beginAsync(activeJobGuardRef.current, job.id);

      /** Local copy of all agent events for the persisted activity log (state updates are async). */
      const buildEvents: AgentEvent[] = [];
      const pushEvent = (event: AgentEvent) => {
        buildEvents.push(event);
        setAgentEvents((prev) => [...prev, event]);
        // Live per-prompt log for the Queue panel (no-op outside queue runs).
        queueLogSinkRef.current?.(
          `${event.type === "tool_error" ? "✗" : event.type === "tool_end" ? "✓" : "→"} ${event.tool}: ${event.detail}`,
        );
        // Checkpoint every pipeline step — step, provider, retries and log lines
        // survive a refresh and feed the reconnect banner.
        checkpointJob(project.id, {
          step: `${event.tool}: ${event.detail}`,
          provider: event.tool === "provider" && event.type === "tool_start" ? event.detail : undefined,
          retries: buildEvents.filter((e) => e.type === "tool_error").length,
          logs: buildEvents
            .map((e) => `${e.type === "tool_error" ? "✗" : e.type === "tool_end" ? "✓" : "→"} ${e.tool}: ${e.detail}`)
            .slice(-60),
        });
      };
      /** Compact, persisted activity lines for the collapsible log inside the chat message. */
      const activityLog = () =>
        buildEvents
          .map((e) => `${e.type === "tool_error" ? "✗" : e.type === "tool_end" ? "✓" : "→"} ${e.tool}: ${e.detail}`)
          .slice(-60);
      // ONE decision per request: when the router already decided this message is
      // a BUILD (routedAsBuild), that decision is final — this path must never
      // re-classify the same text and silently disagree with it. The local
      // heuristic remains only as the safety net for entry points that have no
      // routing decision (resume/reconnect flows).
      const chatOnly = !routedAsBuild && !usePlan && fixRound === 0 && imgs.length === 0 && isConversational(text);
      const placeholderNote =
        project.files.length === 0
          ? " The preview is still showing the starter placeholder (“Your app starts here”) because no files exist yet."
          : "";

      // Declared OUTSIDE the try so the catch below (provider disconnect) can
      // reach the preserved partial output and the one recovery chokepoint.
      let partialRaw = "";
      let attemptTruncationRecovery: (
        rawOutput: string,
        baseFiles: typeof project.files,
        label: string,
      ) => Promise<{ files: typeof project.files | null; reason: string | null; truncated: boolean }> = async () => ({
        files: null,
        reason: null,
        truncated: false,
      });
      try {
        pushEvent({
          type: "tool_start",
          tool: "engine",
          detail: chatOnly ? "Chat mode — answering with full project context…" : "Understanding request…",
        });
        if (!chatOnly && !usePlan) pushEvent({ type: "tool_start", tool: "engine", detail: "Planning app structure & choosing provider…" });
        // Subagent team (Phase 16): for big builds, Researcher + Designer run in
        // parallel with isolated contexts before the Coder starts.
        let teamPrework: { researchBrief: string; designSpec: string; planChecklist: string } | undefined;
        // Phase 4: the team is no longer an opt-in mode — the router already
        // decided this is a big build, so Researcher/Designer/Planner run
        // automatically. The manual "Team" toggle still force-enables them for
        // requests that wouldn't otherwise qualify.
        const scheduledAsTeam = (teamEnabled || isBigBuild(text, project.files.length === 0)) && !usePlan && fixRound === 0 && isBigBuild(text, project.files.length === 0);
        // AUN2 Phase 1 (Section 22/28): web's real scheduling decision — same
        // heuristic mobile's buildEngine.ts uses to pick agent-team vs. single-step
        // — is now recorded as its own "scheduling" stage instead of only implicitly
        // happening. Fires for EVERY request (single-step included), not just big ones.
        if (runtimeRunIdRef.current) {
          recordRuntimeStage(
            project.id,
            runtimeRunIdRef.current,
            "scheduling",
            scheduledAsTeam
              ? "Scheduling a specialist agent team with scoped file ownership"
              : "Single-step request — scheduled as one direct generation task",
          );
        }
        if (scheduledAsTeam) {
          setTeamMembers([
            { role: "planner", status: "working", detail: "Starting…" },
            { role: "researcher", status: "working", detail: "Starting…" },
            { role: "designer", status: "working", detail: "Starting…" },
          ]);
          teamPrework = await runTeamPrework(
            text,
            (member) =>
              setTeamMembers((prev) => {
                const next = prev.filter((m) => m.role !== member.role);
                return [...next, member];
              }),
            controller.signal,
            executionBudget,
            project.id,
          );
          if (!teamPrework.researchBrief && !teamPrework.designSpec && !teamPrework.planChecklist) teamPrework = undefined;
        }
        const conns = loadConnections();
        const supabase =
          conns.supabaseUrl && conns.supabaseAnonKey
            ? { url: conns.supabaseUrl, anonKey: conns.supabaseAnonKey }
            : undefined;
        // BACKGROUND SERVER BUILD (Phase 25): when the companion server is
        // connected, the AI generation runs ON THE SERVER as a persistent job —
        // closing/refreshing this browser does NOT stop it; the browser merely
        // attaches and mirrors progress. Any failure on this path falls back to
        // the original in-browser build below, which stays fully intact.
        // Phase 7 (Show Its Reasoning): a real, honest "before" summary — what
        // was understood, which files were picked and why, and how big/risky
        // this looks — shown to the user BEFORE any generation happens. Reuses
        // the same zero-AI-call signals Phase 2/3 already compute for the
        // model's own prompt, just surfaced visibly here too.
        let plannedScopeSize: number | null = null;
        // CT-3 (Phase 3 enforcement, reopened BL-5/BL-21/BL-22): the permitted scope for
        // THIS request, defined BEFORE generation runs — the actual proposed file list is
        // compared against this set before commit, below, instead of only being reported
        // as drift after the fact.
        let plannedPaths: Set<string> | null = null;
        try {
          const reasoningIndex = loadProjectIndex(project.id);
          const reasoningSelection = selectRelevantContext(project.files, reasoningIndex, text, project.id);
          const reasoningPlan = buildRequestPlan(text, reasoningSelection.primary.length, 0, 0, project.files.length);
          // Backlog BL-5 (Phase 3 gap): the plan was shown but never checked
          // against what actually happened — capture the planned file-scope size
          // here so the post-build report can flag real drift, not just display
          // the plan and forget it.
          plannedScopeSize = reasoningSelection.primary.length;
          plannedPaths = new Set(reasoningSelection.primary.map((f) => f.path));
          const fileReasons = reasoningSelection.narrowed
            ? reasoningSelection.primary.slice(0, 8).map((f) => `${f.path} (${reasoningSelection.reasons[f.path] ?? "included"})`).join(", ")
            : `all ${project.files.length} project file(s) — project small enough that nothing was narrowed`;
          pushEvent({
            type: "tool_start",
            tool: "reasoning",
            detail: `Understood as a ${reasoningPlan.size}/${reasoningPlan.risk}-risk request. Files in scope: ${fileReasons}.`,
          });
          // AUN2 Phase 1 (Section 22/28 — Production Wiring / Expo/Web Parity):
          // web was missing a real "planning" stage recording — mobile's
          // buildEngine.ts records this from the SAME buildRequestPlan() call.
          // Records the real, just-computed size/risk, not a placeholder.
          if (runtimeRunIdRef.current) {
            recordRuntimeStage(project.id, runtimeRunIdRef.current, "planning", `size=${reasoningPlan.size}, risk=${reasoningPlan.risk} — ${fileReasons}`);
          }
        } catch (reasoningErr) {
          // Display-only — never let this block the actual build. But stay honest:
          // a silent skip here would look like nothing was reasoned about, which
          // violates the "no fabricated certainty" rule just as much as overclaiming.
          pushEvent({
            type: "tool_error",
            tool: "reasoning",
            detail: `Could not compute the pre-build reasoning summary (${reasoningErr instanceof Error ? reasoningErr.message : String(reasoningErr)}) — proceeding without it.`,
          });
        }
        let raw = "";
        let ranOnServer = false;
        /**
         * ONE recovery chokepoint for every truncation-shaped failure on this
         * foreground path (silent repair, empty-after-retries, provider
         * disconnect). Detects the unterminated block, persists recovery state
         * in BuildSession, asks the SAME provider for only the missing
         * continuation, then automatically fails over — and returns a
         * parser-validated file set the CALLER commits exactly once.
         */
        attemptTruncationRecovery = async (
          rawOutput: string,
          baseFiles: typeof project.files,
          label: string,
        ): Promise<{ files: typeof project.files | null; reason: string | null; truncated: boolean }> => {
          const incomplete = detectIncompleteBlock(rawOutput);
          if (!incomplete.incomplete || !incomplete.kind) return { files: null, reason: null, truncated: false };
          const recoveryJobId = `${label}-${Date.now()}`;
          pushEvent({
            type: "tool_start",
            tool: "parser",
            detail: `truncated ${incomplete.kind} block for ${incomplete.path ?? "unknown path"} — starting automatic recovery (${label})`,
          });
          await recordParserRecovery(project.id, {
            jobId: recoveryJobId,
            kind: incomplete.kind,
            path: incomplete.path,
            status: "detected",
            attempts: 0,
            provider: null,
            preservedRaw: rawOutput.slice(-PRESERVED_RAW_LIMIT),
          });
          const outcome = await recoverTruncatedOutput({
            raw: rawOutput,
            existingFiles: baseFiles,
            primaryProvider: "same provider",
            fallbackProviders: ["next provider"],
            maxSameProviderAttempts: 2,
            maxFallbackProviders: 1,
            resolve: (r, existing) => resolveBuildFiles(r, existing),
            requestContinuation: async ({ provider, prompt }) =>
              await streamBuild([], baseFiles, prompt, { onToken: () => undefined }, {
                projectId: project.id,
                providerOffset: provider === "same provider" ? 0 : 1,
              }),
            onAttempt: ({ attempt, provider, state }) => {
              pushEvent({
                type: "tool_start",
                tool: "parser",
                detail: `recovery attempt ${attempt} via ${provider} for ${state.path} (${state.completeBlockCount} block(s) already complete)`,
              });
            },
          });
          await recordParserRecovery(project.id, {
            jobId: recoveryJobId,
            kind: incomplete.kind,
            path: incomplete.path,
            status: outcome.status === "recovered" ? "recovered" : "gave_up",
            attempts: outcome.attempts.length,
            provider: null,
            preservedRaw: outcome.status === "recovered" ? "" : rawOutput.slice(-PRESERVED_RAW_LIMIT),
          });
          pushEvent({
            type: outcome.files ? "tool_end" : "tool_error",
            tool: "parser",
            detail: outcome.files
              ? `recovered ${outcome.files.length} file(s) from the truncated ${incomplete.kind} block`
              : `automatic recovery exhausted after ${outcome.attempts.length} attempt(s) — nothing committed`,
          });
          return { files: outcome.files, reason: outcome.reason, truncated: true };
        };
        if (!usePlan && !chatOnly && fixRound === 0 && imgs.length === 0 && forcedOffset === 0 && serverBuildAvailable()) {
          try {
            const serverMessages = buildServerJobMessages(project.messages, project.files, text, {
              skills: skillTextsForRequest(text),
              supabase,
              projectBrief: project.brief,
              projectNotes: project.notes,
              teamPrework,
              projectMemory: measuredMemoryBlockFor(project.id, text),
            });
            const created = await createServerJob({
              id: `s${job.id}`,
              projectId: project.id,
              prompt: text,
              messages: serverMessages as { role: string; content: string }[],
              supabase,
              fixRound,
            });
            checkpointJob(project.id, { serverJobId: created.job.id, step: `background job ${created.job.id} running on companion server` });
            void updateBuildSession(project.id, (s) => ({ ...s, activeBackgroundJobId: created.job.id }));
            // Recovery-order fix: link the queue item to its server job NOW —
            // a reload asks the server about this job before judging the item.
            queueServerJobSinkRef.current?.(created.job.id);
            pushEvent({
              type: "tool_start",
              tool: "server",
              detail: created.duplicate
                ? `job ${created.job.id} already exists on the server — reattached (duplicate restart prevented)`
                : `background job ${created.job.id} started on your companion server — closing this tab will NOT stop it`,
            });
            // AUN2 Phase 1 (Section 12, Tool Invocation Runtime): the background
            // server build is a real delegated-helper call — record it as tool_use
            // on the SAME tracked run as intake, with the shared execution budget's
            // real call count attached as evidence (Section 19 tie-in).
            if (runtimeRunIdRef.current) {
              recordRuntimeStage(
                project.id,
                runtimeRunIdRef.current,
                "tool_use",
                formatToolInvocationEvidence(`Delegated to companion server job ${created.job.id}`, {
                  used: executionBudget.used,
                  max: executionBudget.maxAttempts,
                  unit: "attempt(s)",
                }),
              );
            }
            const finished = await attachServerJob(
              created.job.id,
              {
                onProgress: (j) => {
                  setStreamText(j.outputTail);
                  checkpointJob(project.id, { streamText: j.outputTail });
                  checkpointJob(project.id, { step: `server: ${j.step}`, provider: j.provider || undefined, retries: j.retries });
                },
              },
              controller.signal,
            );
            raw = finished.output ?? "";
            ranOnServer = true;
            pushEvent({
              type: "tool_end",
              tool: "server",
              detail: `job ${created.job.id} completed on the server — provider ${finished.provider || "unknown"}, ${finished.retries} failed attempt(s), ${raw.length} chars`,
            });
          } catch (serverErr) {
            if ((serverErr as Error).name === "AbortError") throw serverErr;
            pushEvent({
              type: "tool_error",
              tool: "server",
              detail: `companion job path failed (${((serverErr as Error).message || "unknown").slice(0, 160)}) — falling back to the in-browser build`,
            });
          }
        }
        if (!ranOnServer) {
          raw = await streamBuild(
            project.messages,
            project.files,
            text,
            {
              onToken: (full) => {
                setStreamText(full);
                // Preserved for automatic recovery: if the provider drops
                // mid-block, this is the real partial output we continue from.
                partialRaw = full;
                // Throttled stream checkpoint (1.5s) — completed file blocks in
                // this snapshot are recoverable after a refresh.
                checkpointJob(project.id, { streamText: full });
              },
              onEvent: pushEvent,
              signal: controller.signal,
            },
            {
              planMode: usePlan,
              chatMode: chatOnly,
              providerOffset: forcedOffset > 0 ? forcedOffset : undefined,
              skills: skillTextsForRequest(text),
              supabase,
              mcpServers: loadMcpServers().filter((s) => s.status === "online" && s.tools.length > 0),
              images: imgs,
              projectBrief: project.brief,
              projectNotes: project.notes,
              teamPrework,
              projectMemory: measuredMemoryBlockFor(project.id, text),
              projectId: project.id,
              executionBudget,
            },
          );
        }
        if (usePlan) {
          appendMessage(project.id, {
            role: "assistant",
            content: raw.trim() || "I couldn't produce a plan — try describing the idea differently.",
          });
          setPendingPlan(Boolean(raw.trim()));
          // Commit & Verification Funnel (Phase 1): plan-mode is a conversational
          // outcome (no files touched) — route it through the same combiner as
          // every other non-committed outcome instead of a bare hardcoded status.
          const planVerdict = computeFinalVerdict({ cancelled: false, outcome: "chat-reply" });
          finishJob(project.id, planVerdict === "failed" ? "failed" : "completed", { step: "plan produced — awaiting approval" });
          return;
        }
        const parsedBuild = resolveBuildFiles(raw, project.files);
        const { commentary, patchReport } = parsedBuild;
        let builtFiles = parsedBuild.files;
        let recoveredFromTruncation = false;
        let truncationReason: string | null = null;
        let outputWasTruncated = false;
        if (!builtFiles && !chatOnly) {
          // AUN owns recovery: a reply cut off mid-block is continued
          // automatically here, so the empty-after-retries path below is only
          // ever reached for a genuinely empty or text-only reply.
          const recovery = await attemptTruncationRecovery(raw, project.files, "foreground-build");
          outputWasTruncated = recovery.truncated;
          truncationReason = recovery.reason;
          if (recovery.files && recovery.files.length > 0) {
            builtFiles = recovery.files;
            recoveredFromTruncation = true;
          }
        }
        // AUN2 Phase 1 (Section 22/28): the real generation call above is web's
        // specialist-execution stage — recorded here once its result (builtFiles)
        // is known, mirroring mobile's buildEngine.ts "execution" recording.
        if (runtimeRunIdRef.current) {
          recordRuntimeStage(
            project.id,
            runtimeRunIdRef.current,
            "execution",
            builtFiles ? `Generation completed — ${builtFiles.length} file(s) proposed` : "Generation completed — conversational reply, no files",
          );
        }
        pushEvent({
          type: builtFiles ? "tool_end" : "tool_start",
          tool: "parser",
          detail: builtFiles
            ? `found ${builtFiles.length} file(s) to commit${
                patchReport ? ` — ${patchReport.patchedPaths.length} via surgical patch (${patchReport.hunksApplied} hunk(s))` : ""
              }: ${builtFiles.map((f) => f.path).join(", ")}`
            : chatOnly
              ? "conversational reply — no file blocks (expected in chat mode)"
              : "NO file blocks found in the AI output — nothing will be written",
        });
        // Surgical-patch honesty: failed patches are reported, never half-applied.
        if (patchReport && patchReport.failures.length > 0) {
          pushEvent({
            type: "tool_error",
            tool: "parser",
            detail: `${patchReport.failures.length} surgical patch(es) NOT applied (files left untouched): ${patchReport.failures
              .map((f) => `${f.path} — ${f.reason}`)
              .join(" | ")
              .slice(0, 300)}`,
          });
        }
        // Pre-release check + silent self-repair (up to 2 rounds) BEFORE the result
        // is shown: the candidate build renders in a hidden sandbox; failed checks
        // go straight back to the AI. Every round is logged honestly — no hidden magic.
        let filesToCommit = builtFiles;
        let prereleaseNote = fixRound > 0 ? "skipped — this IS a fix round (runtime watcher stays active)" : "skipped";
        let lastPrereleaseProblems: string[] = [];
        if (builtFiles && !chatOnly && !usePlan && fixRound === 0) {
          let repairs = 0;
          for (let round = 0; round <= 2; round++) {
            const candidate = mergeFiles(project.files, filesToCommit ?? builtFiles);
            pushEvent({ type: "tool_start", tool: "validate", detail: `pre-release check ${round + 1}/3 — rendering the build in a hidden sandbox before showing it…` });
            const verdict = await runOffscreenSmokeTest(candidate);
            const problems = [...validateCdnUrls(candidate), ...(verdict ?? [])];
            if (verdict === null && problems.length === 0) {
              prereleaseNote = "no verdict within 10s (slow external resources or a Node project) — shown without repair";
              pushEvent({ type: "tool_end", tool: "validate", detail: prereleaseNote });
              break;
            }
            if (problems.length === 0) {
              prereleaseNote = repairs === 0 ? "PASSED first try (renders, no startup errors, buttons respond)" : `PASSED after ${repairs} silent repair round(s)`;
              pushEvent({ type: "tool_end", tool: "validate", detail: `pre-release check ${prereleaseNote}` });
              // Phase 8 (Learn From Every Task): a repair round that actually fixed
              // it is exactly the "what fixed it" signal this plan asks for —
              // record it so a similar problem gets caught earlier next time.
              if (repairs > 0) {
                recordPrereleaseFixLesson(lastPrereleaseProblems, repairs);
                // AUN2 Phase 1 (Section 22/28): a lesson was genuinely recorded —
                // this IS the real "learning" stage firing, mirroring mobile's
                // buildEngine.ts recordFixLesson→"learning" recording.
                if (runtimeRunIdRef.current) {
                  recordRuntimeStage(project.id, runtimeRunIdRef.current, "learning", `Recorded a pre-release-fix lesson after ${repairs} repair round(s)`);
                }
              }
              break;
            }
            lastPrereleaseProblems = problems;
            pushEvent({ type: "tool_error", tool: "validate", detail: `${problems.length} problem(s): ${problems.slice(0, 2).join(" | ").slice(0, 220)}` });
            if (round === 2) {
              prereleaseNote = `still ${problems.length} problem(s) after 2 repair rounds — shown honestly; the post-build watcher will keep fixing`;
              break;
            }
            repairs = round + 1;
            pushEvent({ type: "tool_start", tool: "self-fix", detail: `silent repair round ${repairs}/2 — sending the errors back to the AI before showing you the result…` });
            // AUN2 Phase 1 (Section 12/19): a silent self-fix round is a real
            // budget-tracked tool call — recorded here on the SAME tracked run,
            // with the actual shared executionBudget counter as evidence, not a
            // separate untracked repair loop.
            if (runtimeRunIdRef.current) {
              recordRuntimeStage(
                project.id,
                runtimeRunIdRef.current,
                "tool_use",
                formatToolInvocationEvidence(`Silent self-fix repair round ${repairs}/2`, {
                  used: executionBudget.used,
                  max: executionBudget.maxAttempts,
                  unit: "attempt(s)",
                }),
              );
            }
            try {
              const fixRaw = await streamBuild(
                project.messages,
                candidate,
                `AUTOMATIC PRE-RELEASE CHECK FAILED. The app you just built has these problems (with the code around each error):\n${annotateErrorsWithContext(problems.slice(0, 5), candidate)}\n\nFix ONLY these problems. Output only the files that need to change.`,
                { onToken: (full) => setStreamText(full), onEvent: pushEvent, signal: controller.signal },
                {
                  skills: skillTextsForRequest(text),
                  supabase,
                  mcpServers: loadMcpServers().filter((s) => s.status === "online" && s.tools.length > 0),
                  projectBrief: project.brief,
                  projectNotes: project.notes,
                  projectMemory: measuredMemoryBlockFor(project.id, text),
                  projectId: project.id,
                  executionBudget,
                },
              );
              const fixed = resolveBuildFiles(fixRaw, candidate);
              let fixedFiles = fixed.files;
              if (!fixedFiles) {
                // The repair reply may itself have been cut off mid-block —
                // recover the missing continuation automatically instead of
                // silently reporting "no file changes".
                const repairRecovery = await attemptTruncationRecovery(fixRaw, candidate, `silent-repair-${repairs}`);
                if (repairRecovery.files && repairRecovery.files.length > 0) {
                  fixedFiles = repairRecovery.files;
                  pushEvent({ type: "tool_end", tool: "self-fix", detail: `repair round ${repairs} recovered from a truncated block` });
                } else if (repairRecovery.truncated) {
                  prereleaseNote = `repair round ${repairs} was cut off mid-block and automatic recovery was exhausted — shown as-is with ${problems.length} known problem(s)`;
                  pushEvent({ type: "tool_error", tool: "self-fix", detail: prereleaseNote });
                  break;
                }
              }
              if (!fixedFiles) {
                prereleaseNote = `repair round ${repairs} produced no file changes — shown as-is with ${problems.length} known problem(s)`;
                pushEvent({ type: "tool_error", tool: "self-fix", detail: prereleaseNote });
                break;
              }
              filesToCommit = mergeFiles(filesToCommit ?? builtFiles, fixedFiles);
            } catch (repairErr) {
              if ((repairErr as Error).name === "AbortError") throw repairErr;
              prereleaseNote = `repair round ${repairs} failed (${((repairErr as Error).message || "unknown").slice(0, 120)}) — shown as-is`;
              pushEvent({ type: "tool_error", tool: "self-fix", detail: prereleaseNote });
              break;
            }
          }
        }
        if (filesToCommit) {
          // CT-3 (Phase 3 enforcement): compare the actual proposed file set against
          // the scope defined BEFORE generation (plannedPaths, captured above). If it
          // materially exceeds that scope, this build is held below instead of being
          // silently committed — the drift is caught BEFORE commit, not reported after.
          const filesForCommit = filesToCommit;
          const touchedPaths = filesForCommit.map((f) => f.path);
          const touchedOutsidePlanned = plannedPaths ? touchedPaths.filter((p) => !plannedPaths!.has(p)) : [];
          const materialDrift =
            fixRound === 0 &&
            plannedScopeSize !== null &&
            plannedPaths !== null &&
            filesForCommit.length > Math.max(plannedScopeSize * 2, plannedScopeSize + 3) &&
            touchedOutsidePlanned.length > 0;
          const proceedCommit = () => {
          // Physically commit FIRST, then report — "files written" / "preview
          // reloaded" must never appear in the log unless the save succeeded.
          const mergedNow = mergeFiles(project.files, filesForCommit);
          const filesToCommit = filesForCommit;
          try {
            commitBuild(project.id, filesToCommit, fixRound > 0 ? `Auto-fix: ${text.slice(0, 100)}` : text);
          } catch (commitErr) {
            const commitDetail = (commitErr as Error).message || "unknown storage error";
            pushEvent({ type: "tool_error", tool: "files", detail: `commit FAILED — ${filesToCommit.length} file(s) were NOT saved: ${commitDetail.slice(0, 160)}` });
            appendMessage(project.id, {
              role: "assistant",
              content: `⚠️ The AI generated ${filesToCommit.length} file(s) but saving them to the project FAILED (${commitDetail.slice(0, 200)}). The Code tab and Preview are unchanged.${placeholderNote}\n\nIf this mentions quota/storage: browser storage is full — delete old projects or versions in the sidebar and I'll write these files again.`,
              activity: activityLog(),
            });
            setLastFailure({ prompt: text, images: imgs, reason: `Files were generated but could NOT be saved: ${commitDetail.slice(0, 200)}` });
            toast.error("Build files could not be saved");
            finishJob(project.id, "failed", { step: "commit FAILED — files were NOT saved" });
            return;
          }
          pushEvent({ type: "tool_end", tool: "files", detail: `writing ${filesToCommit.length} file(s) to the project + version snapshot` });
          previewErrorsRef.current = [];
          setPreviewErrorCount(0);
          setConsoleLogs([]);
          setWhiteScreen(false);
          setPreviewKey((k) => k + 1);
          pushEvent({ type: "tool_end", tool: "preview", detail: "preview reloaded — running smoke test & watching for runtime errors" });
          // Build Coordinator (Phase 1): route through the single authoritative
          // verdict combiner instead of setting "completed"/"success" directly.
          // Verification hasn't run yet at this instant (smoke test is async), so
          // this is the "files committed, not yet verified" state — matches the
          // existing behavior (job marked completed; verification banner follows
          // separately once the smoke test / preview watcher reports back).
          const commitVerdict = computeFinalVerdict({ cancelled: false, outcome: "committed" });
          finishJob(project.id, commitVerdict === "failed" ? "failed" : "completed", { committedFiles: filesToCommit.length, step: "files committed & preview reloaded" });
          buildVerdictRef.current = "success";
          // Phase 2: memory records this build ONLY because the commit above succeeded.
          recordBuildInMemory(job.id, text, filesToCommit, (project.versions ?? []).length === 0);
          pushEvent({ type: "tool_end", tool: "memory", detail: "project memory updated from this committed build (deterministic extraction — no AI call)" });
          // Phase 7: keep the project's structural map up to date — incremental,
          // only re-parses files whose content actually changed this commit.
          refreshProjectIndex(project.id, mergedNow);
          // Phase 6 observer: slow builds and oversized generated files (real measurements).
          const buildMs = Date.now() - job.startedAt;
          if (buildMs > activeBrainConfig().slowResponseMs) {
            recordEvidence("slow-response", `build took ${Math.round(buildMs / 1000)}s`, { value: buildMs });
          }
          for (const bigFile of filesToCommit.filter((f) => f.content.length > 12_000).slice(0, 2)) {
            recordEvidence("large-file", `${bigFile.path} is ${bigFile.content.length} chars`, { area: bigFile.path });
          }
          // Phase 3: checkpoint AFTER the successful commit — with provider + test result.
          const cpProviderEvents = buildEvents.filter((e) => e.tool === "provider" && e.type === "tool_start");
          recordProjectCheckpoint("post-build", text.slice(0, 100), mergedNow, {
            buildId: job.id,
            queueItemId: queueActiveItemRef.current ?? undefined,
            prompt: text,
            runtimeRunId: runtimeRunIdRef.current ?? undefined,
            provider: cpProviderEvents.length > 0 ? cpProviderEvents[cpProviderEvents.length - 1].detail.slice(0, 60) : undefined,
            testResult: prereleaseNote,
          });
          // CDN validator (Phase 21): flag invented library URLs so the auto-fix round catches them.
          for (const warning of validateCdnUrls(mergedNow)) {
            if (previewErrorsRef.current.length < 10) previewErrorsRef.current.push(warning);
          }
          setPreviewErrorCount(previewErrorsRef.current.length);
          // Self-testing: run a smoke test (render + button clicks + error check) in a hidden iframe.
          selfTestPassedRef.current = null;
          const smokeTestId = `${job.id}-${fixRound}-${Date.now()}`;
          activeSmokeTestIdRef.current = smokeTestId;
          setSmokeHtml(bundleFilesForSmokeTest(mergedNow, smokeTestId));
          // Honest build report: provider chain, failures, and exact file changes.
          const existingPaths = new Set(project.files.map((f) => f.path));
          const createdFiles = filesToCommit.filter((f) => !existingPaths.has(f.path)).map((f) => f.path);
          const modifiedFiles = filesToCommit.filter((f) => existingPaths.has(f.path)).map((f) => f.path);
          const providerEvents = buildEvents.filter((e) => e.tool === "provider" && e.type === "tool_start");
          const providerUsed = providerEvents.length > 0 ? providerEvents[providerEvents.length - 1].detail : "unknown";
          const providerFailures = buildEvents
            .filter((e) => e.type === "tool_error" && e.detail.includes("failed:"))
            .map((e) => `${e.tool}: ${e.detail}`);
          const failoverSwitches = buildEvents.filter((e) => e.tool === "failover").map((e) => e.detail);
          // Phase 6 observer: repeated provider failures become weakness evidence.
          for (const pf of providerFailures.slice(0, 3)) {
            recordEvidence("provider-failure", pf.slice(0, 160), { area: (pf.split(":")[0] || "provider").trim() });
          }
          // Phase 3: a staged pipeline summary for non-trivial requests — shows the
          // user the real stages this request went through (no raw internal reasoning),
          // built from events that already happened above (zero extra AI calls).
          const isNonTrivial = isBigBuild(text, project.files.length === 0) || fixRound > 0;
          const stageSummary = isNonTrivial
            ? [
                "\n\n🧭 Stages: ",
                "Understand",
                teamPrework ? "→ Research/Design" : null,
                "→ Plan",
                "→ Build",
                prereleaseNote.startsWith("skipped") ? null : "→ Verify",
                "→ Reply",
              ]
                .filter(Boolean)
                .join(" ")
            : "";
          const report = [
            stageSummary,
            "\n\n📋 Build report (Mode: BUILD):",
            `• Provider: ${providerUsed}`,
            failoverSwitches.length > 0 ? `• Failovers: ${failoverSwitches.join(" → ")}` : "• Failovers: none — first provider succeeded",
            providerFailures.length > 0 ? `• Failed attempts:\n${providerFailures.map((f) => `   - ${f}`).join("\n")}` : "• Failed attempts: none",
            createdFiles.length > 0 ? `• Created: ${createdFiles.join(", ")}` : "• Created: none",
            modifiedFiles.length > 0 ? `• Modified: ${modifiedFiles.join(", ")}` : "• Modified: none",
            `• Pre-release check: ${prereleaseNote}`,
            `• Model calls this request: ${buildEvents.filter((e) => e.tool === "provider" && e.type === "tool_start").length + buildEvents.filter((e) => e.tool === "self-fix" && e.type === "tool_start").length} (generation + repair rounds — see activity log below for the full trace)`,
            `• Code tab now has ${mergedNow.length} file(s); Preview reloaded with this build.`,
            // Phase 7 (Show Its Reasoning) — an honest "still uncertain" line built
            // from real signals already collected above (never a made-up claim):
            // pre-release check state + any provider failures on the way here.
            `• Uncertain: ${
              prereleaseNote.startsWith("PASSED")
                ? providerFailures.length > 0
                  ? "pre-release check passed, but this only ran after provider failures above — watch the preview for anything those retries may have affected"
                  : "nothing flagged — but the preview watcher below is still the real verdict, not this message"
                : `pre-release check did not fully pass (${prereleaseNote}) — treat this build as unverified until the preview confirms it`
            }`,
            // Backlog BL-5 (Phase 3 gap): the plan said how big this looked BEFORE
            // generation; this compares that estimate to what actually got
            // touched, instead of just showing a plan and never checking it again.
            plannedScopeSize !== null && (createdFiles.length + modifiedFiles.length) > Math.max(plannedScopeSize * 2, plannedScopeSize + 3)
              ? `• Plan drift: estimated ~${plannedScopeSize} file(s) in scope before starting, but ${createdFiles.length + modifiedFiles.length} were actually touched — wider than planned, worth a look`
              : null,
          ]
            .filter((line): line is string => line !== null)
            .join("\n");
          // HONEST STATUS (fix for "build marked complete before render confirmation"):
          // files being written is NOT the same as a working preview — do not
          // claim done/complete yet. The real Finished/Failed verdict is posted
          // below once the preview has actually had a chance to render.
          appendMessage(project.id, {
            role: "assistant",
            content: (commentary || "Files saved — checking that the preview actually renders before calling this finished…") + report,
            activity: activityLog(),
          });
          toast.info(fixRound > 0 ? `Self-fix ${fixRound} written — verifying…` : "Files saved — verifying preview…");
          // BUILD COMPLETE — STOP. No automatic AI_CHAT follow-up: the background
          // “project brief” and “self-reflection” provider calls that used to fire
          // here were removed — the AI is only contacted again when the user sends
          // a new message (the runtime-error self-fix below builds only if the
          // preview actually reports errors, and the Reviewer only runs when the
          // Team toggle is explicitly ON).

          // Self-fixing (Phase 5 bounded autonomous loop): give the preview +
          // smoke test a moment to run, then hand any runtime errors to the
          // evidence-first debugger — it classifies, decides (patch / ask /
          // rollback / stop), and reports. This already IS the bounded loop:
          // it keeps going on its own (no "continue" from the user) up to a
          // hard safety limit of 3 rounds, and every round checkpoints so an
          // interruption never loses completed work.
          const debugBudget = effortAllowanceRef.current.maxDebugRounds;
          if (fixRound < debugBudget) {
            if (autoFixTimerRef.current !== null) window.clearTimeout(autoFixTimerRef.current);
            const verifyingProjectId = project.id;
            autoFixTimerRef.current = window.setTimeout(() => {
              const capturedErrors = previewErrorsRef.current;
              // A white screen with ZERO captured JS errors (e.g. an infinite
              // loading spinner, a hung async init, a missing render call) used
              // to be silently reported as "blocked" and never repaired because
              // the repair trigger below only looked at errors.length. That is
              // the exact bug: verification saw the blank preview but nothing
              // acted on it. Treat a real, evidenced white screen as an error too.
              const effectiveErrors =
                capturedErrors.length > 0
                  ? capturedErrors
                  : whiteScreen
                    ? [
                        "WHITE SCREEN: the preview finished loading but rendered no visible content, and no JS error was thrown — likely an infinite loading state, a hung async call, or a missing render/mount.",
                      ]
                    : [];
              // Single funnel invariant (Plan item 1): classifyVerification is only ever
              // reachable once the outcome classifier agrees files were actually committed —
              // these two classifiers can never disagree because this branch only runs when
              // hasFiles was true, which is exactly what "committed" means below.
              assertVerifiableOutcome("committed");
              const verdict = classifyVerification({ hasFiles: true, errors: effectiveErrors, whiteScreen, windowElapsed: true, selfTestPassed: selfTestPassedRef.current });
              void updateBuildSession(verifyingProjectId, (s) => ({ ...s, lastVerificationVerdict: verdict.status === "passed" ? "passed" : verdict.status === "failed" ? "failed" : "unverified", lastRuntimeRunId: runtimeRunIdRef.current ?? s.lastRuntimeRunId }));
              // Phase 7 (Verification & Self-Healing), Sections 26/27: a real, evidence-derived
              // risk/confidence readout for this repair round — reused evidence only, no new signal.
              const repairRisk = assessRepairRisk(fixRound, false, project?.files.length ?? 0);
              const repairConfidence = computeRepairConfidence(verdict, fixRound, repairRisk);
              appendMessage(verifyingProjectId, { role: "assistant", content: `${formatVerification(verdict)}\n${formatRepairConfidence(repairConfidence, repairRisk)}` });
              // Phase 6 Sections 5-21 migration (Verification History): dual-write
              // a real "verification" category unified record alongside the
              // existing chat-message verdict — additive, doesn't change what's shown.
              recordUnifiedMemory(verifyingProjectId, "verification", formatVerification(verdict), "buildVerification.classifyVerification", 0.8);
              // Phase 6 Sections 5-21 migration (Episodic Memory, Section 19):
              // the first live call site for this category on web, matching mobile.
              recordEpisode(verifyingProjectId, `Request → ${verdict.status}`, "aiEngine.verification");
              // Critical Reliability Sprint — Priority 2/5/8: scan real committed
              // files for broken interactive wiring — the whole project if the
              // user asked to "check everything", otherwise just the current
              // project files — and gate any completion claim on real evidence.
              try {
                const proj = project;
                if (proj) {
                  const wholeProjectAsked = isWholeProjectInspectionRequest(text);
                  const functionalReports = wholeProjectAsked
                    ? inspectWholeProject(proj.files)
                    : proj.files.map((f) => verifyFileFunctionality(f.path, f.content, proj.files.map((pf) => pf.path)));
                  if (functionalReports.some((r) => r.findings.length > 0)) {
                    appendMessage(verifyingProjectId, { role: "assistant", content: wholeProjectAsked ? formatWholeProjectInspection(functionalReports) : functionalReports.flatMap((r) => r.findings.map((f) => `- [${f.severity === "error" ? "BROKEN" : "CHECK"}] ${r.file} — ${f.detail}`)).join("\n") });
                  }
                  const completionVerdict = evaluateCompletionClaim({ build: verdict, functional: functionalReports, filesChanged: true });
                  if (!completionVerdict.allowed) {
                    appendMessage(verifyingProjectId, { role: "assistant", content: buildCompletionGateInstruction(completionVerdict) });
                  }
                  void updateBuildSession(verifyingProjectId, (s) => ({ ...s, completionState: completionVerdict.allowed ? "completed" : "in_progress" }));
                  // AUN Website Sprint — Section 19 (Production Wiring, web parity): the same
                  // website-specific completion gate wired into mobile's build/[id].tsx now
                  // also runs at web's real live post-generation verification call site.
                  try {
                    const websiteClassificationForCompletion = classifyWebsiteArchetype(text);
                    if (websiteClassificationForCompletion.confident) {
                      const websiteUnderstandingForCompletion = understandWebsiteProject(text);
                      const websitePlanForCompletion = buildWebsitePlan(websiteClassificationForCompletion, websiteUnderstandingForCompletion);
                      const websiteCompletionVerdict = evaluateWebsiteCompletion(
                        { build: verdict, functional: functionalReports, filesChanged: true },
                        text,
                        websitePlanForCompletion,
                        proj.files,
                        proj.files.map((f) => f.path),
                      );
                      if (!websiteCompletionVerdict.allowed) {
                        appendMessage(verifyingProjectId, { role: "assistant", content: buildWebsiteCompletionInstruction(websiteCompletionVerdict) });
                      }
                    }
                  } catch (err) {
                    console.log("[websiteCompletionStandard] web completion check failed (base verdict unaffected)", err);
                  }
                  // Phase 7 (Verification & Self-Healing), Sections 7-12: real UI/API/database/
                  // performance/security/accessibility domain checks, folded into the same
                  // per-turn evidence the user already sees.
                  const domainNote = formatDomainVerdicts(verifyAllDomains(proj.files));
                  if (domainNote) {
                    appendMessage(verifyingProjectId, { role: "assistant", content: domainNote });
                  }
                }
              } catch (err) {
                console.log("[functionalVerification] whole-project scan failed (verification verdict unaffected)", err);
              }
              if (verdict.status === "passed") {
                toast.success("Finished — the preview renders real content");
              }
              if (effectiveErrors.length > 0) {
                previewErrorsRef.current = effectiveErrors;
                setPreviewErrorCount(effectiveErrors.length);
                selfDebugRef.current?.(mergedNow, fixRound + 1);
              }
            }, 4500);
          } else if (fixRound === debugBudget && previewErrorsRef.current.length > 0) {
            // Honest stop: the safety limit (3 rounds) was reached with real
            // errors still present — say so instead of silently giving up.
            // Phase 16: on top of stopping, check whether this final state is a
            // real REGRESSION vs. the last known-good checkpoint (not just
            // "still broken") and, only then, auto-revert instead of leaving a
            // worse app sitting in the preview.
            const regression = checkRegression([], previewErrorsRef.current);
            const store = checkpointsRef.current;
            const target = store ? (latestStable(store) ?? null) : null;
            const revert = shouldAutoRevert(regression, true) && !!store && !!target;
            if (revert && store && target) {
              const result = rollbackToCheckpoint(store, target.seq);
              if (result) {
                checkpointsRef.current = result.store;
                saveCheckpoints(result.store);
                setCheckpointTick((t) => t + 1);
                updateProject(project.id, { files: result.files });
                previewErrorsRef.current = [];
                setPreviewErrorCount(0);
                setPreviewKey((k) => k + 1);
              }
            }
            const stillBroken = previewErrorsRef.current.length > 0 && !revert;
            appendMessage(project.id, {
              role: "assistant",
              content: `${stillBroken ? "❌ Failed — no usable page was confirmed rendering" : "⚠️ Stopped"}\n\n${formatBudgetStop(effortAllowanceRef.current, "debug rounds")}\n\n⚠️ Stopped after ${debugBudget} automatic self-fix round(s) — ${previewErrorsRef.current.length > 0 || !revert ? "issue(s) still reported by the preview" : "reverted"}. This is a real safety limit, not a crash.\n\n${formatRegressionNotice(regression, revert)}${revert ? "" : " Describe what's still wrong (or ask me to keep trying) and I'll take another pass."}`,
            });
            if (stillBroken) toast.error("Failed — the preview never rendered usable content");
          }
          // Subagent team: the Reviewer inspects the result with fresh eyes; found
          // issues are reported in chat and trigger a targeted fix round.
          if ((teamEnabled || isBigBuild(text, project.files.length === 0)) && fixRound === 0 && isBigBuild(text, project.files.length === 0)) {
            const pidReview = project.id;
            // Cancellation propagation (Phase 1): capture the controller so a
            // build cancelled by the user doesn't let a late-arriving reviewer
            // result silently start a NEW fix round afterwards.
            const reviewController = controller;
            const reviewJobId = job.id;
            void runReviewer(
              text,
              mergedNow,
              (member) =>
                setTeamMembers((prev) => {
                  const next = prev.filter((m) => m.role !== member.role);
                  return [...next, member];
                }),
              reviewController.signal,
              executionBudget,
              pidReview,
            )
              .then((review) => {
                if (!review) return;
                if (reviewController.signal.aborted) return;
                // Stale-result guard (Phase 1): a newer build may have started while
                // this reviewer call was in flight — ignore a result tagged with an
                // old job id instead of silently acting on outdated files.
                if (!isActiveAsync(activeJobGuardRef.current, reviewJobId)) return;
                if (review.verdict === "pass") {
                  appendMessage(pidReview, { role: "assistant", content: "\u{1F465} Reviewer checked the build — no issues found." });
                } else {
                  appendMessage(pidReview, {
                    role: "assistant",
                    content: `\u{1F465} Reviewer found ${review.issues.length} issue(s):\n${review.issues.map((i) => `- ${i}`).join("\n")}\nFixing them now…`,
                  });
                  void runBuildRef.current?.(
                    `The team Reviewer found these concrete issues in the app you just built:\n${review.issues
                      .map((i) => `- ${i}`)
                      .join("\n")}\n\nFix ONLY these issues. Output only the files that need to change.`,
                    false,
                    [],
                    1,
                  );
                }
              })
              .catch(() => undefined);
          }
          };
          // CT-3 (Phase 3 enforcement): only commit immediately when the actual file
          // scope stayed within the pre-generation plan. A material, out-of-plan
          // expansion is held here — nothing is written, nothing is reported as if it
          // happened — until the user explicitly approves or asks for a narrower retry.
          if (materialDrift) {
            pendingScopeCommitRef.current = { run: proceedCommit, text };
            setPendingScopeDrift({ plannedScopeSize: plannedScopeSize as number, actualCount: filesForCommit.length, outside: touchedOutsidePlanned });
            // AUN2 Phase 1 (Section 18 — Human Approval Gates, closing the web/mobile parity
            // gap): this is web's SECOND real approval gate, mirroring mobile's buildEngine.ts
            // scope-drift block — recorded as a real "held" verification stage on the tracked
            // run, not just a UI banner.
            if (runtimeRunIdRef.current) {
              recordRuntimeStage(
                project.id,
                runtimeRunIdRef.current,
                "verification",
                `scope drift: planned ~${plannedScopeSize} file(s), touched ${filesForCommit.length} including ${touchedOutsidePlanned.length} outside plan — held for user confirmation`,
                "held",
              );
            }
            pushEvent({
              type: "tool_error",
              tool: "plan",
              detail: `scope drift: planned ~${plannedScopeSize} file(s), this build touches ${filesForCommit.length} including ${touchedOutsidePlanned.length} outside the planned scope — held, not committed`,
            });
            appendMessage(project.id, {
              role: "assistant",
              content: `\u26a0\ufe0f Plan enforcement: before generating, this request was scoped to ~${plannedScopeSize} file(s). The result actually touches ${filesForCommit.length} file(s), including these outside that scope: ${touchedOutsidePlanned.slice(0, 12).join(", ")}${touchedOutsidePlanned.length > 12 ? ", …" : ""}.\n\nNothing has been committed yet — the Code tab and Preview are unchanged. Use the buttons below to commit it anyway, or describe a narrower version of the request and I'll try again within the original scope.`,
              activity: activityLog(),
            });
            finishJob(project.id, "completed", { step: "held — plan scope drift requires explicit confirmation, not committed" });
            return;
          }
          proceedCommit();
        } else {
          const outcome = classifyBuildOutcome({ hasFiles: false, rawTrimmed: raw.trim(), chatOnly, fixRound });
          // Build Coordinator (Phase 1): same combiner as the commit path above —
          // no-files outcomes now flow through the one authoritative verdict
          // function instead of a second inline true/false check.
          const noFilesVerdict = computeFinalVerdict({ cancelled: false, outcome });
          finishJob(project.id, noFilesVerdict === "failed" ? "failed" : "completed", {
            step: `ended: ${outcome}`,
          });
          // Phase 6 observer: real build failures feed the weakness backlog — and may
          // trigger the auto-rollback of a recent Brain Config promotion.
          if (outcome === "text-only-failure" || outcome === "empty-failure") {
            recordEvidence("build-failure", `build ended: ${outcome}${fixRound > 0 ? ` (fix round ${fixRound})` : ""}`, { area: outcome });
            const rolledBack = performAutoRollbackIfNeeded();
            if (rolledBack) toast.info(rolledBack);
          }
          if (outcome === "fix-round-no-changes") {
            // An automatic fix/review round that replies text-only is NOT a
            // failed build — the original build already committed its files.
            // Never show "No files were generated" + recovery buttons here.
            pushEvent({ type: "tool_end", tool: "parser", detail: "fix round made no file changes — app unchanged from the last successful build" });
            appendMessage(project.id, {
              role: "assistant",
              content: `${raw.trim() || "(the fix round returned an empty reply)"}\n\nℹ️ Self-fix round ${fixRound} made no file changes — your app is unchanged from the last successful build above.`,
              activity: activityLog(),
            });
          } else {
            appendMessage(project.id, {
              role: "assistant",
              content:
                raw.trim() ||
                `⚠️ Every provider attempt ended with an empty reply even after automatic retries and fallback — the full evidence is in the activity log below. No files were generated and your project is unchanged.${placeholderNote} This is a provider outage, not a problem with your request — I'll try again from the same request.`,
              activity: activityLog(),
            });
            if (outputWasTruncated) {
              // AUN owns recovery for a truncation — bounded same-provider
              // continuation AND provider failover already ran and were
              // exhausted above. This is never handed back to the user as a
              // manual Retry / Force provider / Simplify prompt decision.
              pushEvent({
                type: "tool_error",
                tool: "parser",
                detail: truncationReason ?? "truncated block — automatic recovery exhausted, nothing committed",
              });
            } else if (outcome === "text-only-failure" || outcome === "empty-failure") {
              setLastFailure({
                prompt: text,
                images: imgs,
                reason:
                  outcome === "text-only-failure"
                    ? "The AI replied with text only — no complete file blocks — so nothing was written to the Code tab."
                    : "All provider attempts returned empty replies — no code was generated.",
              });
              if (outcome === "text-only-failure") {
                appendMessage(project.id, {
                  role: "assistant",
                  content: `ℹ️ No files were generated for this request — the reply above is text only, so the Code tab and Preview are unchanged.${placeholderNote} I'll take another pass at the same request.`,
                });
              }
            }
          }
          // No automatic AI call after a failed build either — the recovery
          // buttons wait for the USER's decision.
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          buildVerdictRef.current = "cancelled";
          // Commit & Verification Funnel (Phase 1): route through the same
          // combiner (cancelled always wins) instead of a bare hardcoded status.
          // computeFinalVerdict({cancelled:true, ...}) always returns "cancelled",
          // which maps 1:1 onto finishJob's own "cancelled" status.
          const abortVerdict = computeFinalVerdict({ cancelled: true, outcome: "text-only-failure" });
          finishJob(project.id, abortVerdict === "cancelled" ? "cancelled" : "failed", { step: "stopped by user" });
          appendMessage(project.id, { role: "assistant", content: "⏹ Build stopped — you can continue it or send a new request." });
          setStoppedMidBuild(true);
          // AUN2 Phase 1 (Section 13, Cancellation Engine): an aborted build is a
          // real stop condition regardless of trigger (user Stop button OR a
          // programmatic abort such as a budget-exceeded internal abort()) —
          // close the tracked run honestly right here too, not only from the
          // explicit Stop button handler, so no abort path leaves a run open.
          if (runtimeRunIdRef.current) {
            void finishRuntimeRun(project.id, runtimeRunIdRef.current, "stopped");
            runtimeRunIdRef.current = null;
          }
        } else {
          // console.warn on purpose: this failure is fully handled right below
          // (chat message + recovery buttons) — console.error would make the
          // preview overlay report a handled provider outage as an app crash.
          console.warn("[build] failed (handled — recovery shown in chat)", err);
          const detail = (err as Error).message || "unknown error";
          const isNetwork = /network|fetch|failed to fetch|stalled/i.test(detail);
          // A provider that drops mid-block leaves REAL partial output behind.
          // AUN owns recovery: continue the unterminated block automatically
          // (same provider first, then failover) instead of discarding real work
          // and handing the user a retry button.
          let salvaged: typeof project.files | null = null;
          let salvageTruncated = false;
          try {
            const salvage = await attemptTruncationRecovery(partialRaw, project.files, "provider-disconnect");
            salvageTruncated = salvage.truncated;
            if (salvage.files && salvage.files.length > 0) salvaged = salvage.files;
          } catch (salvageErr) {
            pushEvent({
              type: "tool_error",
              tool: "parser",
              detail: `recovery after provider disconnect could not run (${((salvageErr as Error).message || "unknown").slice(0, 120)})`,
            });
          }
          if (salvaged) {
            // Commit EXACTLY once through the same atomic path a normal build uses.
            commitBuild(project.id, salvaged, text);
            previewErrorsRef.current = [];
            setPreviewErrorCount(0);
            setPreviewKey((k) => k + 1);
            if (runtimeRunIdRef.current) {
              recordRuntimeStage(project.id, runtimeRunIdRef.current, "save", `recovered ${salvaged.length} file(s) after a provider disconnect and committed once`);
            }
            appendMessage(project.id, {
              role: "assistant",
              content: `The provider dropped mid-file, so I asked it to finish just the part that was missing and rebuilt it — ${salvaged
                .map((f) => f.path)
                .join(", ")} committed. Preview reloaded, and verification runs on it now.`,
              activity: activityLog(),
            });
            finishJob(project.id, "completed", {
              committedFiles: salvaged.length,
              step: "recovered from provider disconnect mid-block and committed",
            });
          } else {
            appendMessage(project.id, {
              role: "assistant",
              content: isNetwork
                ? `⚠️ The connection to the AI provider dropped mid-build.\n\nError: ${detail.slice(0, 500)}\n\n${
                    salvageTruncated
                      ? "The reply was cut off inside a file block, so I asked the same provider to finish it and then failed over automatically — neither came back complete."
                      : "No code was generated, so the Code tab and Preview are unchanged."
                  }${placeholderNote} Your project is untouched — no partial file was written. I'll pick this up from the same request.`
                : `⚠️ Build failed — ${detail.slice(0, 700)}\n\nNo code was generated, so the Code tab and Preview are unchanged.${placeholderNote} I'll pick this up from the same request.`,
              activity: activityLog(),
            });
            // A truncation/parse failure is AUN's to recover, never the user's —
            // so it must not raise the manual retry/force-provider/simplify UI.
            if (!salvageTruncated) setLastFailure({ prompt: text, images: imgs, reason: detail.slice(0, 300) });
            toast.error("Build failed — details in chat");
            finishJob(project.id, "failed", { step: `error: ${detail.slice(0, 160)}` });
          }
          // AUN2 Phase 1 (Section 13/19): a shared network-attempt ceiling error
          // (thrown by noteNetworkAttempt in buildCoordinator.ts) is a real,
          // budget-driven forced stop — close the tracked run with an honest
          // "stopped" outcome (not "completed") instead of leaving it dangling
          // as if it were still in progress.
          if (runtimeRunIdRef.current && /shared network-attempt ceiling/i.test(detail)) {
            void finishRuntimeRun(project.id, runtimeRunIdRef.current, "stopped");
            runtimeRunIdRef.current = null;
          }
        }
      } finally {
        // Safety net — idempotent: if some path above forgot a verdict, the job
        // must never be left "running" (that would fake a live background job).
        finishJob(project.id, "failed", { step: "closed without an explicit verdict" });
        void job;
        busyLockRef.current = false;
        setBuilding(false);
        setStreamText("");
        setAgentEvents([]);
        abortRef.current = null;
      }
    },
    [project, building, html, appendMessage, commitBuild, updateProject, teamEnabled, recordBuildInMemory, recordProjectCheckpoint],
  );

  useEffect(() => {
    runBuildRef.current = runBuild;
  }, [runBuild]);

  /** Skip Current: aborts the running build — the queue marks the item cancelled and continues. */
  const skipCurrentQueueItem = useCallback(() => {
    if (queueActiveItemRef.current) abortRef.current?.abort();
  }, []);

  /**
   * Prompt Queue runner — sequential FIFO, ONE build at a time.
   * Starts the next Waiting item only when the workspace is completely idle
   * (no build, no chat, no busy lock, no unresolved reconnect banner — job
   * reattach always wins the workspace first). A 1.2s delay before each
   * dequeue lets the reattach effects claim the lock after a reload.
   */
  useEffect(() => {
    if (!project) return;
    if (!queue.running) return;
    if (building || chatting || busyLockRef.current || queueActiveItemRef.current) return;
    if (interruptedJob) return;
    const next = nextQueueItem(queue);
    if (!next) {
      // Nothing runnable left — engine off (finished, or only paused/failed items remain).
      if (!queue.items.some((i) => i.status === "running")) {
        updateQueue((q) => ({ ...q, running: false, selectedOnly: null }));
      }
      return;
    }
    const projectId = project.id;
    const timer = window.setTimeout(() => {
      if (building || chatting || busyLockRef.current || queueActiveItemRef.current) return;
      queueActiveItemRef.current = next.id;
      updateQueue((q) => setItemStatus(q, next.id, "running", "▶ started — build running (live log below)"));
      queueLogSinkRef.current = (line) => updateQueue((q) => appendItemLog(q, next.id, line));
      queueServerJobSinkRef.current = (serverJobId) => updateQueue((q) => setItemServerJob(q, next.id, serverJobId));
      void (async () => {
        try {
          await runBuildRef.current?.(next.prompt, false, [], 0);
        } catch (err) {
          // Handled: runBuild reported the failure in chat; the queue records the
          // verdict below. warn (not error) keeps the preview overlay quiet.
          console.warn("[queue] runner error (handled — verdict recorded)", err);
        } finally {
          queueLogSinkRef.current = null;
          queueServerJobSinkRef.current = null;
          queueActiveItemRef.current = null;
          const verdict = buildVerdictRef.current;
          updateQueue((q) => afterItemFinished(q, next.id, verdict));
          void projectId;
        }
      })();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [project, queue, building, chatting, interruptedJob, updateQueue]);

  /** Stable label toggle — the latest stable checkpoint is never pruned. */
  const handleToggleStable = useCallback(
    (seq: number) => {
      mutateCheckpoints((s) => toggleStable(s, seq));
    },
    [mutateCheckpoints],
  );

  /**
   * Whole-project rollback (Phase 3). Blocked while a build/chat owns the
   * workspace; the queue pauses for the duration; the restored state lands as
   * a NEW checkpoint; the memory version tied to the checkpoint is restored
   * with the files; preview reloads and the smoke test runs.
   */
  const handleRollbackCheckpoint = useCallback(
    (seq: number) => {
      if (!project || !checkpointsRef.current) return;
      const gate = canRollback(building, chatting);
      if (!gate.ok) {
        toast.error(`Rollback ${gate.reason}`);
        return;
      }
      const store = checkpointsRef.current;
      const target = store.checkpoints.find((c) => c.seq === seq);
      if (!target) return;
      if (
        !window.confirm(
          `Roll the whole project back to checkpoint #${seq} — "${target.label}"?\n\nThe current state stays in history; the rollback itself becomes a NEW checkpoint.`,
        )
      )
        return;
      const queueWasRunning = queue.running;
      if (queueWasRunning) updateQueue((q) => ({ ...q, running: false }));
      const result = rollbackToCheckpoint(store, seq);
      if (!result) {
        toast.error("This checkpoint could not be reconstructed (corrupt diff chain) — nothing was changed");
        if (queueWasRunning) updateQueue((q) => ({ ...q, running: true }));
        return;
      }
      checkpointsRef.current = result.store;
      saveCheckpoints(result.store);
      setCheckpointTick((t) => t + 1);
      updateProject(project.id, { files: result.files });
      // Memory restored WITH the files (the version tied to the checkpoint) —
      // impossible restores are reported honestly, never faked.
      let memoryNote = "memory: no version was tied to this checkpoint — left unchanged";
      if (typeof result.memoryVersion === "number") {
        const targetVersion = result.memoryVersion;
        const mem =
          memoryRef.current && memoryRef.current.projectId === project.id ? memoryRef.current : loadProjectMemory(project.id);
        if (mem.version === targetVersion) {
          memoryNote = `memory: already at v${targetVersion} — nothing to restore`;
        } else {
          const rolled = rollbackMemoryTo(mem, targetVersion);
          if (rolled !== mem) {
            memoryRef.current = rolled;
            saveProjectMemory(rolled);
            setMemoryTick((t) => t + 1);
            memoryNote = `memory: restored to v${targetVersion} (recorded as new memory version v${rolled.version})`;
          } else {
            memoryNote = `memory: v${targetVersion} is no longer in memory history — left unchanged (honest)`;
          }
        }
      }
      previewErrorsRef.current = [];
      setPreviewErrorCount(0);
      setWhiteScreen(false);
      setPreviewKey((k) => k + 1);
      activeSmokeTestIdRef.current = null; // untagged dispatch — accept the next report unconditionally
      setSmokeHtml(bundleFilesForSmokeTest(result.files));
      appendMessage(project.id, {
        role: "assistant",
        content: `⏪ Rolled back to checkpoint #${seq} — "${target.label}".\n• Files restored: ${result.files.length} (preview reloaded, smoke test running)\n• ${memoryNote}\n• History kept: this rollback is checkpoint #${result.store.seqCounter}${queueWasRunning ? "\n• Queue was paused during the rollback and resumed" : ""}`,
      });
      toast.success(`Rolled back to checkpoint #${seq}`);
      if (queueWasRunning) updateQueue((q) => ({ ...q, running: true }));
    },
    [project, building, chatting, queue.running, updateQueue, updateProject, appendMessage],
  );

  /** Restores ONE file from a checkpoint — other files stay untouched. */
  const handleRestoreFileFromCheckpoint = useCallback(
    (seq: number, path: string) => {
      if (!project || !checkpointsRef.current) return;
      const gate = canRollback(building, chatting);
      if (!gate.ok) {
        toast.error(`Restore ${gate.reason}`);
        return;
      }
      if (!window.confirm(`Restore ONLY "${path}" from checkpoint #${seq}? All other files stay as they are.`)) return;
      const result = restoreSingleFile(checkpointsRef.current, seq, path, project.files);
      if (!result) {
        toast.error("That file could not be reconstructed from this checkpoint — nothing was changed");
        return;
      }
      updateProject(project.id, { files: result.files });
      recordProjectCheckpoint("rollback", `Restored ${path} from #${seq}`, result.files);
      setPreviewKey((k) => k + 1);
      activeSmokeTestIdRef.current = null;
      setSmokeHtml(bundleFilesForSmokeTest(result.files));
      appendMessage(project.id, {
        role: "assistant",
        content: `⏪ Restored ${path} from checkpoint #${seq}. Preview reloaded, smoke test running. Everything else untouched.`,
      });
      toast.success(`Restored ${path}`);
    },
    [project, building, chatting, updateProject, appendMessage, recordProjectCheckpoint],
  );

  /**
   * Evidence-first self-debugger orchestrator (Phase 4). Called instead of the
   * old "send errors back and hope" loop — captures REAL evidence, classifies
   * the failure, and executes the decided action:
   *  - patch    → Debug Report card + smallest-edit fix round (runBuild)
   *  - ask-user → Debug Report card only; nothing is touched
   *  - rollback → auto-restore the last stable (or session-baseline) checkpoint
   *  - stop     → hard stop after MAX rounds, honest report
   *  - explain  → environment limits are explained, never "fixed"
   */
  const runSelfDebug = useCallback(
    async (currentFiles: { path: string; content: string }[], nextRound: number) => {
      if (!project) return;
      const errors = previewErrorsRef.current.slice(0, 8);
      if (errors.length === 0) return;
      let session = debugSessionRef.current;
      if (!session || session.projectId !== project.id) {
        session = createDebugSession(project.id, checkpointsRef.current?.seqCounter ?? null);
      }
      const prevRoundCount = session.rounds.length;
      session = recordVerification(session, errors);
      const verifiedLast = session.rounds[session.rounds.length - 1];
      const verification =
        prevRoundCount > 0 && verifiedLast?.outcome !== undefined
          ? { previousRound: verifiedLast.round, outcome: verifiedLast.outcome }
          : null;
      // Phase 6 observer: record the REAL verified outcome of the previous debug
      // round — "worse" outcomes can auto-roll-back a recent config promotion.
      const pendingDebugEvidence = verification
        ? (verification.outcome === "fixed" ? "debug-success" : verification.outcome === "worse" ? "debug-worse" : "debug-failure")
        : null;
      const evidence: DebugEvidence = {
        errors,
        consoleLogs: consoleLogs.slice(-30).map((l) => ({ level: l.level, message: l.message })),
        whiteScreen,
        files: currentFiles,
      };
      // AUN1 Section 28: routed through the fix_build Skill Adapter
      // (Skill Adapter -> Skill Registry -> invokeSkillDirect) instead of
      // calling selfDebug.classifyFailure directly — classifyFailure is now
      // only ever called from inside the fix_build adapter's run().
      const fixBuildOutput = await invokeSkillDirect("fix_build", project.id, { debugEvidence: evidence, relevantGraphNodes: [] });
      const diagnosis = fixBuildOutput.producedPlanFragment as Diagnosis;
      if (pendingDebugEvidence && verification) {
        // The classifier confidence is attached as a REAL benchmark sample.
        recordEvidence(pendingDebugEvidence, `debug round ${verification.previousRound} verified: ${verification.outcome}`, { value: diagnosis.confidence });
        const rolledBack = performAutoRollbackIfNeeded();
        if (rolledBack) toast.info(rolledBack);
      }
      const brainCfg = activeBrainConfig();
      const action = decideDebugAction(session, diagnosis, errors, {
        confidenceThreshold: brainCfg.debugConfidenceThreshold,
        maxRounds: brainCfg.debugMaxRounds,
      });
      const report = formatDebugReport({
        roundNumber: action.act === "patch" ? session.rounds.length + 1 : session.rounds.length,
        diagnosis,
        action,
        verification,
      });

      if (action.act === "patch") {
        debugSessionRef.current = beginRound(session, diagnosis, errors);
        appendMessage(project.id, { role: "assistant", content: report });
        void runBuildRef.current?.(
          buildDebugPrompt(diagnosis, annotateErrorsWithContext(errors.slice(0, 5), currentFiles)),
          false,
          [],
          Math.min(nextRound, 3),
        );
        return;
      }
      // Phase 25: verification is the outcome from the PREVIOUS round's fix,
      // recorded here since it's only known once evidence comes back "fixed".
      if (verification?.outcome === "fixed") {
        const lastRound = session.rounds[session.rounds.length - 1];
        if (lastRound) {
          // Phase 6 Sections 5-21 migration (Successful Fix Memory): now passing
          // the real projectId through so the dual-write inside recordFixLesson
          // actually fires at this LIVE call site, closing the gap the Third
          // Audit Pass explicitly flagged as "real but not yet live".
          recordFixLesson(lastRound, project.id);
          // AUN2 Phase 1 (Section 22/28): a real fix lesson was recorded — the
          // "learning" stage on THIS run (the self-fix round shares the same
          // tracked runtimeRunId as the original request that triggered it).
          if (runtimeRunIdRef.current) {
            recordRuntimeStage(project.id, runtimeRunIdRef.current, "learning", `Recorded a fix lesson for category "${lastRound.category}"`);
          }
        }
      } else if (verification?.outcome === "worse") {
        const lastRound = session.rounds[session.rounds.length - 1];
        if (lastRound) {
          recordRegressionLesson(lastRound, checkRegression([], errors), false);
          if (runtimeRunIdRef.current) {
            recordRuntimeStage(project.id, runtimeRunIdRef.current, "learning", `Recorded a regression-caution lesson for category "${lastRound.category}"`);
          }
        }
      }
      debugSessionRef.current = session;
      if (action.act === "rollback") {
        const store = checkpointsRef.current;
        const target = store
          ? (latestStable(store) ?? store.checkpoints.find((c) => c.seq === session?.baselineCheckpointSeq) ?? null)
          : null;
        const result = store && target ? rollbackToCheckpoint(store, target.seq) : null;
        if (store && target && result) {
          checkpointsRef.current = result.store;
          saveCheckpoints(result.store);
          setCheckpointTick((t) => t + 1);
          updateProject(project.id, { files: result.files });
          previewErrorsRef.current = [];
          setPreviewErrorCount(0);
          setWhiteScreen(false);
          setPreviewKey((k) => k + 1);
          activeSmokeTestIdRef.current = null;
          setSmokeHtml(bundleFilesForSmokeTest(result.files));
          debugSessionRef.current = null;
          appendMessage(project.id, {
            role: "assistant",
            content: `${report}\n\n⏪ Auto-rollback executed: restored checkpoint #${target.seq} (“${target.label}”)${target.stable ? " — your latest STABLE checkpoint" : " — the state from before this debug session"}. ${result.files.length} file(s) restored, preview reloaded, smoke test running. The failed fix stays in history as evidence.`,
          });
          toast.success(`Auto-rollback to checkpoint #${target.seq} — the fix had made things worse`);
        } else {
          appendMessage(project.id, {
            role: "assistant",
            content: `${report}\n\n⚠️ Auto-rollback was needed but no restorable checkpoint exists — nothing was changed. Use the Checkpoints panel to roll back manually.`,
          });
        }
        return;
      }
      // ask-user / stop / explain — report only, nothing is touched.
      appendMessage(project.id, { role: "assistant", content: report });
    },
    [project, consoleLogs, whiteScreen, appendMessage, updateProject],
  );

  useEffect(() => {
    selfDebugRef.current = runSelfDebug;
  }, [runSelfDebug]);

  /**
   * Agent Tasks graph (Phase 5) — ref + tick, same pattern as memory and
   * checkpoints. Reload recovery is honest: in-flight generations/merges
   * become failed "result unknown" (retry available, never silently re-run);
   * persisted change sets survive; a running graph pauses.
   */
  const taskGraphRef = useRef<TaskGraph | null>(null);
  const taskGraphLoadedFor = useRef<string | null>(null);
  /**
   * Global execution budget (Phase 1): the Agent Tasks graph is a SEPARATE
   * delegated-work flow from runBuild (it can run long after any build
   * finished), so it gets its own shared ceiling scoped to one planned graph
   * — the Planner call plus every task generation it spawns all count
   * against this ONE budget instead of each call getting an unbounded one.
   */
  const taskGraphBudgetRef = useRef<ReturnType<typeof createExecutionBudget> | null>(null);
  const [taskTick, setTaskTick] = useState<number>(0);
  const [taskPlanning, setTaskPlanning] = useState<boolean>(false);
  /** Bumped by the Evolution panel after any self-improvement state change (drives v4 sync pushes). */
  const [evolutionTick, setEvolutionTick] = useState<number>(0);
  const taskGraph = useMemo(() => {
    if (!project) return null;
    if (taskGraphLoadedFor.current !== project.id) {
      taskGraphLoadedFor.current = project.id;
      const loaded = loadTaskGraph(project.id);
      taskGraphRef.current = loaded ? recoverTaskGraphOnLoad(loaded) : null;
      if (taskGraphRef.current && loaded && taskGraphRef.current !== loaded) saveTaskGraph(taskGraphRef.current);
    }
    void taskTick;
    return taskGraphRef.current;
  }, [project, taskTick]);
  const mutateTaskGraph = useCallback((fn: (g: TaskGraph) => TaskGraph) => {
    const base = taskGraphRef.current;
    if (!base) return;
    const next = fn(base);
    if (next === base) return;
    taskGraphRef.current = next;
    saveTaskGraph(next);
    setTaskTick((t) => t + 1);
  }, []);

  /** Planner: one AI call → validated task graph (invalid plans are rejected, never run). */
  const handlePlanTasks = useCallback(
    async (request: string) => {
      if (!project || taskPlanning) return;
      setTaskPlanning(true);
      try {
        taskGraphBudgetRef.current = createExecutionBudget(`taskgraph-${project.id}-${Date.now()}`);
        const planned = await planTaskGraph(request, project.files.map((f) => f.path), undefined, taskGraphBudgetRef.current);
        const problems = validatePlannedTasks(planned);
        if (problems.length > 0) throw new Error(`the Planner produced an invalid graph: ${problems.join("; ")}`);
        const graph = createTaskGraph(project.id, request, planned);
        taskGraphRef.current = graph;
        saveTaskGraph(graph);
        void updateBuildSession(project.id, (s) => ({ ...s, activeTaskGraphId: graph.id, activeAgentSessionId: graph.id }));
        setTaskTick((t) => t + 1);
        appendMessage(project.id, {
          role: "assistant",
          content: `🧩 Planner split the request into ${graph.tasks.length} agent task(s):\n${graph.tasks
            .map(
              (t, i) =>
                `${i + 1}. [${t.role}] ${t.objective}${
                  t.dependsOn.length > 0 ? ` (needs ${t.dependsOn.map((d) => `#${graph.tasks.findIndex((x) => x.id === d) + 1}`).join(", ")})` : ""
                } — owns: ${t.allowedFiles.join(", ") || "(no files)"}`,
            )
            .join("\n")}\n\nPress “Start agents” in the Agent Tasks panel. Up to 2 non-conflicting agents generate in parallel (isolated change sets); merges are one at a time with checkpoint + smoke test + Reviewer; database merges always wait for your approval.`,
        });
        toast.success(`Task graph planned — ${graph.tasks.length} task(s)`);
      } catch (err) {
        toast.error(`Planning failed: ${((err as Error).message || "unknown").slice(0, 160)}`);
      } finally {
        setTaskPlanning(false);
      }
    },
    [project, taskPlanning, appendMessage],
  );

  /**
   * Agent generation runner (Phase 5): up to 2 isolated, NON-CONFLICTING
   * generations in parallel — the one sanctioned exception to single
   * workspace ownership, because generations never touch project files
   * (results land in isolated change sets; merges below stay sequential).
   * taskInFlightRef gives synchronous duplicate prevention.
   */
  useEffect(() => {
    if (!project || !taskGraph || taskGraph.status !== "running") return;
    const runnable = runnableTasks(taskGraph).filter((t) => !taskInFlightRef.current.has(t.id));
    if (runnable.length === 0) return;
    const projectFiles = project.files;
    const request = taskGraph.request;
    for (const task of runnable) {
      taskInFlightRef.current.add(task.id);
      const controller = new AbortController();
      taskAbortsRef.current.set(task.id, controller);
      mutateTaskGraph((g) => startTask(g, task.id));
      const genStartedAt = Date.now();
      void (async () => {
        try {
          const result = await runAgentTask(task, projectFiles, request, controller.signal, taskGraphBudgetRef.current ?? undefined, project.id, taskGraph.id);
          recordAgentMetric(task.role, Date.now() - genStartedAt, true, result.files.length);
          mutateTaskGraph((g) => {
            const next = recordGeneration(g, task.id, result.files, result.summary);
            const after = next.tasks.find((t) => t.id === task.id);
            if (after?.status !== "generated") return next;
            // Phase 5 Section 26 — Agent Verification: reject this agent's own
            // output when it doesn't meet its declared objective/verification —
            // never silently accept an unverified change set.
            const verdict = verifyAgentOutput(after, after.changeSet ?? [], after.rejectedFiles);
            if (!verdict.passed) {
              return failTask(next, task.id, `self-verification failed: ${verdict.reasons.join("; ")}`);
            }
            // Phase 5 Section 20 — Shared Memory: record this agent's real
            // finding for the rest of the team on THIS collaboration session.
            recordSharedFinding(g.id, {
              taskId: after.id,
              role: after.role,
              note: after.summary ?? `${after.changeSet?.length ?? 0} file(s) generated`,
              evidence: (after.changeSet ?? []).map((f) => f.path),
            }, project.id);
            return next;
          });
        } catch (err) {
          recordAgentMetric(task.role, Date.now() - genStartedAt, false, 0);
          const message = (err as Error).name === "AbortError" ? "generation aborted (graph paused)" : ((err as Error).message || "agent generation failed").slice(0, 250);
          mutateTaskGraph((g) => failTask(g, task.id, message));
        } finally {
          taskInFlightRef.current.delete(task.id);
          taskAbortsRef.current.delete(task.id);
        }
      })();
    }
  }, [project, taskGraph, mutateTaskGraph]);

  /**
   * Merge runner (Phase 5): strictly ONE merge at a time, only while the
   * workspace is idle. Checkpoint BEFORE the merge → smoke-test the candidate
   * → Reviewer → approval gate (database always; reviewer-flagged; reviewer
   * unavailable) → physical commit. Failed verification commits NOTHING — the
   * pre-merge state stands untouched (that IS the auto-rollback), reported
   * honestly with the change set kept as evidence.
   */
  useEffect(() => {
    if (!project || !taskGraph) return;
    if (building || chatting || busyLockRef.current || taskMergingRef.current) return;
    const candidate = nextMergeCandidate(taskGraph);
    if (!candidate?.changeSet || candidate.changeSet.length === 0) return;
    taskMergingRef.current = true;
    const projectId = project.id;
    const baseFiles = project.files;
    const task = candidate;
    const changeSet = candidate.changeSet;
    // Cancellation propagation (Phase 1): a merge review call is now abortable
    // the same way task generations are — handleTaskPause aborts every entry in
    // taskAbortsRef, including this one, so a paused graph can't let a
    // late-arriving reviewer result silently commit afterwards.
    const mergeController = new AbortController();
    const mergeAbortKey = `merge-${task.id}`;
    taskAbortsRef.current.set(mergeAbortKey, mergeController);
    mutateTaskGraph((g) => beginMerge(g, task.id));
    void (async () => {
      try {
        recordProjectCheckpoint("pre-build", `Before merge: [${task.role}] ${task.objective.slice(0, 70)}`, baseFiles, { prompt: task.objective, runtimeRunId: runtimeRunIdRef.current ?? undefined });
        const merged = mergeFiles(baseFiles, changeSet);
        const verdict = await runOffscreenSmokeTest(merged);
        if (mergeController.signal.aborted) return;
        const problems = [...validateCdnUrls(merged), ...(verdict ?? [])];
        if (problems.length > 0) {
          mutateTaskGraph((g) => mergeVerificationFailed(g, task.id, problems.slice(0, 3).join(" | ")));
          appendMessage(projectId, {
            role: "assistant",
            content: `🧩 Merge of [${task.role}] “${task.objective.slice(0, 80)}” FAILED verification — NOTHING was committed; the project is untouched (pre-merge checkpoint stands):\n${problems.slice(0, 3).map((p) => `- ${p}`).join("\n")}\nRetry the task from the Agent Tasks panel.`,
          });
          return;
        }
        let approvalReason: string | null = null;
        if (!task.approved) {
          let reviewerIssues: string[] = [];
          try {
            // Shared execution budget + cancellation signal (Phase 1): this call now
            // counts against the SAME per-job ceiling and is aborted by handleTaskPause,
            // exactly like the main build's reviewer call and every runAgentTask call.
            const review = await runReviewer(task.objective, merged, () => undefined, mergeController.signal, taskGraphBudgetRef.current ?? undefined, project.id);
            if (mergeController.signal.aborted) return;
            if (review === null) approvalReason = "Reviewer unavailable (provider error) — approve this merge manually";
            else reviewerIssues = review.issues;
          } catch (err) {
            if (mergeController.signal.aborted || (err as Error)?.name === "AbortError") return;
            approvalReason = "Reviewer unavailable (provider error) — approve this merge manually";
          }
          // Phase 5 Section 17/27 — Supervisor Agent / Agent Consensus: the hard
          // approval rule (database/reviewer-flagged) is checked first via
          // mergeRequiresApproval and always wins; the supervisor's soft signal
          // check runs ONLY when that hard rule did not already require a human
          // look, and can ALSO hold the merge when accumulated real signals
          // (rejected files this run, this role's recent metrics, retry history)
          // cross a conservative threshold.
          const roleStats = summarizeAgentMetrics()[task.role];
          const consensusSignals = collectConsensusSignals({
            reviewerIssues,
            rejectedFileCount: task.rejectedFiles?.length ?? 0,
            roleSuccessRate: roleStats ? roleStats.successRate : null,
            retryCount: task.retryCount,
          });
          const consensus = resolveConsensus(consensusSignals);
          approvalReason = approvalReason ?? mergeRequiresApproval(task, reviewerIssues) ?? (consensus.holdForSupervisorReview ? consensus.reason : null);
        }
        // Stale-result guard (Phase 1): the graph may have been paused/rejected/
        // reset while the reviewer call above was in flight — never commit against
        // a task that no longer expects this merge to land.
        const liveTask = taskGraphRef.current?.tasks.find((t) => t.id === task.id);
        if (mergeController.signal.aborted || !liveTask || liveTask.status !== "merging") return;
        if (approvalReason) {
          const reason = approvalReason;
          mutateTaskGraph((g) => holdForApproval(g, task.id, reason));
          appendMessage(projectId, {
            role: "assistant",
            content: `🧩 Task [${task.role}] “${task.objective.slice(0, 80)}” passed the smoke test but needs YOUR approval before merging: ${reason}\nUse Approve/Reject in the Agent Tasks panel — nothing is committed until you decide.`,
          });
          return;
        }
        commitBuild(projectId, changeSet, `Agent [${task.role}]: ${task.objective.slice(0, 90)}`);
        recordBuildInMemory(`task_${task.id}`, task.objective, changeSet, false);
        // AUN2 Phase 1 (Section 9/28): agent-team merge is a secondary commit
        // path outside the primary chat flow — start a run first if none is
        // in flight, so the checkpoint below always carries a real runtimeRunId.
        if (!runtimeRunIdRef.current) {
          runtimeRunIdRef.current = startRuntimeRun(projectId, `Agent-team merge [${task.role}]`);
        }
        recordProjectCheckpoint("post-build", `Merged [${task.role}]: ${task.objective.slice(0, 70)}`, merged, {
          prompt: task.objective,
          testResult: "merge verification: smoke test + Reviewer passed",
          runtimeRunId: runtimeRunIdRef.current ?? undefined,
        });
        recordRuntimeStage(projectId, runtimeRunIdRef.current, "save", `Agent-team merge committed [${task.role}]`);
        recordRuntimeStage(projectId, runtimeRunIdRef.current, "memory_update", "Recorded agent-team merge in build memory");
        setPreviewKey((k) => k + 1);
        activeSmokeTestIdRef.current = null;
        setSmokeHtml(bundleFilesForSmokeTest(merged));
        mutateTaskGraph((g) => completeMerge(g, task.id));
        appendMessage(projectId, {
          role: "assistant",
          content: `🧩 Merged [${task.role}] “${task.objective.slice(0, 80)}” — ${changeSet.length} file(s) committed after smoke test + Reviewer approval.${task.summary ? `\nAgent result: ${task.summary}` : ""}${task.rejectedFiles && task.rejectedFiles.length > 0 ? `\n⚠ Rejected out-of-scope files (never merged): ${task.rejectedFiles.join(", ")}` : ""}`,
        });
      } catch (err) {
        if (!mergeController.signal.aborted) {
          mutateTaskGraph((g) => mergeVerificationFailed(g, task.id, ((err as Error).message || "merge failed").slice(0, 200)));
        } else if (runtimeRunIdRef.current) {
          // Section 13 (Cancellation Engine): this secondary path (agent-team merge)
          // now closes its own tracked run honestly as "stopped" on real cancellation,
          // instead of only the primary path proving cancellation coverage.
          finishRuntimeRun(projectId, runtimeRunIdRef.current, "stopped");
        }
      } finally {
        taskAbortsRef.current.delete(mergeAbortKey);
        taskMergingRef.current = false;
        setTaskTick((t) => t + 1);
      }
    })();
  }, [project, taskGraph, building, chatting, mutateTaskGraph, appendMessage, commitBuild, recordBuildInMemory, recordProjectCheckpoint]);

  const handleTaskStart = useCallback(() => {
    mutateTaskGraph((g) => ({ ...g, status: "running", updatedAt: Date.now() }));
  }, [mutateTaskGraph]);

  const handleTaskPause = useCallback(() => {
    for (const controller of taskAbortsRef.current.values()) controller.abort();
    mutateTaskGraph((g) => ({ ...g, status: "paused", updatedAt: Date.now() }));
  }, [mutateTaskGraph]);

  /**
   * Companion v3 state sync — PULL once per project open: adopt the server
   * copy of queue/memory/checkpoints only when NEWER (pinned syncDecision
   * rule). Against Companion v2 the /state endpoints 404 and everything
   * silently stays browser-only. Pushes are debounced below.
   */
  const syncReadyRef = useRef<boolean>(false);
  useEffect(() => {
    syncReadyRef.current = false;
    if (!project || !stateSyncAvailable()) return;
    let dead = false;
    const projectId = project.id;
    void (async () => {
      try {
        const env = await pullState<ProjectMemory>(projectId, "memory");
        if (!dead && env && syncDecision(getLocalStamp(projectId, "memory"), env.updatedAt) === "use-server" && env.data.projectId === projectId) {
          memoryRef.current = env.data;
          saveProjectMemory(env.data);
          setMemoryTick((t) => t + 1);
          setLocalStamp(projectId, "memory", env.updatedAt);
        }
      } catch {
        // v2 companion or offline — browser copy stays authoritative
      }
      try {
        const env = await pullState<CheckpointStore>(projectId, "checkpoints");
        if (!dead && env && syncDecision(getLocalStamp(projectId, "checkpoints"), env.updatedAt) === "use-server" && env.data.projectId === projectId) {
          checkpointsRef.current = env.data;
          saveCheckpoints(env.data);
          setCheckpointTick((t) => t + 1);
          setLocalStamp(projectId, "checkpoints", env.updatedAt);
        }
      } catch {
        // browser copy stays
      }
      try {
        const env = await pullState<PromptQueue>(projectId, "queue");
        if (!dead && env && syncDecision(getLocalStamp(projectId, "queue"), env.updatedAt) === "use-server" && Array.isArray(env.data.items)) {
          // Adopted queue goes through the SAME reload recovery as a local load
          // (running items get server-verdict checks before any judgment).
          updateQueue(() => recoverQueueOnLoad(env.data));
          setLocalStamp(projectId, "queue", env.updatedAt);
        }
      } catch {
        // browser copy stays
      }
      try {
        const env = await pullState<TaskGraph>(projectId, "tasks");
        if (!dead && env && syncDecision(getLocalStamp(projectId, "tasks"), env.updatedAt) === "use-server" && env.data.projectId === projectId) {
          // Adopted graph goes through the SAME reload recovery as a local load
          // (in-flight work becomes honest "result unknown", never silently re-run).
          const recovered = recoverTaskGraphOnLoad(env.data);
          taskGraphRef.current = recovered;
          saveTaskGraph(recovered);
          taskGraphLoadedFor.current = projectId;
          setTaskTick((t) => t + 1);
          setLocalStamp(projectId, "tasks", env.updatedAt);
        }
      } catch {
        // v3 companion or offline — browser copy stays
      }
      try {
        const env = await pullState<EvolutionBundle>(projectId, "evolution");
        if (!dead && env && syncDecision(getLocalStamp(projectId, "evolution"), env.updatedAt) === "use-server" && env.data && typeof env.data === "object") {
          adoptEvolutionBundle(env.data);
          setEvolutionTick((t) => t + 1);
          setLocalStamp(projectId, "evolution", env.updatedAt);
        }
      } catch {
        // v3 companion or offline — browser copy stays
      }
      if (!dead) syncReadyRef.current = true;
    })();
    return () => {
      dead = true;
    };
  }, [project, updateQueue]);

  /** Debounced PUSH of all three stores after any change (post-pull only). */
  useEffect(() => {
    if (!project || !stateSyncAvailable() || !syncReadyRef.current) return;
    const projectId = project.id;
    const timer = window.setTimeout(() => {
      const mem = memoryRef.current;
      if (mem && mem.projectId === projectId) void pushState(projectId, "memory", mem).catch(() => undefined);
      const cps = checkpointsRef.current;
      if (cps && cps.projectId === projectId) void pushState(projectId, "checkpoints", cps).catch(() => undefined);
      void pushState(projectId, "queue", queue).catch(() => undefined);
      // Companion v4 kinds — agent tasks + self-improvement state (404s on v3 are ignored).
      const tg = taskGraphRef.current;
      if (tg && tg.projectId === projectId) void pushState(projectId, "tasks", tg).catch(() => undefined);
      void pushState(projectId, "evolution", exportEvolutionBundle()).catch(() => undefined);
      // Companion v5: full app snapshot (name + files + bundled preview HTML) —
      // this is what makes a project built on the PC VISIBLE on the phone.
      if (project.files.length > 0) {
        void pushState(
          projectId,
          "project",
          buildProjectSnapshot(
            project.name,
            project.files.map((f) => f.path),
            bundleFilesForPreview(project.files),
          ),
        ).catch(() => undefined);
        // …and the REAL project source (files + chat) so the other device's
        // studio adopts it as a full, editable project on its next Home open.
        void pushState(projectId, "source", buildProjectSource(project)).catch(() => undefined);
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [project, memoryTick, checkpointTick, queue, taskTick, evolutionTick]);

  /**
   * Mid-session re-pull (~20s) for the two stores a PHONE can decide on —
   * agent tasks and evolution approvals — so a decision made on another device
   * reaches this open studio within seconds instead of on next project open.
   * Same pinned rules as the per-open pull: newer-wins only, adopted graphs go
   * through honest reload recovery, offline stays silently browser-only. Runs
   * ONLY while idle (never during a build, chat reply, or task run) and only
   * after the initial pull finished. Adoption is never invisible — a small
   * "synced from phone" note appears.
   */
  useEffect(() => {
    if (!project || !stateSyncAvailable()) return;
    const projectId = project.id;
    let inFlight = false;
    const timer = window.setInterval(() => {
      const busy = building || chatting || busyLockRef.current || taskAbortsRef.current.size > 0 || inFlight;
      if (!shouldRepull({ available: stateSyncAvailable(), initialPullDone: syncReadyRef.current, busy })) return;
      inFlight = true;
      void (async () => {
        try {
          const env = await pullState<TaskGraph>(projectId, "tasks");
          if (env && syncDecision(getLocalStamp(projectId, "tasks"), env.updatedAt) === "use-server" && env.data.projectId === projectId) {
            const recovered = recoverTaskGraphOnLoad(env.data);
            taskGraphRef.current = recovered;
            saveTaskGraph(recovered);
            taskGraphLoadedFor.current = projectId;
            setTaskTick((t) => t + 1);
            setLocalStamp(projectId, "tasks", env.updatedAt);
            toast.info("\uD83D\uDCF1 Synced from phone — agent task changes adopted");
          }
        } catch {
          // v3 companion or offline — browser copy stays, silently
        }
        try {
          const env = await pullState<EvolutionBundle>(projectId, "evolution");
          if (env && syncDecision(getLocalStamp(projectId, "evolution"), env.updatedAt) === "use-server" && env.data && typeof env.data === "object") {
            adoptEvolutionBundle(env.data);
            setEvolutionTick((t) => t + 1);
            setLocalStamp(projectId, "evolution", env.updatedAt);
            toast.info("\uD83D\uDCF1 Synced from phone — evolution decisions adopted");
          }
        } catch {
          // v3 companion or offline — browser copy stays, silently
        }
        inFlight = false;
      })();
    }, REPULL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [project, building, chatting, updateQueue]);

  /**
   * Reconnect & resume an interrupted job: recovered COMPLETE files from the
   * checkpoint are physically committed first (work is never thrown away),
   * then the AI is asked for ONLY the remaining files — never a full restart.
   */
  const resumeInterruptedJob = useCallback(() => {
    if (!project || !interruptedJob || building) return;
    const { job, recovered } = interruptedJob;
    clearJob(project.id);
    setInterruptedJob(null);
    if (recovered.length > 0) {
      commitBuild(project.id, recovered, `Recovered from interrupted job ${job.id}`);
      recordBuildInMemory(job.id, job.prompt, recovered, (project.versions ?? []).length === 0);
      // AUN2 Phase 1 (Section 9/28): job recovery is a secondary commit path
      // (reconnect after an interrupted background job) — start a run first
      // if none is in flight, so the checkpoint below always carries a real runtimeRunId.
      if (!runtimeRunIdRef.current) {
        runtimeRunIdRef.current = startRuntimeRun(project.id, `Job recovery ${job.id}`);
      }
      recordProjectCheckpoint("post-build", `Recovered from job ${job.id}`, mergeFiles(project.files, recovered), {
        buildId: job.id,
        prompt: job.prompt,
        runtimeRunId: runtimeRunIdRef.current ?? undefined,
      });
      recordRuntimeStage(project.id, runtimeRunIdRef.current, "save", `Recovered partial files from job ${job.id}`);
      recordRuntimeStage(project.id, runtimeRunIdRef.current, "memory_update", "Recorded job recovery in build memory");
      setPreviewKey((k) => k + 1);
      appendMessage(project.id, {
        role: "assistant",
        content: `🔁 Reconnected to job ${job.id} — recovered ${recovered.length} completed file(s) from its checkpoint (${recovered
          .map((f) => f.path)
          .join(", ")}) and committed them. Continuing the build with only the remaining files…`,
      });
      void runBuild(buildResumePrompt(job, recovered.map((f) => f.path)), false, []);
    } else {
      // Nothing was completed before the interruption — an honest resume IS the
      // original request (no finished work existed to preserve).
      void runBuild(job.prompt, false, []);
    }
  }, [project, interruptedJob, building, commitBuild, appendMessage, runBuild, recordBuildInMemory, recordProjectCheckpoint]);

  /**
   * Reconnect to a job that kept running ON THE COMPANION SERVER while this
   * browser was closed (Phase 25). Attaches read-only — NEVER restarts —
   * streams progress, and commits the result exactly once.
   */
  const reattachServerBuild = useCallback(
    async (localJob: { serverJobId?: string; prompt: string }) => {
      if (!project || building || !localJob.serverJobId) return;
      const serverJobId = localJob.serverJobId;
      let serverJob: Awaited<ReturnType<typeof fetchServerJob>> = null;
      try {
        serverJob = await fetchServerJob(serverJobId);
      } catch {
        // Companion unreachable — the local checkpoint banner is the fallback.
        serverUnreachableRef.current.add(serverJobId);
        return;
      }
      const action = reattachAction(serverJob);
      void resumeBuildSession(project.id);
      if (action === "fallback-local") {
        serverUnreachableRef.current.add(serverJobId);
        // Recovery-order fix: a queue item linked to a job the server no longer
        // knows gets the honest "result unknown" verdict (no-op otherwise).
        updateQueue((q) => finishItemByServerJob(q, serverJobId, "failed", "result unknown — the server no longer knows this job"));
        return;
      }
      if (busyLockRef.current) return;
      busyLockRef.current = true;
      setBuilding(true);
      setStreamText("");
      const controller = new AbortController();
      abortRef.current = controller;
      appendMessage(project.id, {
        role: "assistant",
        content: `🔌 Reconnected to background job ${serverJobId} on your companion server — it ${
          action === "attach" ? "kept running while this tab was closed. Attaching…" : "finished while this tab was closed. Collecting the result…"
        }`,
      });
      try {
        const finished =
          action === "attach"
            ? await attachServerJob(
                serverJobId,
                {
                  onProgress: (j) => {
                    setStreamText(j.outputTail);
                    checkpointJob(project.id, { step: `server: ${j.step}`, provider: j.provider || undefined, retries: j.retries });
                  },
                },
                controller.signal,
              )
            : action === "commit"
              ? await fetchServerJob(serverJobId, true)
              : null;
        if (action === "failed" || action === "cancelled") {
          throw Object.assign(new Error(action === "cancelled" ? "cancelled on server" : serverJob?.error || "every provider failed on the server"), {
            name: action === "cancelled" ? "AbortError" : "Error",
          });
        }
        if (!finished || finished.status !== "completed") throw new Error(finished?.error || "server job did not complete");
        const raw = finished.output ?? "";
        const { files: builtFiles, commentary } = resolveBuildFiles(raw, project.files);
        const filesToCommit = builtFiles ?? finished.files ?? null;
        if (filesToCommit && filesToCommit.length > 0) {
          // Physically commit FIRST, then report — same rule as normal builds.
          commitBuild(project.id, filesToCommit, localJob.prompt);
          recordBuildInMemory(serverJobId, localJob.prompt, filesToCommit, (project.versions ?? []).length === 0);
          // AUN2 Phase 1 (Section 9/28, 17 Background Jobs): server-side background
          // job commit is a secondary path (the browser may have been closed when
          // this job actually ran) — start a run first if none is in flight, so
          // the checkpoint below always carries a real runtimeRunId.
          if (!runtimeRunIdRef.current) {
            runtimeRunIdRef.current = startRuntimeRun(project.id, `Background job ${serverJobId}`);
          }
          recordProjectCheckpoint("post-build", localJob.prompt.slice(0, 100), mergeFiles(project.files, filesToCommit), {
            buildId: serverJobId,
            prompt: localJob.prompt,
            provider: finished.provider || undefined,
            runtimeRunId: runtimeRunIdRef.current ?? undefined,
          });
          recordRuntimeStage(project.id, runtimeRunIdRef.current, "save", `Background server job ${serverJobId} committed`);
          recordRuntimeStage(project.id, runtimeRunIdRef.current, "memory_update", "Recorded background job result in build memory");
          setPreviewKey((k) => k + 1);
          activeSmokeTestIdRef.current = null;
          setSmokeHtml(bundleFilesForSmokeTest(mergeFiles(project.files, filesToCommit)));
          finishJob(project.id, "completed", { committedFiles: filesToCommit.length, step: `server job ${serverJobId} committed after reconnect` });
          appendMessage(project.id, {
            role: "assistant",
            content: `${commentary || "Done — built in the background on your server."}\n\n📋 Background build report:\n• Job: ${serverJobId} — ran on your companion server and SURVIVED the closed browser\n• Provider: ${
              finished.provider || "unknown"
            }\n• Failed attempts: ${finished.retries}\n• Files committed: ${filesToCommit.map((f) => f.path).join(", ")}\n• Preview reloaded with this build.`,
          });
          toast.success("Background server build committed");
          // The queue item that started this job (if any) becomes Completed —
          // files were reconciled & committed exactly once above.
          updateQueue((q) => finishItemByServerJob(q, serverJobId, "success"));
          void updateBuildSession(project.id, (s) => ({ ...s, activeBackgroundJobId: s.activeBackgroundJobId === serverJobId ? null : s.activeBackgroundJobId }));
        } else {
          // Unified output parser (real production fix): a visible ```file:/```patch:
          // fence that was opened but never closed (truncated mid-stream — network
          // drop, token-limit cutoff) previously fell through to the SAME "nothing
          // was written" message as a genuinely empty reply, even though real,
          // recoverable content was sitting right there. Detect that distinction
          // honestly instead of collapsing both cases into one false report.
          const incomplete = detectIncompleteBlock(raw);
          // AUN owns recovery. A truncated block is NEVER surfaced as a failure
          // until bounded same-provider continuation AND bounded provider
          // fallback have both been attempted automatically at this one
          // canonical chokepoint. The user is never asked to retry, force a
          // provider, or simplify their request because of a parse failure.
          let recovered: typeof project.files | null = null;
          let recoveryReason: string | null = null;
          if (incomplete.incomplete && incomplete.kind) {
            const primaryProvider = finished.provider || "same provider";
            await recordParserRecovery(project.id, {
              jobId: serverJobId,
              kind: incomplete.kind,
              path: incomplete.path,
              status: "detected",
              attempts: 0,
              provider: finished.provider || null,
              preservedRaw: raw.slice(-PRESERVED_RAW_LIMIT),
            });
            const outcome = await recoverTruncatedOutput({
              raw,
              existingFiles: project.files,
              primaryProvider,
              fallbackProviders: ["next provider"],
              maxSameProviderAttempts: 2,
              maxFallbackProviders: 1,
              resolve: (r, existing) => resolveBuildFiles(r, existing),
              requestContinuation: async ({ provider, prompt }) =>
                await streamBuild([], project.files, prompt, { onToken: () => undefined }, {
                  projectId: project.id,
                  providerOffset: provider === primaryProvider ? 0 : 1,
                }),
              onAttempt: ({ attempt, provider, state }) => {
                checkpointJob(project.id, {
                  step: `recovering truncated ${state.kind} block for ${state.path} (attempt ${attempt}, ${provider})`,
                });
              },
            });
            recovered = outcome.files;
            recoveryReason = outcome.reason;
            await recordParserRecovery(project.id, {
              jobId: serverJobId,
              kind: incomplete.kind,
              path: incomplete.path,
              status: outcome.status === "recovered" ? "recovered" : "gave_up",
              attempts: outcome.attempts.length,
              provider: finished.provider || null,
              preservedRaw: outcome.status === "recovered" ? "" : raw.slice(-PRESERVED_RAW_LIMIT),
            });
          }
          if (recovered && recovered.length > 0) {
            // Commit EXACTLY once, through the same atomic commit path a normal
            // build uses — recovery can never double-write.
            commitBuild(project.id, recovered, localJob.prompt);
            recordBuildInMemory(serverJobId, localJob.prompt, recovered, (project.versions ?? []).length === 0);
            setPreviewKey((k) => k + 1);
            finishJob(project.id, "completed", {
              committedFiles: recovered.length,
              step: `server job ${serverJobId} recovered from a truncated ${incomplete.kind} block and committed`,
            });
            updateQueue((q) => finishItemByServerJob(q, serverJobId, "success"));
            appendMessage(project.id, {
              role: "assistant",
              content: `The reply was cut off partway through \`${incomplete.path ?? "a file"}\`, so I asked for just the missing part and rebuilt it — ${recovered.map((f) => f.path).join(", ")} committed. Preview reloaded.`,
            });
            void updateBuildSession(project.id, (s) => ({ ...s, activeBackgroundJobId: s.activeBackgroundJobId === serverJobId ? null : s.activeBackgroundJobId }));
          } else {
            finishJob(project.id, "failed", {
              step: incomplete.incomplete ? "truncated block — automatic recovery exhausted" : "server job finished without file blocks",
            });
            updateQueue((q) =>
              finishItemByServerJob(
                q,
                serverJobId,
                "failed",
                incomplete.incomplete
                  ? `truncated ${incomplete.kind} block for ${incomplete.path ?? "unknown path"} — same-provider and fallback recovery both exhausted`
                  : "server job finished without complete file blocks",
              ),
            );
            appendMessage(project.id, {
              role: "assistant",
              content: incomplete.incomplete
                ? `I couldn't finish this one. ${recoveryReason ?? ""}\n\nI tried the same provider and then failed over automatically; the continuation never came back complete. Your project is untouched — no partial file was written. I'll pick this up from the preserved output on the next attempt.`
                : `The provider replied with text only — no file blocks at all — so there was nothing to commit. Your project is unchanged. Reply:\n\n${raw.trim().slice(0, 800) || "(empty)"}`,
            });
          }
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          finishJob(project.id, "cancelled", { step: `server job ${serverJobId} cancelled` });
          appendMessage(project.id, { role: "assistant", content: `⏹ Background job ${serverJobId} was cancelled.` });
          updateQueue((q) => finishItemByServerJob(q, serverJobId, "cancelled"));
          // Section 13 (Cancellation Engine): close this secondary path's own
          // tracked run honestly as "stopped" on real cancellation.
          if (runtimeRunIdRef.current) finishRuntimeRun(project.id, runtimeRunIdRef.current, "stopped");
        } else {
          finishJob(project.id, "failed", { step: `server job ${serverJobId} failed` });
          updateQueue((q) => finishItemByServerJob(q, serverJobId, "failed", ((err as Error).message || "server job failed").slice(0, 300)));
          appendMessage(project.id, {
            role: "assistant",
            content: `⚠️ Background job ${serverJobId} failed on the server: ${((err as Error).message || "unknown").slice(0, 500)}\n\nUse the recovery buttons below to retry — a retry creates a NEW job; the failed one stays in the server log as evidence.`,
          });
          setLastFailure({ prompt: localJob.prompt, images: [], reason: ((err as Error).message || "server job failed").slice(0, 300) });
        }
      } finally {
        busyLockRef.current = false;
        setBuilding(false);
        setStreamText("");
        abortRef.current = null;
      }
    },
    [project, building, appendMessage, commitBuild, updateQueue, recordBuildInMemory, recordProjectCheckpoint],
  );

  /**
   * Queue recovery (recovery-order fix, Phase 1): after a reload, every queue
   * item that was running WITH a server job link is in a visible "checking…"
   * state — this effect asks the SERVER for the real verdict BEFORE the item
   * is judged:
   *  - queued/running → item stays Running, the reattach flow attaches (never restarts)
   *  - completed → result collected & committed exactly once by the reattach flow
   *  - failed/cancelled → the server's real verdict + real error
   *  - job unknown → honest "result unknown"
   *  - server unreachable / workspace busy → item STAYS checking, re-checked every 5s
   * While ANY item is checking, `nextQueueItem` returns null — the scheduler
   * starts nothing, so a refresh can never spawn a duplicate server job.
   */
  useEffect(() => {
    if (!project) return;
    const recovering = queue.items.filter((i) => i.recovering === true);
    if (recovering.length === 0) return;
    const isRecheck = recovering.some((i) => (i.lastCheckedAt ?? 0) > 0);
    const timer = window.setTimeout(() => {
      for (const item of recovering) {
        const serverJobId = item.serverJobId;
        if (!serverJobId || queueRecoveryBusyRef.current.has(item.id)) continue;
        queueRecoveryBusyRef.current.add(item.id);
        void (async () => {
          let verdict: QueueRecoveryVerdict = "unreachable";
          let serverError: string | undefined;
          try {
            if (!serverBuildAvailable()) {
              // No companion configured anymore — there is no server to ask, ever.
              verdict = "missing";
            } else {
              const serverJob = await fetchServerJob(serverJobId);
              verdict = queueRecoveryVerdict(serverJob?.status ?? null);
              serverError = serverJob?.error || undefined;
            }
          } catch {
            verdict = "unreachable"; // transient — NOT a failure verdict; re-checked shortly
          }
          queueRecoveryBusyRef.current.delete(item.id);
          // Phase 6 observer: first unreachable verdict per item = queue problem evidence.
          if (verdict === "unreachable" && (item.lastCheckedAt ?? 0) === 0) {
            recordEvidence("queue-problem", "queue recovery: companion unreachable during verdict check", { area: "unreachable" });
          }
          if (verdict === "reattach" || verdict === "completed") {
            if (reattachedRef.current === serverJobId) {
              // Attach already owned by the auto-reattach effect — it will land
              // the verdict on this item via finishItemByServerJob.
              updateQueue((q) => resolveRecovery(q, item.id, verdict, serverError));
            } else if (busyLockRef.current) {
              // Workspace busy — keep the item visibly checking; re-check in 5s.
              updateQueue((q) => resolveRecovery(q, item.id, "unreachable"));
            } else {
              reattachedRef.current = serverJobId;
              updateQueue((q) => resolveRecovery(q, item.id, verdict, serverError));
              void reattachServerBuild({ serverJobId, prompt: item.prompt });
            }
          } else {
            updateQueue((q) => resolveRecovery(q, item.id, verdict, serverError));
          }
        })();
      }
    }, isRecheck ? activeBrainConfig().queueRecheckMs : 400);
    return () => window.clearTimeout(timer);
  }, [project, queue, updateQueue, reattachServerBuild]);

  /**
   * Auto-reattach (Phase 25): reopening the workspace reconnects to the active
   * server job exactly once per job id — the job is never restarted.
   */
  useEffect(() => {
    if (!project || building) return;
    const j = loadActiveJob(project.id);
    if (!j?.serverJobId || j.fixRound > 0) return;
    if (reattachedRef.current === j.serverJobId) return;
    reattachedRef.current = j.serverJobId;
    void reattachServerBuild(j);
  }, [project?.id, building, reattachServerBuild, project]);

  /** FILE_QUERY answers come straight from the stored project files — instant, zero provider calls. */
  const answerFileQuery = useCallback(
    (text: string): string => {
      const fs = project?.files ?? [];
      if (fs.length === 0) {
        return "The project has no files yet — nothing has been built, which is why the preview still shows the starter placeholder. Say e.g. “create a counter app” and I'll generate the first files.";
      }
      const t = text.toLowerCase();
      const named = fs.find((f) => {
        const base = f.path.split("/").pop()?.toLowerCase() ?? f.path.toLowerCase();
        return t.includes(f.path.toLowerCase()) || t.includes(base);
      });
      const wantsContent = /\b(show|inside|open|read|display|contents?)\b/.test(t);
      if (named && wantsContent) {
        const lineCount = named.content.split("\n").length;
        const body =
          named.content.length > 6000
            ? `${named.content.slice(0, 6000)}\n… (truncated — ${named.content.length.toLocaleString()} chars total)`
            : named.content;
        return `Here is \`${named.path}\` (${lineCount} lines, ${named.content.length.toLocaleString()} chars):\n\n\`\`\`\n${body}\n\`\`\``;
      }
      if (wantsContent && /\.(html|css|js|jsx|ts|tsx|json|md|svg|txt)\b/.test(t)) {
        return `I couldn't find that file. Your project has: ${fs.map((f) => f.path).join(", ")} — ask “show me <one of these>”.`;
      }
      return `Your project has ${fs.length} file(s):\n${fs
        .map((f) => `• ${f.path} — ${f.content.split("\n").length} lines, ${f.content.length.toLocaleString()} chars`)
        .join("\n")}\n\nAsk “show me <filename>” to see any file's contents.`;
    },
    [project],
  );

  /**
   * Chat brain — completely separate from the build engine.
   * LOCAL_CHAT and FILE_QUERY answer instantly with ZERO provider calls.
   * AI_CHAT and DEBUG use one lightweight provider round: no tools, no agent
   * loop, no file parser, no preview reload, strict 15s timeout per provider.
   * The input can never stay locked — everything unwinds in finally.
   */
  const runChat = useCallback(
    async (text: string, mode: Exclude<MessageMode, "BUILD">) => {
      if (!project || building || chatting) return;
      appendMessage(project.id, { role: "user", content: text });

      if (mode === "LOCAL_CHAT") {
        // Root-Cause Conversation Pipeline Audit fix: match the project-aware
        // reply already used by the synchronous hard-greeting guard below —
        // a greeting mid-project must never read like session one.
        const hasProject = project.files.length > 0;
        const fallback = hasProject
          ? "Hey — good to have you back. Want to keep going on this, or start something new?"
          : "Hey — what would you like to build or change?";
        const local = localGreetingReply(text) ?? fallback;
        appendMessage(project.id, { role: "assistant", content: `Mode: LOCAL_CHAT\n\n${local}` });
        return;
      }
      if (mode === "FILE_QUERY") {
        appendMessage(project.id, { role: "assistant", content: `Mode: FILE_QUERY\n\n${answerFileQuery(text)}` });
        return;
      }

      if (busyLockRef.current) {
        console.warn("[chat] blocked — the workspace is already owned by a running build/chat");
        return;
      }
      busyLockRef.current = true;
      setChatting(true);
      setChatModeLabel(mode);
      setStreamText("");
      const controller = new AbortController();
      abortRef.current = controller;
      const events: AgentEvent[] = [];
      const push = (event: AgentEvent) => events.push(event);
      const chatActivity = () =>
        events.map((e) => `${e.type === "tool_error" ? "✗" : e.type === "tool_end" ? "✓" : "→"} ${e.tool}: ${e.detail}`);
      const question =
        mode === "DEBUG"
          ? `${text}\n\nLive diagnostics from the studio (real, not guessed):\n• Preview runtime errors captured: ${
              previewErrorsRef.current.length > 0 ? previewErrorsRef.current.slice(0, 5).join(" | ") : "none"
            }\n• White screen: ${whiteScreen ? "YES — the preview is currently blank" : "no"}\n• Last failed build: ${
              lastFailure ? lastFailure.reason : "none pending"
            }\n• Files in project: ${project.files.length}${
              project.files.length === 0 ? " (preview is the starter placeholder because nothing was built)" : ""
            }\n\nDiagnose from this evidence and explain clearly. Do NOT generate files.`
          : text;
      try {
        const reply = await streamChat(
          project.messages,
          project.files,
          question,
          {
            onToken: (full) => setStreamText(full),
            onEvent: push,
            signal: controller.signal,
          },
          {
            mcpServers: loadMcpServers().filter((s) => s.status === "online" && s.tools.length > 0),
            projectMemory: measuredMemoryBlockFor(project.id, text),
            projectId: project.id,
          },
        );
        // AUTO-UPGRADE (routing patch): a reply containing one or more COMPLETE
        // file blocks IS a build result no matter how the message was routed.
        // AI_CHAT stays chat ONLY with zero file blocks — otherwise the files
        // are written, validated, and the preview reloads automatically. No
        // “apply that” step. Rule lives in shouldUpgradeChatToBuild (tested).
        const { files: chatFiles, commentary: chatCommentary, patchReport: chatPatchReport } = resolveBuildFiles(reply, project.files);
        if (shouldUpgradeChatToBuild(mode, chatFiles?.length ?? 0) && chatFiles) {
          try {
            // Physically commit FIRST — same commit-before-report rule as builds.
            commitBuild(project.id, chatFiles, text);
          } catch (commitErr) {
            appendMessage(project.id, {
              role: "assistant",
              content: `Mode: AI_CHAT → BUILD (auto-upgraded)\n\n⚠️ The reply contained ${chatFiles.length} complete file(s) but saving them FAILED (${((commitErr as Error).message || "storage error").slice(0, 200)}). Nothing was written — the Code tab and Preview are unchanged.`,
              activity: chatActivity(),
            });
            return;
          }
          recordBuildInMemory(`chat_${Date.now().toString(36)}`, text, chatFiles, (project.versions ?? []).length === 0);
          // AUN2 Phase 1 (Section 9/28): chat auto-upgrade-to-build is a secondary
          // commit path (routed through chat, not the main build flow) — start a
          // run first if none is in flight, so the checkpoint below always
          // carries a real runtimeRunId.
          if (!runtimeRunIdRef.current) {
            runtimeRunIdRef.current = startRuntimeRun(project.id, "Chat auto-upgrade to build");
          }
          recordProjectCheckpoint("post-build", `Chat auto-upgrade: ${text.slice(0, 80)}`, mergeFiles(project.files, chatFiles), {
            prompt: text,
            runtimeRunId: runtimeRunIdRef.current ?? undefined,
          });
          recordRuntimeStage(project.id, runtimeRunIdRef.current, "save", "Chat auto-upgraded to build and committed");
          recordRuntimeStage(project.id, runtimeRunIdRef.current, "memory_update", "Recorded chat-upgrade build in memory");
          previewErrorsRef.current = [];
          setPreviewErrorCount(0);
          setWhiteScreen(false);
          setPreviewKey((k) => k + 1);
          activeSmokeTestIdRef.current = null;
          setSmokeHtml(bundleFilesForSmokeTest(mergeFiles(project.files, chatFiles)));
          appendMessage(project.id, {
            role: "assistant",
            content: `Mode: AI_CHAT → BUILD (auto-upgraded)\n\n${(chatCommentary || "Done.").trim()}\n\n⚡ Applied automatically: ${chatFiles
              .map((f) => f.path)
              .join(", ")}${
              chatPatchReport && chatPatchReport.patchedPaths.length > 0
                ? ` (${chatPatchReport.patchedPaths.length} via surgical patch · ${chatPatchReport.hunksApplied} hunk(s))`
                : ""
            } — preview reloaded, smoke test running. No “apply that” needed.${
              chatPatchReport && chatPatchReport.failures.length > 0
                ? `\n\n⚠️ ${chatPatchReport.failures.length} patch(es) did NOT apply (files untouched): ${chatPatchReport.failures.map((f) => `${f.path} — ${f.reason}`).join(" | ").slice(0, 300)}`
                : ""
            }`,
            activity: chatActivity(),
          });
          toast.success("Chat reply contained files — applied automatically");
          return;
        }
        appendMessage(project.id, {
          role: "assistant",
          content: `Mode: ${mode}\n\n${reply.trim()}`,
          activity: chatActivity(),
        });
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          appendMessage(project.id, { role: "assistant", content: `Mode: ${mode}\n\n⏹ Stopped — nothing was changed.` });
          // Section 13 (Cancellation Engine): close this secondary path's own
          // tracked run honestly as "stopped" on real cancellation.
          if (runtimeRunIdRef.current) finishRuntimeRun(project.id, runtimeRunIdRef.current, "stopped");
        } else {
          appendMessage(project.id, {
            role: "assistant",
            content: `Mode: ${mode}\n\n⚠️ ${((err as Error).message || "Chat provider failed, but no build was started.").slice(0, 700)}`,
            activity: chatActivity(),
          });
        }
      } finally {
        busyLockRef.current = false;
        setChatting(false);
        setStreamText("");
        abortRef.current = null;
      }
    },
    [project, building, chatting, appendMessage, answerFileQuery, whiteScreen, lastFailure, commitBuild, recordBuildInMemory, recordProjectCheckpoint],
  );

  /**
   * THE message router — every user message from every entry point (input box,
   * home-page auto-start) passes through here BEFORE any AI or build call.
   */
  const routeMessage = useCallback(
    async (text: string, imgs: string[], usePlan: boolean) => {
      // Critical Reliability Sprint — Priority 1/4 (Intent Stability + Memory
      // Reliability): the real live-turn hook — before anything else happens,
      // check whether the user is telling us a prior claim was wrong or is
      // redirecting requirements, and durably record that correction FIRST.
      if (project) {
        try {
          const currentMem = memoryRef.current && memoryRef.current.projectId === project.id ? memoryRef.current : loadProjectMemory(project.id);
          const { memory: nextMem, signal } = recordFeedbackSignal(currentMem, text);
          if (signal !== "none") {
            memoryRef.current = nextMem;
            saveProjectMemory(nextMem);
          }
        } catch (err) {
          console.log("[feedbackSignals] recordFeedbackSignal failed (build itself unaffected)", err);
        }
      }
      // ONE shared decision (also covered by regression tests): Plan Mode plans
      // first, but build requests reach the SAME executor with Plan Mode off.
      // hasActiveGoal: Root-Cause Conversation Pipeline Audit fix - threads the
      // active BuildSession goal into the router BEFORE classification, so a
      // short ambiguous follow-up during an active build resolves as a
      // continuation instead of falling into generic AI_CHAT.
      const activeGoal = project ? loadProjectGoal(project.id) : null;
      const decision = await decideRoute(
        text,
        {
          planMode: usePlan,
          imageCount: imgs.length,
          isFirstBuild: (project?.files.length ?? 0) === 0,
          hasActiveGoal: Boolean(activeGoal && !activeGoal.closed),
        },
        undefined,
        (t) => isBigBuild(t, (project?.files.length ?? 0) === 0),
      );
      console.log(
        `[router] planMode=${usePlan} → ${decision.action.toUpperCase()} (mode=${decision.mode}, via=${decision.via}, kind=${decision.capabilities.requestKind}, webSearch=${decision.capabilities.needsWebSearch}, agent=${decision.capabilities.needsAgentDelegation}, plan=${decision.capabilities.needsPlan})`,
      );
      // Phase 6 observer: the SAME request re-sent right after but landing in
      // the OTHER lane means the first routing decision was wrong. Passive —
      // records evidence only, never changes this run. Rule is pure + tested.
      const routeRecord: RouteRecord = { action: decision.action === "build" ? "build" : "chat", text, at: Date.now() };
      const routingMistake = detectRoutingMistake(lastRouteRef.current, routeRecord);
      if (routingMistake) recordEvidence("routing-mistake", routingMistake, { area: "router" });
      lastRouteRef.current = routeRecord;
      if (decision.action === "build") {
        // Manual single-prompt builds appear in the queue as the RUNNING item
        // (plan-mode planning does not — nothing is built yet). Chat-only
        // messages never reach this branch. The item gets the same server-job
        // link + verdict bookkeeping as queue-driven runs, so a reload recovers
        // its REAL result instead of guessing.
        if (!decision.usePlan && project && !building && !busyLockRef.current && !queueActiveItemRef.current) {
          const manualId = `qm_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
          queueActiveItemRef.current = manualId;
          updateQueue((q) => addRunningItem(q, manualId, text));
          queueLogSinkRef.current = (line) => updateQueue((q) => appendItemLog(q, manualId, line));
          queueServerJobSinkRef.current = (serverJobId) => updateQueue((q) => setItemServerJob(q, manualId, serverJobId));
          try {
            await runBuild(text, false, imgs, 0, true);
          } finally {
            queueLogSinkRef.current = null;
            queueServerJobSinkRef.current = null;
            queueActiveItemRef.current = null;
            const verdict = buildVerdictRef.current;
            updateQueue((q) => afterItemFinished(q, manualId, verdict));
          }
          return;
        }
        await runBuild(text, decision.usePlan, imgs, 0, true);
        return;
      }
      await runChat(text, decision.mode as Exclude<MessageMode, "BUILD">);
    },
    [runBuild, runChat, project, building, updateQueue],
  );

  /** Last routed user message — feeds the routing-mistake observer above. */
  const lastRouteRef = useRef<RouteRecord | null>(null);

  const routeMessageRef = useRef<typeof routeMessage | null>(null);
  useEffect(() => {
    routeMessageRef.current = routeMessage;
  }, [routeMessage]);

  /** Auto-start: messages arriving from the home chat box ALSO pass through the router — “salam” from Home can never start a build. */
  const autoStartedRef = useRef<boolean>(false);
  useEffect(() => {
    if (!project || building || autoStartedRef.current) return;
    const key = `aun.autostart.${project.id}`;
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    sessionStorage.removeItem(key);
    autoStartedRef.current = true;
    try {
      const payload = JSON.parse(raw) as { text?: string; images?: string[] };
      const text = payload.text?.trim();
      if (text) void routeMessageRef.current?.(text, Array.isArray(payload.images) ? payload.images : [], false);
    } catch {
      // malformed payload — ignore and let the user type normally
    }
  }, [project, building]);

  const handleSend = useCallback(async () => {
    // OWNERSHIP CHECK FIRST: while a build (or chat reply) owns the workspace,
    // NOTHING else may run — not even the instant local greeting reply. This
    // was the "BUILD running + LOCAL_CHAT also active" inconsistency: the
    // greeting guard used to run before the busy check.
    if (building || chatting || busyLockRef.current) {
      toast(
        building
          ? "\u23F3 A build is already running — wait for it to finish or press Stop first."
          : "\u23F3 Waiting for the chat reply (max 15s per provider)…",
      );
      return;
    }
    // HARD LOCAL GUARD — fully synchronous, before ANY async call. Greetings
    // can never reach a provider, the build engine, the parser, or the preview
    // — even if the router below ever regressed.
    const normalized = input
      .trim()
      .toLowerCase()
      .replace(/[!,.؟?…\s]+$/gu, "");
    const HARD_GREETINGS = new Set<string>([
      "salam", "salaam", "selam", "سلام",
      "hi", "hello", "hey",
      "thanks", "thank you", "ok", "okay",
      "good morning", "good evening", "how are you",
    ]);
    const activeGoalForGreeting = project ? loadProjectGoal(project.id) : null;
    const hasActiveGoalForGreeting = Boolean(activeGoalForGreeting && !activeGoalForGreeting.closed);
    // Architectural fix (mandated audit): a literal greeting during an active,
    // unclosed project goal must stay attached to the project via the full
    // router/BuildSession-aware path, never the zero-context canned shortcut -
    // "hi"/"thanks"/"ok" mid-build is an acknowledgement of THIS project, not
    // session-one small talk.
    if (
      images.length === 0 &&
      HARD_GREETINGS.has(normalized) &&
      project &&
      !hasActiveGoalForGreeting &&
      !isConversationOwnershipOverride(input)
    ) {
      console.log("LOCAL_CHAT handled locally, provider skipped.");
      const greetingText = input.trim();
      setInput("");
      appendMessage(project.id, { role: "user", content: greetingText });
      // Root-Cause Conversation Pipeline Audit fix: the zero-cost greeting
      // guard used to always speak as if this were message one. Keep the
      // zero-cost/no-provider guarantee, but pick a project-aware reply.
      const hasProject = project.files.length > 0;
      const greetingReply = hasProject
        ? "Hey — good to have you back. Want to keep going on this, or start something new?"
        : "Hey — what would you like to build or change?";
      appendMessage(project.id, {
        role: "assistant",
        content: `Mode: LOCAL_CHAT\n\n${greetingReply}`,
        activity: [
          "→ router: Mode selected: LOCAL_CHAT · reason: greeting detected in submit handler",
          "✓ router: Provider call: no · Build started: no · Preview reload: no",
        ],
      });
      return;
    }
    if (!input.trim() && images.length === 0) return;
    const text = input.trim() || "Build an app from the attached image.";
    const imgs = images;
    setInput("");
    setImages([]);
    await routeMessage(text, imgs, planMode);
  }, [input, images, planMode, building, chatting, routeMessage, project, appendMessage]);

  const approvePlan = useCallback(async () => {
    setPlanMode(false);
    setPendingPlan(false);
    await runBuild("Build exactly the plan you proposed above.", false, []);
  }, [runBuild]);

  /** CT-3 (Phase 3 enforcement): commits a build that was held for exceeding its
   * pre-generation scope, exactly as originally generated — no re-generation. */
  const confirmScopeCommit = useCallback(() => {
    const pending = pendingScopeCommitRef.current;
    if (!pending) return;
    pendingScopeCommitRef.current = null;
    setPendingScopeDrift(null);
    pending.run();
  }, []);

  /** CT-3 (Phase 3 enforcement): discards a held out-of-scope build instead of
   * committing it — nothing was ever written, so there is nothing to roll back. */
  const rejectScopeCommit = useCallback(() => {
    pendingScopeCommitRef.current = null;
    setPendingScopeDrift(null);
    toast.info("Discarded — nothing was committed. Describe a narrower version of the request and I'll try again within scope.");
  }, []);

  const continueBuild = useCallback(async () => {
    setStoppedMidBuild(false);
    await runBuild(
      "Continue the build that was stopped mid-way. Finish everything that was left incomplete — output complete versions of every file that still needs changes.",
      false,
      [],
    );
  }, [runBuild]);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files) return;
    try {
      const urls = await Promise.all([...files].slice(0, 3).map((f) => fileToDataUrl(f)));
      setImages((prev) => [...prev, ...urls].slice(0, 3));
    } catch {
      toast.error("Couldn't read that image");
    }
  }, []);

  const toggleVoice = useCallback(() => {
    if (recording) {
      recognitionRef.current?.stop();
      return;
    }
    const SR = getSpeechRecognition();
    if (!SR) {
      toast.error("Voice input isn't supported in this browser — try Chrome or Edge");
      return;
    }
    const rec = new SR();
    rec.lang = navigator.language?.startsWith("fa") ? "fa-IR" : (navigator.language ?? "en-US");
    rec.interimResults = true;
    rec.continuous = true;
    let base = input;
    rec.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript ?? "";
      }
      setInput((base ? `${base} ` : "") + transcript);
    };
    rec.onend = () => setRecording(false);
    rec.onerror = () => {
      setRecording(false);
      toast.error("Voice input error — check microphone permission");
    };
    recognitionRef.current = rec;
    setRecording(true);
    rec.start();
  }, [recording, input]);

  const handleStop = useCallback(() => {
    // Cancellation propagation (Phase 1): stop everything tied to the build,
    // not just the main request — includes any delegated agent-task
    // generations currently in flight, which previously kept running after
    // the user hit Stop.
    abortRef.current?.abort();
    for (const c of taskAbortsRef.current.values()) c.abort();
    // AUN2 Phase 1 (Section 13, Cancellation Engine): a user-initiated stop
    // is a real terminal outcome for the tracked run — close it out honestly
    // as "stopped" rather than leaving it open forever with no finish record.
    if (project && runtimeRunIdRef.current) {
      void finishRuntimeRun(project.id, runtimeRunIdRef.current, "stopped");
      runtimeRunIdRef.current = null;
    }
  }, [project]);

  const handlePush = useCallback(async () => {
    if (!project || pushing) return;
    const conns = loadConnections();
    if (!conns.githubToken || !conns.githubUser) {
      toast.error("Connect GitHub first in Settings");
      navigate("/settings");
      return;
    }
    const branchInput = window.prompt("Branch to push to (leave as 'main' or type a new branch name):", "main");
    if (branchInput === null) return;
    const branch = branchInput.trim().replace(/[^\w./-]+/g, "-") || "main";
    setPushing(true);
    try {
      // Auto commit message generated from what actually changed since the previous version.
      const vers = project.versions ?? [];
      const prevFiles = vers.length >= 2 ? (vers[vers.length - 2].files ?? null) : null;
      const lastPrompt =
        project.messages.filter((m) => m.role === "user").slice(-1)[0]?.content ?? "update";
      const message = autoCommitMessage(prevFiles, project.files, lastPrompt);
      const url = await pushProject(conns.githubToken, conns.githubUser, project.name, project.files, message, branch);
      toast.success(`Pushed to ${branch}`, {
        action: { label: "Open repo", onClick: () => window.open(url, "_blank") },
        duration: 8000,
      });
    } catch (err) {
      console.error("[github] push failed", err);
      toast.error("Push failed — check your token has the 'repo' scope");
    } finally {
      setPushing(false);
    }
  }, [project, pushing, navigate]);

  const [gisting, setGisting] = useState<boolean>(false);
  const handleGist = useCallback(async () => {
    if (!project || gisting) return;
    const conns = loadConnections();
    if (!conns.githubToken) {
      toast.error("Connect GitHub first in Settings — gists need a token with the 'gist' scope");
      navigate("/settings");
      return;
    }
    setGisting(true);
    try {
      const url = await createGist(conns.githubToken, `${project.name} — built with AUN Deep Mind`, project.files, true);
      await navigator.clipboard.writeText(url).catch(() => undefined);
      toast.success("Gist created — link copied", {
        action: { label: "Open gist", onClick: () => window.open(url, "_blank") },
        duration: 8000,
      });
    } catch (err) {
      console.error("[gist] failed", err);
      toast.error((err as Error).message);
    } finally {
      setGisting(false);
    }
  }, [project, gisting, navigate]);

  const handlePublish = useCallback(async () => {
    if (!project || publishing) return;
    // When the user's own companion server is connected, offer real self-hosting.
    if (serverConfigured()) {
      const toServer = window.confirm(
        "Publish to YOUR OWN server (OK) or free GitHub Pages (Cancel)?",
      );
      if (toServer) {
        setPublishing(true);
        try {
          const lastCp = checkpointsRef.current?.checkpoints[checkpointsRef.current.checkpoints.length - 1];
          const url = await deployTo(project.id, "own-server", project.name, project.files, lastCp?.seq ?? null);
          await navigator.clipboard.writeText(url).catch(() => undefined);
          toast.success("Published to your server — link copied", {
            action: { label: "Open link", onClick: () => window.open(url, "_blank") },
            duration: 12000,
          });
          recordDecision(project.id, "deploy", `Deployed to your own server`, `Published from checkpoint #${lastCp?.seq ?? "unknown"}.`);
          // Phase 6 Sections 5-21 migration (Deployment History): dual-write a
          // real "deployment" category unified record — the first real store
          // this category has ever had.
          recordUnifiedMemory(project.id, "deployment", `Deployed to your own server — ${url}`, "deployTargets.deployTo", 0.9);
          recordProcedure(project.id, "deploy", `Deploy via deployTo(project.id, "own-server", name, files, checkpointSeq) then verify the returned URL.`, "deployTargets.deployTo");
        } catch (err) {
          console.error("[publish:server] failed", err);
          toast.error((err as Error).message);
          // Multi-destination Deployment safety net: a broken deploy auto-rolls
          // back to the last known-good deployed version on this SAME target,
          // instead of leaving the live site in a failed/partial state.
          const good = lastGoodDeploy(project.id, "own-server");
          if (good) {
            try {
              await rollbackDeploy(project.id, "own-server", project.name, project.files, good.checkpointSeq);
              toast.info("Auto-rolled back to the last working deploy on your server.");
            } catch {
              // rollback attempt itself failed — the failure above is already reported honestly
            }
          }
        } finally {
          setPublishing(false);
        }
        return;
      }
    }
    const conns = loadConnections();
    if (!conns.githubToken || !conns.githubUser) {
      toast.error("Connect GitHub first in Settings — publishing uses free GitHub Pages");
      navigate("/settings");
      return;
    }
    setPublishing(true);
    try {
      const ghLastCp = checkpointsRef.current?.checkpoints[checkpointsRef.current.checkpoints.length - 1];
      const url = await deployTo(project.id, "github-pages", project.name, project.files, ghLastCp?.seq ?? null);
      await navigator.clipboard.writeText(url).catch(() => undefined);
      toast.success("Published! Link copied — first publish takes ~1 min to go live", {
        action: { label: "Open link", onClick: () => window.open(url, "_blank") },
        duration: 12000,
      });
      recordDecision(project.id, "deploy", `Deployed to GitHub Pages`, `Published from checkpoint #${ghLastCp?.seq ?? "unknown"}.`);
      // Phase 6 Sections 5-21 migration (Deployment History): the GitHub
      // Pages branch previously lacked this dual-write — closed this pass.
      recordUnifiedMemory(project.id, "deployment", `Deployed to GitHub Pages — ${url}`, "deployTargets.deployTo", 0.9);
      recordProcedure(project.id, "deploy", `Deploy via deployTo(project.id, "github-pages", name, files, checkpointSeq) then verify the returned URL.`, "deployTargets.deployTo");
    } catch (err) {
      console.error("[publish] failed", err);
      toast.error("Publish failed — try again in a moment");
      const good = lastGoodDeploy(project.id, "github-pages");
      if (good) {
        try {
          await rollbackDeploy(project.id, "github-pages", project.name, project.files, good.checkpointSeq);
          toast.info("Auto-rolled back to the last working GitHub Pages deploy.");
        } catch {
          // rollback attempt itself failed — the failure above is already reported honestly
        }
      }
    } finally {
      setPublishing(false);
    }
  }, [project, publishing, html, navigate]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(selectedFile?.content ?? html);
      setCopied(true);
      toast.success(`${selectedFile?.path ?? "Code"} copied to clipboard`);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not copy — select the code manually");
    }
  }, [selectedFile, html]);

  const handleDownloadZip = useCallback(async () => {
    if (!project) return;
    try {
      await exportProjectZip(project.name, project.files);
      toast.success("ZIP downloaded");
    } catch (err) {
      console.error("[zip] export failed", err);
      toast.error("ZIP export failed");
    }
  }, [project]);

  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-10 text-center">
        <p className="text-muted-foreground">This project does not exist (it may have been deleted).</p>
        <Button variant="outline" onClick={() => navigate("/")}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Home
        </Button>
      </div>
    );
  }

  const versions = project.versions ?? [];
  const consoleErrorCount = consoleLogs.filter((l) => l.level === "error").length;

  const nodeCapable = isNodeProject(files);
  const toggleNodeSandbox = async () => {
    if (nodeStatus) {
      nodeStopRef.current?.();
      nodeStopRef.current = null;
      setNodeStatus(null);
      setNodeLogs("");
      return;
    }
    const avail = sandboxAvailability();
    if (!avail.ok) {
      toast.error(avail.reason ?? "Node sandbox unavailable in this browser/host", { duration: 10000 });
      return;
    }
    setNodeLogs("");
    setNodeStatus({ phase: "booting" });
    nodeStopRef.current = await runNodeSandbox(
      files,
      (status) => setNodeStatus(status),
      (line) => setNodeLogs((prev) => (prev + line).slice(-8000)),
    );
  };

  const previewToolbar = (
    <div className="flex items-center justify-between border-b border-border bg-card/60 px-3 py-2">
      <div className="flex items-center gap-1">
        {(
          [
            { key: "phone" as const, icon: Smartphone },
            { key: "tablet" as const, icon: Tablet },
            { key: "desktop" as const, icon: Monitor },
          ] satisfies { key: Viewport; icon: typeof Smartphone }[]
        ).map(({ key, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setViewport(key)}
            className={cn(
              "rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-foreground",
              viewport === key && "bg-primary/15 text-primary",
            )}
            aria-label={`${key} viewport`}
          >
            <Icon className="h-4 w-4" />
          </button>
        ))}
        <button
          onClick={() => setLandscape((l) => !l)}
          disabled={viewport === "desktop"}
          className={cn(
            "rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30",
            landscape && viewport !== "desktop" && "bg-accent/15 text-accent",
          )}
          aria-label="Rotate device"
        >
          <RotateCw className="h-4 w-4" />
        </button>
      </div>
      <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {building && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
        {building ? "Building…" : "Live Preview"}
      </span>
      <div className="flex items-center gap-1">
        {previewErrorCount > 0 && !building && (
          <button
            onClick={() => selfDebugRef.current?.(files, 1)}
            className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-rose-300 transition-colors hover:bg-rose-500/20"
            aria-label="Fix runtime errors"
          >
            <Wrench className="h-3 w-3" /> Fix {previewErrorCount} error{previewErrorCount > 1 ? "s" : ""}
          </button>
        )}
        <button
          onClick={() => setShowConsole((s) => !s)}
          className={cn(
            "relative rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-foreground",
            showConsole && "bg-primary/15 text-primary",
          )}
          aria-label="Toggle console"
        >
          <Terminal className="h-4 w-4" />
          {consoleErrorCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-500 px-0.5 text-[8px] font-bold text-white">
              {consoleErrorCount}
            </span>
          )}
        </button>
        <button
          onClick={() => {
            setConsoleLogs([]);
            setPreviewKey((k) => k + 1);
          }}
          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-foreground"
          aria-label="Refresh preview"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
        {nodeCapable && (
          <button
            onClick={() => void toggleNodeSandbox()}
            className={cn(
              "rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors",
              nodeStatus
                ? "bg-accent/20 text-accent"
                : "text-muted-foreground hover:text-foreground",
            )}
            aria-label="Toggle Node sandbox"
          >
            Node
          </button>
        )}
        <button
          onClick={() => setFullscreen((f) => !f)}
          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-foreground"
          aria-label="Toggle fullscreen"
        >
          {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );

  const isDevice = viewport !== "desktop";
  const dims = isDevice ? DEVICE_DIMS[viewport] : null;
  const frameW = dims ? (landscape ? dims.h : dims.w) : null;
  const frameH = dims ? (landscape ? dims.w : dims.h) : null;

  const nodeSandboxPanel = nodeStatus && (
    <div className="flex h-full w-full flex-col bg-[#05060d]">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-1.5 text-[11px] text-muted-foreground">
        {nodeStatus.phase !== "ready" && nodeStatus.phase !== "error" && <Loader2 className="h-3 w-3 animate-spin text-accent" />}
        <span className="font-semibold uppercase tracking-wider">
          Node sandbox · {nodeStatus.phase === "booting" ? "Booting Node.js…" : nodeStatus.phase === "installing" ? "npm install…" : nodeStatus.phase === "starting" ? "Starting dev server…" : nodeStatus.phase === "ready" ? "Running" : "Error"}
        </span>
      </div>
      {nodeStatus.phase === "ready" ? (
        <iframe title="Node sandbox" src={nodeStatus.url} className="h-full w-full border-0 bg-white" />
      ) : (
        <div className="flex-1 overflow-y-auto p-3 font-mono text-[10.5px] leading-relaxed text-foreground/70">
          {nodeStatus.phase === "error" && <div className="mb-2 text-rose-400">{nodeStatus.message}</div>}
          <pre className="whitespace-pre-wrap break-all">{nodeLogs || "…"}</pre>
        </div>
      )}
    </div>
  );

  const iframeEl = nodeSandboxPanel ?? (
    <iframe
      ref={iframeRef}
      key={building ? "stream" : previewKey}
      title="App preview"
      srcDoc={previewDoc || liveHtml}
      sandbox="allow-scripts allow-modals allow-forms allow-same-origin allow-popups"
      className={cn("border-0", building ? "bg-[#0a0b14]" : "bg-white", isDevice ? "h-full w-full rounded-[1.4rem]" : "h-full")}
      style={isDevice ? undefined : { width: VIEWPORT_WIDTHS[viewport], maxWidth: "100%" }}
    />
  );

  const consolePanel = showConsole && (
    <div className="flex h-44 shrink-0 flex-col border-t border-border bg-[#04050b]">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-1.5">
        <Terminal className="h-3.5 w-3.5 text-primary" />
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          Console · {consoleLogs.length}
        </span>
        <button
          onClick={() => setConsoleLogs([])}
          className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:text-rose-400"
        >
          <Trash2 className="h-3 w-3" /> Clear
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-1.5 font-mono text-[10.5px] leading-relaxed">
        {consoleLogs.length === 0 ? (
          <div className="py-4 text-center text-muted-foreground/60">
            No logs yet — console.log output from your app appears here.
          </div>
        ) : (
          consoleLogs.map((entry, i) => (
            <div
              key={i}
              className={cn(
                "whitespace-pre-wrap break-all border-b border-border/20 py-0.5",
                entry.level === "error" && "text-rose-400",
                entry.level === "warn" && "text-amber-400",
                entry.level === "info" && "text-cyan-300",
                entry.level === "log" && "text-foreground/70",
              )}
            >
              <span className="mr-1.5 select-none opacity-40">
                {new Date(entry.time).toLocaleTimeString(undefined, { hour12: false })}
              </span>
              {entry.message}
            </div>
          ))
        )}
      </div>
    </div>
  );

  const previewFrame = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#05060d]">
        {isDevice ? (
          <div
            className={cn(
              "relative flex flex-col overflow-hidden border-[6px] border-[#1a1d2e] bg-[#1a1d2e] shadow-[0_0_60px_rgba(34,211,238,0.08),0_20px_60px_rgba(0,0,0,0.6)]",
              viewport === "phone" ? "rounded-[2rem]" : "rounded-[1.6rem]",
            )}
            style={{
              width: frameW ?? undefined,
              height: frameH ?? undefined,
              maxWidth: "95%",
              maxHeight: "95%",
              aspectRatio: frameW && frameH ? `${frameW} / ${frameH}` : undefined,
            }}
          >
            {iframeEl}
            {viewport === "phone" && !landscape && (
              <div className="pointer-events-none absolute left-1/2 top-1.5 h-4 w-24 -translate-x-1/2 rounded-full bg-[#1a1d2e]" />
            )}
            <div className="pointer-events-none absolute bottom-1 left-1/2 h-1 w-20 -translate-x-1/2 rounded-full bg-white/25" />
          </div>
        ) : (
          iframeEl
        )}
        {smokeHtml && (
          <iframe
            title="Self-test"
            srcDoc={smokeHtml}
            sandbox="allow-scripts"
            className="pointer-events-none absolute h-px w-px opacity-0"
            aria-hidden
          />
        )}
        {whiteScreen && !building && lastGoodRef.current && (
          <div className="absolute inset-x-0 bottom-3 z-10 mx-auto flex w-fit items-center gap-2 rounded-xl border border-rose-500/40 bg-[#0b0d17]/95 px-3 py-2 shadow-lg">
            <span className="text-[12px] text-rose-300">Preview rendered nothing — the AI is self-healing…</span>
            <button
              onClick={() => {
                setPreviewDoc(lastGoodRef.current);
                currentDocRef.current = lastGoodRef.current;
                setWhiteScreen(false);
                setPreviewKey((k) => k + 1);
                toast.success("Restored last working preview — the fix will apply when ready");
              }}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11.5px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20"
            >
              Show last working version
            </button>
          </div>
        )}
        {lastFailure && !building && (
          <div className="absolute inset-x-3 top-3 z-10 rounded-xl border border-amber-500/40 bg-[#0b0d17]/95 px-3 py-2 shadow-lg">
            <div className="text-[12px] font-semibold text-amber-300">⚠️ Preview unchanged — the last build produced no code.</div>
            <div className="mt-0.5 text-[11.5px] text-muted-foreground">Why: {lastFailure.reason}</div>
            <div className="mt-0.5 text-[11.5px] text-muted-foreground">Next action: use the buttons in the chat — Retry, Force next provider, or Simplify prompt & retry.</div>
          </div>
        )}
        {building && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden">
            <div className="h-full w-1/3 animate-[slide_1.2s_linear_infinite] bg-gradient-to-r from-transparent via-cyan-400 to-transparent" />
            <style>{`@keyframes slide { from { transform: translateX(-100%);} to { transform: translateX(400%);} }`}</style>
          </div>
        )}
      </div>
      {consolePanel}
    </div>
  );

  const historyPanel = (
    <div className="flex-1 overflow-y-auto p-3">
      {versions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/40 p-4 text-[13px] text-muted-foreground">
          No versions yet — every AI build creates a snapshot here.
        </div>
      ) : (
        <div className="space-y-2">
          {[...versions].reverse().map((version, idx) => {
            const isCurrent = idx === 0;
            const isOpen = diffVersionId === version.id;
            const prev = versions[versions.length - 2 - idx];
            return (
              <div key={version.id} className="rounded-xl border border-border bg-card/60">
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <div
                    className={cn(
                      "h-2 w-2 shrink-0 rounded-full",
                      isCurrent ? "bg-gradient-to-r from-cyan-400 to-violet-500" : "bg-muted-foreground/40",
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium">{version.label}</div>
                    <div className="text-[10.5px] text-muted-foreground">
                      {timeLabel(version.createdAt)}
                      {isCurrent && <span className="ml-1.5 text-primary">· current</span>}
                    </div>
                  </div>
                  {prev && (
                    <button
                      onClick={() => setDiffVersionId(isOpen ? null : version.id)}
                      className={cn(
                        "rounded-lg border border-border px-2 py-1 text-[10.5px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary",
                        isOpen && "border-primary/40 text-primary",
                      )}
                    >
                      Diff
                    </button>
                  )}
                  {!isCurrent && (
                    <button
                      onClick={() => {
                        restoreVersion(project.id, version.id);
                        setPreviewKey((k) => k + 1);
                        toast.success("Version restored");
                      }}
                      className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[10.5px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                    >
                      <RotateCcw className="h-3 w-3" /> Restore
                    </button>
                  )}
                </div>
                {isOpen && prev && (
                  <DiffView
                    oldText={prev.html || bundleFiles(prev.files ?? [])}
                    newText={version.html || bundleFiles(version.files ?? [])}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-full flex-col md:h-screen">
      {/* Rork-style top bar: name left · view switcher centered · actions right */}
      <header className="relative flex items-center gap-2 border-b border-border bg-[#0a0b12] px-3 py-2">
        {/* Left: back + project name */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <button
            onClick={() => navigate("/")}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label="Back to home"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <input
            value={project.name}
            onChange={(e) => updateProject(project.id, { name: e.target.value })}
            className="min-w-0 max-w-[240px] flex-1 bg-transparent text-[14px] font-bold outline-none placeholder:text-muted-foreground"
            placeholder="Project name"
          />
          <button
            onClick={() => navigate("/settings")}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label="Project settings"
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
          <span
            className={cn(
              "hidden h-2 w-2 shrink-0 rounded-full sm:block",
              building ? "animate-pulse bg-amber-400" : "bg-emerald-400",
            )}
            title={building ? "Deep Mind is building…" : "AI online"}
          />
        </div>

        {/* Center: chat-panel toggle + icon-only view cluster (Rork style) */}
        <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5">
          <button
            onClick={() => setFullscreen((f) => !f)}
            className={cn(
              "hidden rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:block",
              fullscreen && "text-foreground",
            )}
            aria-label={fullscreen ? "Show chat panel" : "Hide chat panel"}
            title={fullscreen ? "Show chat panel" : "Hide chat panel"}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-0.5 rounded-xl border border-border bg-card/80 p-0.5">
            {(
              [
                { key: "preview" as const, icon: Globe, label: "Preview" },
                { key: "code" as const, icon: FileCode2, label: "Code" },
                { key: "history" as const, icon: History, label: "History" },
              ] satisfies { key: MainTab; icon: typeof Globe; label: string }[]
            ).map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                onClick={() => setMainTab(key)}
                className={cn(
                  "relative flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-muted-foreground transition-colors hover:text-foreground",
                  mainTab === key && "bg-secondary text-foreground shadow-sm",
                )}
                aria-label={`Show ${label}`}
                title={label}
              >
                <Icon className="h-4 w-4" />
                {key === "history" && versions.length > 0 && (
                  <span className="rounded bg-primary/15 px-1 text-[9px] font-bold text-primary">{versions.length}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Right: avatar · invite · Publish · projects grid · bell · more (Rork style) */}
        <div className="flex flex-1 items-center justify-end gap-1">
          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-violet-600 text-[12px] font-bold text-white"
            title="AUN Deep Mind — you"
          >
            {(project.name.trim().charAt(0) || "A").toUpperCase()}
          </div>
          <button
            onClick={() => navigate("/agents")}
            className="hidden rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:block"
            aria-label="AI team"
            title="AI team (agents)"
          >
            <UserPlus className="h-4 w-4" />
          </button>
          <button
            onClick={() => void handlePublish()}
            disabled={publishing}
            className="ml-0.5 flex items-center gap-1.5 rounded-full bg-foreground px-4 py-1.5 text-[12.5px] font-semibold text-background transition-transform hover:scale-[1.03] active:scale-[0.97] disabled:opacity-50"
          >
            {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Publish
            <span
              className={cn("h-1.5 w-1.5 rounded-full", project.files.length > 0 ? "bg-emerald-500" : "bg-zinc-400")}
              title={project.files.length > 0 ? "Ready to publish" : "No generated files yet"}
            />
          </button>
          <button
            onClick={() => navigate("/")}
            className="hidden rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:block"
            aria-label="All projects"
            title="All projects"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="relative hidden rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:block"
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {lastFailure && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-rose-500" />}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuLabel>Status</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <div className="space-y-1 px-2 py-1.5 text-[12px] leading-relaxed text-muted-foreground">
                <div>{building ? "⚡ Build running…" : chatting ? "💬 Chat reply in progress…" : "✓ Idle — ready"}</div>
                <div>
                  {lastFailure ? `✗ Last build failed: ${lastFailure.reason.slice(0, 120)}` : "✓ No pending failure"}
                </div>
                <div>
                  📁 {project.files.length} file(s) · 🕒 {versions.length} version(s) saved
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setShowRuntimeTrace(true)}>Runtime trace…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Dialog open={showRuntimeTrace} onOpenChange={setShowRuntimeTrace}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Runtime trace</DialogTitle>
              </DialogHeader>
              {/* AUN2 Phase 1 (Section 20 — Runtime Observability): the first real
                  in-app surface for getRecentRuntimeRuns/formatRuntimeRun — shows the
                  ten-stage journey of the most recent tracked runs on this project,
                  for debugging and audit, exactly as recorded (no re-derivation). */}
              <div className="max-h-[60vh] space-y-4 overflow-y-auto text-[12px]">
                {getRecentRuntimeRuns(project.id, 5).length === 0 ? (
                  <div className="text-muted-foreground">No tracked runs yet for this project.</div>
                ) : (
                  getRecentRuntimeRuns(project.id, 5).map((run) => (
                    <pre key={run.id} className="whitespace-pre-wrap rounded-md bg-secondary/50 p-3 font-mono leading-relaxed">
                      {formatRuntimeRun(run)}
                    </pre>
                  ))
                )}
              </div>
            </DialogContent>
          </Dialog>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                aria-label="More actions"
                title="More actions"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Export & share</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void handleDownloadZip()}>
                <Download className="mr-2 h-4 w-4" /> Download ZIP
              </DropdownMenuItem>
              <DropdownMenuItem disabled={pushing} onClick={() => void handlePush()}>
                {pushing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Github className="mr-2 h-4 w-4" />} Push
                to GitHub
              </DropdownMenuItem>
              <DropdownMenuItem disabled={gisting} onClick={() => void handleGist()}>
                {gisting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Copy className="mr-2 h-4 w-4" />} Share
                as Gist
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {fullscreen ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {previewToolbar}
          {previewFrame}
        </div>
      ) : (
        <ResizablePanelGroup direction="horizontal" className="min-h-0 flex-1">
          {/* Chat panel */}
          <ResizablePanel defaultSize={27} minSize={18} className="flex flex-col">
            <div className="flex items-center gap-2 border-b border-border bg-card/60 px-3 py-2.5">
              <Sparkles className={cn("h-4 w-4 text-accent", building && "animate-pulse")} />
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Deep Mind Chat
              </span>
              <span className="ml-auto rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-primary">
                Claude Sonnet 5
              </span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <QueuePanel
              queue={queue}
              onUpdate={updateQueue}
              onSkipCurrent={skipCurrentQueueItem}
              building={building}
            />
            <MemoryPanel
              memory={projectMemory}
              onMutate={mutateMemory}
              onAiSummarize={() => void handleMemoryAiSummarize()}
              aiBusy={memAiBusy}
              busy={building || chatting}
            />
            <CheckpointPanel
              store={checkpointStore}
              currentFiles={files}
              busy={building || chatting}
              onRollback={handleRollbackCheckpoint}
              onRestoreFile={handleRestoreFileFromCheckpoint}
              onToggleStable={handleToggleStable}
            />
            <TimelinePanel
              timeline={project ? loadTimeline(project.id) : null}
              checkpointStore={checkpointStore}
            />
            <TaskBoardPanel
              graph={taskGraph}
              planning={taskPlanning}
              busy={building || chatting}
              onPlan={(req) => void handlePlanTasks(req)}
              onStart={handleTaskStart}
              onPause={handleTaskPause}
              onRetry={(tid) => mutateTaskGraph((g) => retryTask(g, tid))}
              onApprove={(tid) => mutateTaskGraph((g) => approveMerge(g, tid))}
              onReject={(tid) => mutateTaskGraph((g) => rejectMerge(g, tid))}
              onClear={() => {
                clearTaskGraph(project.id);
                taskGraphRef.current = null;
                setTaskTick((t) => t + 1);
              }}
            />
            <EvolutionPanel
              projectId={project.id}
              busy={building || chatting}
              onStateChanged={() => setEvolutionTick((t) => t + 1)}
            />
            <div className="space-y-3 p-3">
              {project.messages.length === 0 && !building && (
                <div className="rounded-xl border border-dashed border-border bg-card/40 p-4 text-[13px] leading-relaxed text-muted-foreground">
                  Describe the app you want — "a pomodoro timer", "a memory card game", "a multi-page recipe
                  book" — and watch it get built live.
                </div>
              )}
              {project.messages.map((message) => (
                <div
                  key={message.id}
                  className={cn(
                    "max-w-[92%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed",
                    message.role === "user"
                      ? "ml-auto bg-gradient-to-br from-cyan-500/20 to-violet-500/20 text-foreground"
                      : "border border-border bg-card text-foreground/90",
                  )}
                >
                  {message.content}
                  {message.activity && message.activity.length > 0 && (
                    <details className="mt-2 whitespace-normal rounded-lg border border-border/60 bg-background/50 px-2 py-1.5">
                      <summary className="cursor-pointer select-none text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
                        ⚙️ Activity log · {message.activity.length} steps
                      </summary>
                      <div className="mt-1.5 space-y-0.5 font-mono text-[10.5px] leading-relaxed">
                        {message.activity.map((line, i) => (
                          <div
                            key={i}
                            className={cn(
                              "break-all",
                              line.startsWith("✗") ? "text-rose-400" : line.startsWith("✓") ? "text-emerald-400" : "text-muted-foreground",
                            )}
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              ))}
              {stoppedMidBuild && !building && (
                <button
                  onClick={() => void continueBuild()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-[13px] font-semibold text-accent transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  <RefreshCw className="h-4 w-4" /> Continue build
                </button>
              )}
              {lastFailure && !building && (
                <div className="max-w-[92%] rounded-2xl border border-rose-500/25 bg-rose-500/5 px-3.5 py-3">
                  <div className="text-[12px] font-semibold text-rose-300">Recovery options for the failed build:</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        const f = lastFailure;
                        setLastFailure(null);
                        void runBuildRef.current?.(f.prompt, false, f.images);
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-[12px] font-semibold text-cyan-300 transition-transform hover:scale-[1.02] active:scale-[0.98]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Retry same provider
                    </button>
                    {fallbackChain().length > 1 && (
                      <button
                        onClick={() => {
                          const f = lastFailure;
                          setLastFailure(null);
                          forcedOffsetRef.current = 1;
                          void runBuildRef.current?.(f.prompt, false, f.images);
                        }}
                        className="flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-[12px] font-semibold text-violet-300 transition-transform hover:scale-[1.02] active:scale-[0.98]"
                      >
                        <Zap className="h-3.5 w-3.5" /> Force next provider
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const f = lastFailure;
                        setLastFailure(null);
                        void runBuildRef.current?.(
                          `Build the SIMPLEST possible version of this request: ${f.prompt}\n\nHard rules: output exactly ONE \`\`\`file:index.html fence, plain HTML+CSS+JS in that single file, NO external libraries or CDN scripts, under 150 lines total.`,
                          false,
                          [],
                        );
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[12px] font-semibold text-amber-300 transition-transform hover:scale-[1.02] active:scale-[0.98]"
                    >
                      <Scissors className="h-3.5 w-3.5" /> Simplify prompt & retry
                    </button>
                    <button
                      onClick={() => setLastFailure(null)}
                      className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" /> Cancel
                    </button>
                  </div>
                  {fallbackChain().length === 1 && (
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      Only 1 provider is configured (Rork Cloud — uses your Rork credits) — add a free Groq/Gemini/Mistral key in Settings for zero-cost builds, automatic fallback and “Force next provider”.
                    </div>
                  )}
                </div>
              )}
              {interruptedJob && !building && (
                <div className="max-w-[92%] rounded-2xl border border-amber-400/30 bg-amber-400/5 px-3.5 py-3">
                  <div className="text-[12.5px] text-amber-300">
                    {interruptedJob.live
                      ? `🟢 Job ${interruptedJob.job.id} is running LIVE in another tab — progress below updates automatically. It will never be restarted from here.`
                      : `⚠️ Job ${interruptedJob.job.id} was interrupted — the tab closed mid-build, so the AI stream stopped. Reconnect resumes from the last checkpoint: completed files are kept and only the rest is requested (never a restart from zero).`}
                  </div>
                  <div className="mt-1 truncate text-[11.5px] text-muted-foreground">“{interruptedJob.job.prompt}”</div>
                  <div className="mt-1.5 text-[11px] text-muted-foreground">
                    Step: {interruptedJob.job.step || "—"} · Provider: {interruptedJob.job.provider || "none yet"} ·{" "}
                    {interruptedJob.job.fileCount} complete file(s) checkpointed · {(interruptedJob.job.streamText.length / 1000).toFixed(1)}k chars
                    streamed · {interruptedJob.job.retries} failed attempt(s)
                  </div>
                  {!interruptedJob.live && (
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={resumeInterruptedJob}
                        className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[12px] font-semibold text-amber-300 transition-transform hover:scale-[1.02] active:scale-[0.98]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {interruptedJob.recovered.length > 0
                          ? `Reconnect & resume (keeps ${interruptedJob.recovered.length} recovered file(s))`
                          : "Reconnect & resume"}
                      </button>
                      <button
                        onClick={() => {
                          clearJob(interruptedJob.job.projectId);
                          setInterruptedJob(null);
                        }}
                        className="rounded-xl border border-border px-3 py-1.5 text-[12px] text-muted-foreground hover:text-foreground"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              )}
              {pendingPlan && !building && (
                <button
                  onClick={() => void approvePlan()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-primary/40 bg-gradient-to-r from-cyan-500/15 to-violet-500/15 px-4 py-3 text-[13.5px] font-semibold text-primary transition-transform hover:scale-[1.02] active:scale-[0.98]"
                >
                  <Rocket className="h-4 w-4" /> Approve plan & start build
                </button>
              )}
              {pendingScopeDrift && !building && (
                <div className="flex w-full flex-col gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-[12.5px] text-amber-200">
                  <span>
                    ⚠️ Held for confirmation: planned ~{pendingScopeDrift.plannedScopeSize} file(s), this build touches {pendingScopeDrift.actualCount} — nothing committed yet.
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={confirmScopeCommit}
                      className="flex-1 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-[12.5px] font-semibold text-amber-100 hover:bg-amber-500/30"
                    >
                      Commit anyway
                    </button>
                    <button
                      onClick={rejectScopeCommit}
                      className="flex-1 rounded-xl border border-border px-3 py-1.5 text-[12.5px] text-muted-foreground hover:text-foreground"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}
              {chatting && (
                <div className="max-w-[92%] rounded-2xl border border-cyan-500/25 bg-card px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-[12.5px] text-cyan-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span className="flex-1 truncate">
                      {streamText.length === 0
                        ? `Mode: ${chatModeLabel} — asking the AI (15s timeout, no build started)…`
                        : `Mode: ${chatModeLabel} — replying… ${streamText.length.toLocaleString()} chars`}
                    </span>
                  </div>
                  {streamText && (
                    <div className="mt-2 max-h-24 overflow-hidden text-[11.5px] leading-relaxed text-muted-foreground">
                      {streamText.slice(-500)}
                    </div>
                  )}
                </div>
              )}
              {building && (
                <div className="max-w-[92%] rounded-2xl border border-accent/30 bg-card px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-[12.5px] text-accent">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span className="flex-1 truncate">
                      {streamText.length === 0
                        ? buildElapsed < 3
                          ? "Connecting to AI…"
                          : buildElapsed < 20
                            ? `Thinking… planning the app (${buildElapsed}s)`
                            : `Still thinking… (${buildElapsed}s — big requests can take a minute)`
                        : liveWriting.current
                          ? `Writing ${liveWriting.current} — file ${liveWriting.count}, ${streamText.length.toLocaleString()} chars`
                          : `Writing response… ${streamText.length.toLocaleString()} chars`}
                    </span>
                    <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">{buildElapsed}s</span>
                  </div>
                  {streamText.length === 0 && buildElapsed >= 3 && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
                      Connected — waiting for the first token from the model. If nothing arrives in 90s it will retry automatically.
                    </div>
                  )}
                  {buildTasks.length > 0 && (
                    <div className="mt-2 space-y-1 rounded-xl border border-border/60 bg-background/40 p-2">
                      {buildTasks.map((task, i) => (
                        <div key={i} className="flex items-center gap-2 text-[11.5px]">
                          <span
                            className={cn(
                              "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                              task.done
                                ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-400"
                                : buildTasks.findIndex((t) => !t.done) === i
                                  ? "animate-pulse border-cyan-400/60 text-cyan-400"
                                  : "border-border text-transparent",
                            )}
                          >
                            {task.done ? <Check className="h-2.5 w-2.5" /> : null}
                          </span>
                          <span className={cn(task.done ? "text-muted-foreground line-through decoration-muted-foreground/40" : "text-foreground/85")}>
                            {task.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {teamMembers.length > 0 && (
                    <div className="mt-2 space-y-1 rounded-xl border border-violet-500/25 bg-violet-500/5 p-2">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-violet-300">
                        <Users2 className="h-3 w-3" /> Subagent team
                      </div>
                      {[...teamMembers]
                        .sort((a, b) => a.role.localeCompare(b.role))
                        .map((member) => (
                          <div key={member.role} className="flex items-center gap-1.5 text-[11px]">
                            <span
                              className={cn(
                                "h-1.5 w-1.5 shrink-0 rounded-full",
                                member.status === "working" && "animate-pulse bg-cyan-400",
                                member.status === "done" && "bg-emerald-400",
                                member.status === "error" && "bg-rose-400",
                              )}
                            />
                            <span className="font-semibold capitalize text-foreground/85">{member.role}</span>
                            <span className="truncate text-muted-foreground">{member.detail}</span>
                          </div>
                        ))}
                    </div>
                  )}
                  {agentEvents.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {agentEvents.slice(-8).map((event, i) => (
                        <div key={i} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <Wrench
                            className={cn(
                              "h-3 w-3",
                              event.type === "tool_start" && "animate-pulse text-primary",
                              event.type === "tool_end" && "text-emerald-400",
                              event.type === "tool_error" && "text-rose-400",
                            )}
                          />
                          <span className="font-mono">{event.tool}</span>
                          <span className="truncate opacity-70">{event.detail}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {streamText && (
                    <div className="mt-2 max-h-24 overflow-hidden font-mono text-[10.5px] leading-relaxed text-muted-foreground/70 [mask-image:linear-gradient(to_bottom,transparent,black_30%)]">
                      {streamText.slice(-600)}
                    </div>
                  )}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
            </div>
            <div className="shrink-0 border-t border-border p-3">
              {images.length > 0 && (
                <div className="mb-2 flex gap-2">
                  {images.map((img, i) => (
                    <div key={i} className="relative">
                      <img src={img} alt="attachment" className="h-14 w-14 rounded-lg border border-border object-cover" />
                      <button
                        onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                        className="absolute -right-1.5 -top-1.5 rounded-full border border-border bg-background p-0.5 text-muted-foreground hover:text-destructive"
                        aria-label="Remove image"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="mb-2 flex items-center gap-1.5">
                <button
                  onClick={() => setPlanMode((p) => !p)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-medium transition-colors",
                    planMode
                      ? "border-accent/50 bg-accent/15 text-accent"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  <ClipboardList className="h-3 w-3" /> Plan mode
                </button>
                <button
                  onClick={() => {
                    const next = !teamEnabled;
                    setTeamEnabled(next);
                    saveTeamSettings({ ...loadTeamSettings(), enabled: next });
                    toast.success(next ? "Subagent team on — big builds use Researcher/Designer/Reviewer" : "Subagent team off");
                  }}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-medium transition-colors",
                    teamEnabled
                      ? "border-violet-500/50 bg-violet-500/15 text-violet-300"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Users2 className="h-3 w-3" /> Team
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={building}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                >
                  <ImagePlus className="h-3 w-3" /> Image
                </button>
                <button
                  onClick={toggleVoice}
                  disabled={building}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-medium transition-colors disabled:opacity-50",
                    recording
                      ? "animate-pulse border-rose-500/50 bg-rose-500/15 text-rose-400"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Mic className="h-3 w-3" /> {recording ? "Listening…" : "Voice"}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>
              <div className="flex items-end gap-2 rounded-2xl border border-input bg-card px-3 py-2 focus-within:border-primary/50">
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  rows={2}
                  placeholder={building ? "Building…" : planMode ? "Describe the idea — I'll plan it first…" : "Describe your app idea…"}
                  disabled={building}
                  className="max-h-32 flex-1 resize-none bg-transparent text-[13.5px] outline-none placeholder:text-muted-foreground disabled:opacity-50"
                />
                {building ? (
                  <button
                    onClick={handleStop}
                    className="rounded-xl border border-destructive/40 bg-destructive/15 p-2 text-destructive transition-transform hover:scale-105 active:scale-95"
                    aria-label="Stop build"
                  >
                    <Square className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    onClick={() => void handleSend()}
                    disabled={!input.trim() && images.length === 0}
                    className="rounded-xl bg-gradient-to-br from-cyan-400 to-violet-500 p-2 text-background transition-transform hover:scale-105 active:scale-95 disabled:opacity-30"
                    aria-label="Send message"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </ResizablePanel>

          <ResizableHandle withHandle />

          {/* Main panel — content follows the top-bar view switcher, like Rork */}
          <ResizablePanel defaultSize={73} minSize={40} className="flex flex-col">
            {mainTab === "preview" && (
              <>
                {previewToolbar}
                {previewFrame}
              </>
            )}
            {mainTab === "code" && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex flex-wrap items-center gap-1 border-b border-border bg-card/40 px-2 py-1.5">
                  {sortedFiles.map((file) => (
                    <button
                      key={file.path}
                      onClick={() => setSelectedPath(file.path)}
                      className={cn(
                        "flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[10.5px] text-muted-foreground transition-colors hover:text-foreground",
                        (selectedFile?.path === file.path) && "bg-primary/15 text-primary",
                      )}
                    >
                      <FileCode2 className="h-3 w-3" />
                      {file.path}
                    </button>
                  ))}
                  <button
                    onClick={handleCopy}
                    className="ml-auto flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="flex-1 overflow-auto bg-[#05060d] p-4 font-mono text-[11.5px] leading-relaxed text-cyan-100/80">
                  <code>{selectedFile?.content ?? ""}</code>
                </pre>
              </div>
            )}
            {mainTab === "history" && historyPanel}
          </ResizablePanel>
        </ResizablePanelGroup>
      )}
    </div>
  );
}

function DiffView({ oldText, newText }: { oldText: string; newText: string }) {
  const lines = useMemo(() => diffLines(oldText, newText), [oldText, newText]);
  const stats = useMemo(() => diffStats(lines), [lines]);
  const visible = useMemo(() => lines.filter((l) => l.type !== "same").slice(0, 400), [lines]);

  return (
    <div className="border-t border-border">
      <div className="flex items-center gap-3 px-3 py-1.5 text-[10.5px] font-medium">
        <span className="text-emerald-400">+{stats.added}</span>
        <span className="text-rose-400">−{stats.removed}</span>
        <span className="text-muted-foreground">changed lines</span>
      </div>
      <div className="max-h-64 overflow-auto bg-[#05060d] px-2 py-1 font-mono text-[10.5px] leading-relaxed">
        {visible.map((line, i) => (
          <div
            key={i}
            className={cn(
              "whitespace-pre-wrap break-all px-1",
              line.type === "added" && "bg-emerald-500/10 text-emerald-300",
              line.type === "removed" && "bg-rose-500/10 text-rose-300 line-through decoration-rose-400/40",
            )}
          >
            {line.type === "added" ? "+ " : "− "}
            {line.text}
          </div>
        ))}
      </div>
    </div>
  );
}
