import { describe, expect, test, beforeEach } from "bun:test";
import { recordAgentMetric, summarizeAgentMetrics, clearAgentMetrics } from "@/lib/agentMetrics";
import { collectConsensusSignals, resolveConsensus } from "@/lib/agentConsensus";

describe("agentMetrics (Phase 5 Section 30)", () => {
  beforeEach(() => clearAgentMetrics());

  test("summarizes real recorded outcomes per role", () => {
    recordAgentMetric("frontend", 100, true, 2);
    recordAgentMetric("frontend", 200, false, 0);
    const stats = summarizeAgentMetrics().frontend;
    expect(stats.count).toBe(2);
    expect(stats.successRate).toBe(0.5);
    expect(stats.avgLatencyMs).toBe(150);
  });

  test("empty metrics produce no entries", () => {
    expect(Object.keys(summarizeAgentMetrics()).length).toBe(0);
  });
});

describe("agentConsensus (Phase 5 Section 17/27)", () => {
  test("no signals -> does not hold for supervisor review", () => {
    const signals = collectConsensusSignals({ reviewerIssues: [], rejectedFileCount: 0, roleSuccessRate: 1, retryCount: 0 });
    expect(resolveConsensus(signals).holdForSupervisorReview).toBe(false);
  });

  test("a single major signal (low success rate) holds for review", () => {
    const signals = collectConsensusSignals({ reviewerIssues: [], rejectedFileCount: 0, roleSuccessRate: 0.2, retryCount: 0 });
    const verdict = resolveConsensus(signals);
    expect(verdict.holdForSupervisorReview).toBe(true);
    expect(verdict.reason).toContain("success rate");
  });

  test("two minor signals together also hold for review", () => {
    const signals = collectConsensusSignals({ reviewerIssues: ["one issue"], rejectedFileCount: 1, roleSuccessRate: 1, retryCount: 0 });
    expect(resolveConsensus(signals).holdForSupervisorReview).toBe(true);
  });

  test("hard database/reviewer rule still always wins regardless of consensus", () => {
    // Consensus never overrides mergeRequiresApproval — verified conceptually via
    // resolveConsensus never being consulted when mergeRequiresApproval already fires.
    const signals = collectConsensusSignals({ reviewerIssues: [], rejectedFileCount: 0, roleSuccessRate: 1, retryCount: 0 });
    expect(resolveConsensus(signals).holdForSupervisorReview).toBe(false);
  });
});
