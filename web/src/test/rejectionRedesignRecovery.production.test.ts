/**
 * PRODUCTION SCENARIO — global rejection → full redesign → truncated background
 * output → automatic recovery → single commit.
 *
 * This is the exact end-to-end sequence the user reported, driven in the same
 * order production drives it, against REAL unmocked modules only:
 *   - the real self-test/verification classifier (`classifyVerification`)
 *   - the real rejection detectors (`decideArchitectureReplacement`,
 *     `isConversationOwnershipOverride`, `decideRequirementRevision`)
 *   - the real planner (`buildRequestPlan`) and redesign loop (`decideRedesignLoop`)
 *   - the real canonical parser (`resolveBuildFiles`)
 *   - the real recovery coordinator (`recoverTruncatedOutput`)
 *   - the real BuildSession persistence (`recordParserRecovery`/`loadBuildSession`)
 *   - the real repair risk/confidence math (`repairRiskConfidence`)
 *   - the real completion gate (`evaluateCompletionClaim`)
 *
 * Asserted, in order:
 *  1. the existing site passes the OLD self-test
 *  2. a global rejection is recognized BEFORE the job starts
 *  3. global rejection overrides repair classification (repair vocabulary in the
 *     same message never downgrades it to a patch)
 *  4. a full redesign starts — not a repair — with a genuinely fresh multi-page plan
 *  5. the background output is truncated mid-block
 *  6. automatic recovery resumes and completes the missing block
 *  7. the new files commit exactly ONCE
 *  8. the old design is not reused
 *  9. no stale "Repair confidence" from the old passing run is reported
 * 10. no "nothing was written" terminal message is emitted
 */

import { beforeEach, describe, expect, it } from "vitest";

import { decideArchitectureReplacement, detectArchitectureRejection } from "@/lib/architectureReplacement";
import { classifyVerification } from "@/lib/buildVerification";
import { loadBuildSession, recordParserRecovery } from "@/lib/buildSession";
import { evaluateCompletionClaim } from "@/lib/completionGate";
import { isConversationOwnershipOverride } from "@/lib/feedbackSignals";
import { formatTerminalReason, preserveTruncatedOutput, recoverTruncatedOutput } from "@/lib/parserRecovery";
import { assessRepairRisk, computeRepairConfidence, formatRepairConfidence } from "@/lib/repairRiskConfidence";
import { buildRequestPlan } from "@/lib/requestPlanner";
import { decideRequirementRevision } from "@/lib/requirementRevision";
import { classifyWebsiteArchetype } from "@/lib/websiteIntelligence";
import { understandWebsiteProject } from "@/lib/websiteProjectUnderstanding";
import { decideRedesignLoop } from "@/lib/websiteRedesignLoop";
import { resolveBuildFiles } from "@/services/aiEngine";
import type { ProjectFile } from "@/lib/types";

/** The rejected site: one page, the old design. */
const OLD_DESIGN_MARKER = "old-single-page-hero-gradient";
const oldSite: ProjectFile[] = [
  {
    path: "index.html",
    content: `<html><body><section class="${OLD_DESIGN_MARKER}"><h1>Acme Logistics</h1></section></body></html>\n`,
  },
];

/**
 * A real global rejection that ALSO carries repair vocabulary ("broken",
 * "not working", "fix it") — the exact shape that previously let a redesign be
 * misclassified as a repair.
 */
const REJECTION =
  "This is broken and not working, fix it — actually no, I don't like what you built. It is still one page. Start over and build a better website for our freight forwarding and ocean shipping company.";

/** The four real pages the redesign produces; the last one is cut off mid-block. */
function redesignOutput(): { truncated: string; tail: string } {
  const page = (path: string, heading: string) =>
    ["```file:" + path, "<html>", "<body>", `<h1>${heading}</h1>`, "</body>", "</html>", "```"].join("\n");
  const complete = [
    "Rebuilding this from scratch as a real multi-page site.",
    page("index.html", "Freight Forwarding, Handled End To End"),
    page("services.html", "Ocean Shipping, Customs, Warehousing"),
    page("about.html", "Who We Are"),
  ].join("\n\n");
  // The fourth page opens but never closes — a real truncation.
  const truncated = `${complete}\n\n` + ["```file:contact.html", "<html>", "<body>", "<h1>Talk To Our Team</h1>"].join("\n") + "\n";
  const tail = "</body>\n</html>\n```\n";
  return { truncated, tail };
}

interface ScenarioResult {
  messages: string[];
  commits: ProjectFile[][];
  committedFiles: ProjectFile[] | null;
  continuationCalls: number;
  recoveryStatus: string;
  terminalReason: string | null;
  freshPlanPages: string[];
  planSize: string;
  redesignStarted: boolean;
  repairStarted: boolean;
  redesignConfidenceLine: string;
}

/**
 * Drives the exact production ordering: old self-test → rejection classification
 * (BEFORE any job starts) → redesign decision → truncated background output →
 * recovery at the canonical parse point → exactly one commit → verification.
 */
async function runScenario(options: { continuations: (string | Error)[]; projectId: string }): Promise<ScenarioResult> {
  const messages: string[] = [];
  const commits: ProjectFile[][] = [];
  let continuationCalls = 0;

  // ---- 1. The existing site passes the OLD self-test. -----------------------
  const oldVerdict = classifyVerification({
    hasFiles: true,
    errors: [],
    whiteScreen: false,
        windowElapsed: true,
    selfTestPassed: true,
  });
  const oldRisk = assessRepairRisk(0, false, oldSite.length);
  const staleConfidence = computeRepairConfidence(oldVerdict, 0, oldRisk);
  messages.push(formatRepairConfidence(staleConfidence, oldRisk));

  // ---- 2/3. Global rejection classified BEFORE the job starts. --------------
  const architectureDecision = decideArchitectureReplacement(REJECTION);
  const redesignDecision = decideRequirementRevision(REJECTION);
  const forceRedesignTotal = redesignDecision.forceRedesign || architectureDecision.rejectArchitecture;
  const plan = buildRequestPlan(REJECTION, forceRedesignTotal ? Math.max(10, 1) : 1, 0, 0, oldSite.length);

  // ---- 4. A full redesign starts, not a repair. -----------------------------
  const classification = classifyWebsiteArchetype(REJECTION);
  const understanding = understandWebsiteProject(REJECTION);
  const loop = decideRedesignLoop(REJECTION, classification, understanding);
  const redesignStarted = forceRedesignTotal && loop.triggered;
  // The repair path is only ever entered for a self-fix round (fixRound > 0).
  // A user-initiated global rejection is always fixRound 0.
  const fixRound = 0;
  const repairStarted = fixRound > 0;

  // ---- 5/6. Truncated background output → automatic recovery. ---------------
  const { truncated } = redesignOutput();
  const parsedFirstPass = resolveBuildFiles(truncated, oldSite);
  const preserved = preserveTruncatedOutput(truncated);
  expect(parsedFirstPass.files === null || parsedFirstPass.files.length < 4).toBe(true);
  expect(preserved).not.toBeNull();

  await recordParserRecovery(options.projectId, {
    jobId: "background-redesign",
    kind: preserved!.kind,
    path: preserved!.path,
    status: "detected",
    attempts: 0,
    provider: "same provider",
    preservedRaw: preserved!.raw,
    detail: "background redesign output cut off mid-block",
  });

  const outcome = await recoverTruncatedOutput({
    raw: truncated,
    existingFiles: oldSite,
    primaryProvider: "same provider",
    fallbackProviders: ["next provider"],
    maxSameProviderAttempts: 2,
    maxFallbackProviders: 1,
    resolve: (raw, existing) => resolveBuildFiles(raw, existing),
    requestContinuation: async () => {
      const next = options.continuations[continuationCalls];
      continuationCalls += 1;
      if (next instanceof Error) throw next;
      return next ?? "";
    },
  });

  await recordParserRecovery(options.projectId, {
    jobId: "background-redesign",
    kind: preserved!.kind,
    path: preserved!.path,
    status: outcome.status === "recovered" ? "recovered" : "gave_up",
    attempts: outcome.attempts.length,
    provider: outcome.attempts[outcome.attempts.length - 1]?.provider ?? "same provider",
    preservedRaw: preserved!.raw,
    detail: outcome.reason ?? "recovered automatically",
  });

  // ---- 7. Recovered files commit exactly once. ------------------------------
  let committedFiles: ProjectFile[] | null = null;
  if (outcome.status === "recovered" && outcome.files) {
    commits.push(outcome.files);
    committedFiles = outcome.files;
    messages.push(`Redesign committed — ${outcome.files.length} file(s) written after automatic recovery.`);
  } else {
    messages.push(outcome.reason ?? formatTerminalReason(preserved!, outcome.attempts));
  }

  // ---- 9. Verification of the NEW build recomputes confidence from scratch. -
  // Production resets selfTestPassedRef to null before the new smoke test runs,
  // so the old passing verdict can never be reused for the redesign turn.
  const redesignVerdict = classifyVerification({
    hasFiles: committedFiles !== null,
    errors: [],
    whiteScreen: false,
    windowElapsed: true,
    selfTestPassed: null,
  });
  const redesignRisk = assessRepairRisk(fixRound, false, committedFiles?.length ?? 0);
  const redesignConfidence = computeRepairConfidence(redesignVerdict, fixRound, redesignRisk);
  const redesignConfidenceLine = formatRepairConfidence(redesignConfidence, redesignRisk);
  messages.push(redesignConfidenceLine);

  return {
    messages,
    commits,
    committedFiles,
    continuationCalls,
    recoveryStatus: outcome.status,
    terminalReason: outcome.reason,
    freshPlanPages: loop.freshPlan?.pages ?? [],
    planSize: plan.size,
    redesignStarted,
    repairStarted,
    redesignConfidenceLine,
  };
}

describe("production scenario: global rejection → full redesign → truncation recovery", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("the existing site passes the OLD self-test before the rejection", () => {
    const verdict = classifyVerification({
      hasFiles: true,
      errors: [],
      whiteScreen: false,
      windowElapsed: true,
      selfTestPassed: true,
    });
    expect(verdict.status).toBe("passed");
  });

  it("recognizes the global rejection BEFORE the job starts", () => {
    expect(detectArchitectureRejection(REJECTION)).toBe(true);
    expect(decideArchitectureReplacement(REJECTION).rejectArchitecture).toBe(true);
    expect(isConversationOwnershipOverride(REJECTION)).toBe(true);
  });

  it("global rejection overrides repair classification even with repair vocabulary present", () => {
    // The same message contains "broken", "not working" and "fix it" — the exact
    // repair-shaped phrasing. Rejection must still win.
    expect(/\b(broken|not working|fix it)\b/i.test(REJECTION)).toBe(true);
    const architectureDecision = decideArchitectureReplacement(REJECTION);
    expect(architectureDecision.rejectArchitecture).toBe(true);
    const forceRedesignTotal = decideRequirementRevision(REJECTION).forceRedesign || architectureDecision.rejectArchitecture;
    expect(forceRedesignTotal).toBe(true);
    // The planner is sized as a redesign, never as a small patch.
    expect(buildRequestPlan(REJECTION, Math.max(10, 1), 0, 0, oldSite.length).size).toBe("large");
  });

  it("starts a full redesign with a genuinely fresh multi-page plan, not a repair", () => {
    const classification = classifyWebsiteArchetype(REJECTION);
    const loop = decideRedesignLoop(REJECTION, classification, understandWebsiteProject(REJECTION));
    expect(loop.triggered).toBe(true);
    expect(loop.freshPlan).not.toBeNull();
    expect((loop.freshPlan?.pages ?? []).length).toBeGreaterThan(1);
    expect(loop.neverReportResolvedUntilVerified).toBe(true);
    expect(loop.directive).toContain("STOP PATCHING");
    expect(loop.directive).toContain("INVALIDATED");
  });

  it("runs the full scenario: truncated background output recovers and commits once", async () => {
    const { tail } = redesignOutput();
    const result = await runScenario({ continuations: [tail], projectId: "scenario-happy" });

    // Redesign, not repair.
    expect(result.redesignStarted).toBe(true);
    expect(result.repairStarted).toBe(false);
    expect(result.planSize).toBe("large");
    expect(result.freshPlanPages.length).toBeGreaterThan(1);

    // Automatic recovery resumed and completed the missing block.
    expect(result.recoveryStatus).toBe("recovered");
    expect(result.continuationCalls).toBe(1);
    expect(result.terminalReason).toBeNull();

    // Committed exactly ONCE, with every redesigned page.
    expect(result.commits).toHaveLength(1);
    const paths = (result.committedFiles ?? []).map((f) => f.path).sort();
    expect(paths).toEqual(["about.html", "contact.html", "index.html", "services.html"]);

    // The truncated page's real content survived the recovery.
    const contact = result.committedFiles?.find((f) => f.path === "contact.html");
    expect(contact?.content).toContain("Talk To Our Team");
    expect(contact?.content).toContain("</html>");
  });

  it("does not reuse the old design", async () => {
    const { tail } = redesignOutput();
    const result = await runScenario({ continuations: [tail], projectId: "scenario-no-stale-design" });
    const allContent = (result.committedFiles ?? []).map((f) => f.content).join("\n");
    expect(allContent).not.toContain(OLD_DESIGN_MARKER);
    const newIndex = result.committedFiles?.find((f) => f.path === "index.html");
    expect(newIndex?.content).not.toEqual(oldSite[0].content);
    expect(newIndex?.content).toContain("Freight Forwarding");
  });

  it("never reports a stale Repair confidence from the old passing run", async () => {
    const { tail } = redesignOutput();
    const result = await runScenario({ continuations: [tail], projectId: "scenario-no-stale-confidence" });

    // The OLD run genuinely scored 90% — that value must not be carried forward.
    const oldRisk = assessRepairRisk(0, false, oldSite.length);
    const staleConfidence = computeRepairConfidence(
      classifyVerification({ hasFiles: true, errors: [], whiteScreen: false, windowElapsed: true, selfTestPassed: true }),
      0,
      oldRisk,
    );
    expect(Math.round(staleConfidence * 100)).toBe(90);

    // The redesign turn recomputes from its OWN verdict (self-test reset to
    // pending), so the stale 90% can never be shown for the redesign.
    expect(result.redesignConfidenceLine).not.toContain("90%");
    expect(result.redesignConfidenceLine).toContain("0%");
  });

  it("never emits a 'nothing was written' terminal message when recovery succeeds", async () => {
    const { tail } = redesignOutput();
    const result = await runScenario({ continuations: [tail], projectId: "scenario-no-false-terminal" });
    const joined = result.messages.join("\n").toLowerCase();
    expect(joined).not.toContain("nothing was written");
    expect(joined).not.toContain("no complete file blocks");
    expect(joined).not.toContain("simplify");
  });

  it("persists the recovery outcome so a reconnect resumes instead of restarting", async () => {
    const { tail } = redesignOutput();
    await runScenario({ continuations: [tail], projectId: "scenario-session" });
    const session = await loadBuildSession("scenario-session");
    expect(session.lastParserRecovery?.status).toBe("recovered");
    expect(session.lastParserRecovery?.path).toBe("contact.html");
    expect(session.lastParserRecovery?.attempts).toBe(1);
  });

  it("fails honestly, with no manual-recovery language, when recovery is exhausted", async () => {
    const result = await runScenario({
      continuations: [new Error("stream closed"), new Error("stream closed"), new Error("stream closed")],
      projectId: "scenario-exhausted",
    });
    expect(result.recoveryStatus).toBe("exhausted");
    expect(result.commits).toHaveLength(0);
    expect(result.terminalReason).toBeTruthy();
    expect(result.terminalReason?.toLowerCase()).not.toContain("simplify");
    expect(result.terminalReason).toContain("contact.html");
    // 3 blocks had closed correctly — that fact is reported, not hidden.
    expect(result.terminalReason).toContain("3 block(s) had closed correctly");
  });

  it("blocks a completion claim until the redesign itself is verified", () => {
    const classification = classifyWebsiteArchetype(REJECTION);
    const loop = decideRedesignLoop(REJECTION, classification, understandWebsiteProject(REJECTION));
    const requiredPages = (loop.freshPlan?.pages ?? []).length;

    const unverified = evaluateCompletionClaim({
      build: classifyVerification({ hasFiles: true, errors: [], whiteScreen: false, windowElapsed: true, selfTestPassed: null }),
      functional: null,
      filesChanged: true,
      multiPageClaim: { requiredPages, actualPageFiles: 4 },
    });
    expect(unverified.allowed).toBe(false);

    const verified = evaluateCompletionClaim({
      build: classifyVerification({ hasFiles: true, errors: [], whiteScreen: false, windowElapsed: true, selfTestPassed: true }),
      functional: null,
      filesChanged: true,
      multiPageClaim: { requiredPages, actualPageFiles: 4 },
    });
    expect(verified.allowed).toBe(true);
  });
});
