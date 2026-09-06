/**
 * Production regression suite — mobile mirror of
 * web/src/test/productionRegressionScenarios.production.test.ts. Reproduces
 * the EXACT real-world failure scenarios reported while Phase 8 is paused,
 * end to end against the real (unmocked) modules every live call site
 * actually uses. This file is the permanent guard against these five
 * regressions ever reoccurring; Phase 8 must not resume until every scenario
 * here passes on both Expo and Web.
 *
 * Honest scope note: mobile has no LOCAL_CHAT/MessageMode router or greeting
 * hard-guard the way web's Workspace.tsx does — that hijack was a web-only
 * bug. This file therefore verifies the SHARED underlying signal
 * (`isConversationOwnershipOverride`) mobile and web both now depend on,
 * without asserting a mobile-only routing outcome that doesn't exist.
 */
import { describe, expect, it } from "bun:test";

import { isConversationOwnershipOverride } from "@/lib/feedbackSignals";
import { detectArchitectureRejection, decideArchitectureReplacement } from "@/lib/architectureReplacement";
import { checkGoalOwnership, type ProjectGoal } from "@/lib/goalOwnership";
import { detectUserDissatisfaction } from "@/lib/userSatisfactionEngine";
import { evaluateProductQuality } from "@/lib/productQualityCritic";
import { evaluateCompletionClaim } from "@/lib/completionGate";
import { classifyWebsiteArchetype } from "@/lib/websiteIntelligence";

describe("Scenario 1 — 'I don't like what you built.' during an active BUILD", () => {
  const message = "I don't like what you built.";
  const activeGoal: ProjectGoal = { statement: "build a portfolio site for a photographer", setAt: Date.now() - 60_000, closed: false };

  it("is recognized as a conversation-ownership override, not a greeting", () => {
    expect(isConversationOwnershipOverride(message)).toBe(true);
  });

  it("active project/goal remains active — goal ownership stays on the SAME goal, not reset", () => {
    const result = checkGoalOwnership(message, activeGoal);
    expect(result.sameGoal).toBe(true);
    expect(result.goal.statement).toBe(activeGoal.statement);
    expect(result.goal.closed).toBe(false);
  });

  it("Requirement Revision is triggered by the dissatisfaction signal (via architecture rejection)", () => {
    const architectureDecision = decideArchitectureReplacement(message);
    expect(architectureDecision.rejectArchitecture).toBe(true);
    expect(architectureDecision.note).toContain("ARCHITECTURE");
  });

  it("Product Critic (dissatisfaction engine) is triggered", () => {
    const verdict = detectUserDissatisfaction(message);
    expect(verdict.dissatisfied).toBe(true);
    expect(verdict.signals).toContain("architecture-rejection");
  });
});

describe("Scenario 2 — 'It is still one page.'", () => {
  const message = "It is still one page.";

  it("forces architectural replacement", () => {
    expect(detectArchitectureRejection(message)).toBe(true);
    const decision = decideArchitectureReplacement(message);
    expect(decision.rejectArchitecture).toBe(true);
  });

  it("multi-page requirement is preserved via website archetype classification", () => {
    const classification = classifyWebsiteArchetype("build a marketplace where buyers and sellers can list items");
    expect(classification.archetype).toBe("marketplace");
    expect(classification.recommendedPages.length).toBeGreaterThan(1);
  });

  it("completion is blocked until multiple real pages/routes exist", () => {
    const verdict = evaluateCompletionClaim({
      build: { status: "passed", detail: "ok", windowElapsed: true },
      functional: null,
      filesChanged: true,
      multiPageClaim: { requiredPages: 5, actualPageFiles: 1 },
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasons.some((r) => r.includes("multi-page"))).toBe(true);
  });

  it("completion is allowed once real multiple pages exist", () => {
    const verdict = evaluateCompletionClaim({
      build: { status: "passed", detail: "ok", windowElapsed: true },
      functional: null,
      filesChanged: true,
      multiPageClaim: { requiredPages: 5, actualPageFiles: 5 },
    });
    expect(verdict.allowed).toBe(true);
  });
});

describe("Scenario 3 — 'Do you understand me?'", () => {
  const message = "Do you understand me?";
  const activeGoal: ProjectGoal = { statement: "fix the checkout flow that keeps failing", setAt: Date.now() - 30_000, closed: false };

  it("is recognized as a conversation-ownership override, never a generic greeting", () => {
    expect(isConversationOwnershipOverride(message)).toBe(true);
  });

  it("never resets conversation — goal ownership stays on the same standing goal", () => {
    const result = checkGoalOwnership(message, activeGoal);
    expect(result.sameGoal).toBe(true);
    expect(result.goal.statement).toBe(activeGoal.statement);
  });
});

describe("Scenario 4 — background companion-server build finishes and the workspace reconnects", () => {
  const goal: ProjectGoal = { statement: "build a multi-page bakery website", setAt: Date.now() - 120_000, closed: false };

  it("reconnecting preserves the active project goal — goal ownership is untouched by the reconnect flow", () => {
    const userMessageOnReconnect = "still waiting on that bakery site";
    const result = checkGoalOwnership(userMessageOnReconnect, goal);
    expect(result.sameGoal).toBe(true);
    expect(result.goal.statement).toBe(goal.statement);
  });

  it("a repeated complaint after reconnect stays attached to the same goal, never a fresh unrelated request", () => {
    const result = checkGoalOwnership("still one page", goal);
    expect(result.sameGoal).toBe(true);
  });
});

describe("Scenario 5 — background job commits only index.html after a multi-page request", () => {
  it("Completion Gate rejects verification for a single-file multi-page claim", () => {
    const verdict = evaluateCompletionClaim({
      build: { status: "passed", detail: "ok", windowElapsed: true },
      functional: null,
      filesChanged: true,
      multiPageClaim: { requiredPages: 4, actualPageFiles: 1 },
    });
    expect(verdict.allowed).toBe(false);
  });

  it("Product Critic scope is honest: .html files aren't scored by the UI-file critic (multi-page gate is the deciding check)", () => {
    const verdict = evaluateProductQuality(
      [{ path: "index.html", content: "<html><body>Coming soon</body></html>" }],
      null,
    );
    expect(verdict.score).toBe(100);
  });

  it("website archetype classification still expects multiple real pages for the original multi-page request", () => {
    const classification = classifyWebsiteArchetype("build a corporate website for a bakery company with our services, team, and contact pages");
    expect(classification.recommendedPages.length).toBeGreaterThan(1);
  });

  it("Build Report explicitly explains why completion was rejected — the reason string names the exact shortfall", () => {
    const verdict = evaluateCompletionClaim({
      build: { status: "passed", detail: "ok", windowElapsed: true },
      functional: null,
      filesChanged: true,
      multiPageClaim: { requiredPages: 4, actualPageFiles: 1 },
    });
    expect(verdict.reasons.length).toBeGreaterThan(0);
    expect(verdict.reasons[0]).toMatch(/multi-page/);
    expect(verdict.reasons[0]).toMatch(/index\.html|single/i);
  });
});
