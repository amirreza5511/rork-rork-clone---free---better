/**
 * Regression tests for the Self-Improvement engine (Phase 6).
 *
 * Contract pinned here:
 *  - Evidence → weakness only after 3+ occurrences (no single-event panic)
 *  - The planner only proposes; config proposals stay inside safe bounds and
 *    must actually change something
 *  - One candidate at a time; 3 repair attempts max; protected areas blocked
 *  - Benchmarks are measured over provided real data — empty data = no claims
 *  - Approval gate: candidate must win ≥1 benchmark and lose none
 *  - Learning history blocks retrying failed/rejected ideas unless evidence
 *    grew by >50% (conditions changed)
 *  - Auto-rollback triggers only on ≥2 critical failures within 30min of the
 *    last promotion
 */
import { describe, expect, it } from "vitest";

import { DEFAULT_BRAIN_CONFIG } from "@/lib/brainConfig";
import { emptyProjectMemory, applyBuildFacts } from "@/lib/projectMemory";
import type { Candidate, EvidenceEvent, HistoryRecord, ImprovementProposal, Weakness } from "@/lib/selfImprove";
import {
  approveCandidate,
  benchmarkConfigs,
  buildApprovalReport,
  buildRorkInstruction,
  buildWeaknessBacklog,
  detectRoutingMistake,
  highTokenUsageDetail,
  HIGH_TOKEN_USAGE_RATIO,
  ROUTING_MISTAKE_WINDOW_MS,
  candidateActive,
  createCandidate,
  MAX_REPAIR_ATTEMPTS,
  planProposals,
  promotionToRollBack,
  readyForApproval,
  rejectCandidate,
  requestRevision,
  runCandidateChecks,
  samplesFromEvidence,
  shouldAutoAnalyze,
  signatureBlocked,
  touchesProtectedArea,
  WEAKNESS_MIN_COUNT,
} from "@/lib/selfImprove";

let evCounter = 0;
function ev(kind: EvidenceEvent["kind"], at: number, opts?: { area?: string; value?: number }): EvidenceEvent {
  evCounter += 1;
  return { id: `e${evCounter}`, kind, detail: `${kind} event`, at, area: opts?.area, value: opts?.value };
}

describe("weakness backlog", () => {
  it("needs 3+ events of a kind before a weakness exists", () => {
    const events = [ev("build-failure", 1), ev("build-failure", 2)];
    expect(buildWeaknessBacklog(events)).toHaveLength(0);
    const more = [...events, ev("build-failure", 3)];
    const backlog = buildWeaknessBacklog(more);
    expect(backlog).toHaveLength(1);
    expect(backlog[0].kind).toBe("build-failure");
    expect(backlog[0].severity).toBe("high");
    expect(backlog[0].count).toBe(WEAKNESS_MIN_COUNT);
  });

  it("groups by kind + area, sorts by severity then count, and debug-success is never a weakness", () => {
    const events = [
      ev("provider-failure", 1, { area: "groq" }),
      ev("provider-failure", 2, { area: "groq" }),
      ev("provider-failure", 3, { area: "groq" }),
      ev("provider-failure", 4, { area: "gemini" }), // different area — only 1
      ev("debug-worse", 5),
      ev("debug-worse", 6),
      ev("debug-worse", 7),
      ev("debug-success", 8),
      ev("debug-success", 9),
      ev("debug-success", 10),
    ];
    const backlog = buildWeaknessBacklog(events);
    expect(backlog.map((w) => w.kind)).toEqual(["debug-worse", "provider-failure"]);
    expect(backlog[1].area).toBe("groq");
    expect(backlog.some((w) => w.kind === "debug-success")).toBe(false);
  });

  it("confidence grows with repetition, capped at 1", () => {
    const events = Array.from({ length: 20 }, (_, i) => ev("queue-problem", i, { area: "unreachable" }));
    const [w] = buildWeaknessBacklog(events);
    expect(w.confidence).toBe(1);
  });
});

describe("planner", () => {
  const weakness = (kind: Weakness["kind"], count = 3, area?: string): Weakness => ({
    id: `${kind}::${area ?? ""}`,
    kind,
    area,
    count,
    firstAt: 1,
    lastAt: 2,
    severity: "medium",
    confidence: count / 10,
    impact: "x",
    proposedFix: "y",
  });

  it("debug failures → config proposal raising the gate, inside bounds", () => {
    const props = planProposals([weakness("debug-failure")], DEFAULT_BRAIN_CONFIG, []);
    expect(props).toHaveLength(1);
    expect(props[0].track).toBe("config");
    expect(props[0].configPatch?.debugConfidenceThreshold).toBeCloseTo(0.65);
    expect(props[0].rollbackStrategy).toContain("snapshot");
  });

  it("debug-worse also lowers max rounds", () => {
    const [p] = planProposals([weakness("debug-worse")], DEFAULT_BRAIN_CONFIG, []);
    expect(p.configPatch?.debugMaxRounds).toBe(2);
  });

  it("provider failures → SOURCE proposal that admits it is not live until applied", () => {
    const [p] = planProposals([weakness("provider-failure", 4, "groq")], DEFAULT_BRAIN_CONFIG, []);
    expect(p.track).toBe("source");
    expect(p.sourceSuggestion).toContain("NOT live");
    expect(p.affectedAreas).toContain("src/lib/providers.ts");
  });

  it("a config proposal that would change nothing is skipped", () => {
    const maxed = { ...DEFAULT_BRAIN_CONFIG, debugConfidenceThreshold: 0.9, debugMaxRounds: 1 };
    const props = planProposals([weakness("debug-worse")], maxed, []);
    expect(props.filter((p) => p.track === "config")).toHaveLength(0);
  });

  it("failed ideas are not re-proposed unless evidence grew >50%", () => {
    const history: HistoryRecord[] = [
      { id: "h1", at: 100, signature: "config:debug-gate:debug-failure", title: "t", outcome: "rejected", evidenceCount: 4 },
    ];
    expect(planProposals([weakness("debug-failure", 5)], DEFAULT_BRAIN_CONFIG, history)).toHaveLength(0);
    expect(planProposals([weakness("debug-failure", 7)], DEFAULT_BRAIN_CONFIG, history)).toHaveLength(1);
  });
});

describe("learning history rule", () => {
  it("signatureBlocked: blocked at ≤1.5×, unblocked above; promoted outcomes never block", () => {
    const history: HistoryRecord[] = [
      { id: "h1", at: 1, signature: "sig", title: "t", outcome: "failed", evidenceCount: 10 },
      { id: "h2", at: 2, signature: "other", title: "t", outcome: "promoted", evidenceCount: 2 },
    ];
    expect(signatureBlocked(history, "sig", 15)).toBe(true);
    expect(signatureBlocked(history, "sig", 16)).toBe(false);
    expect(signatureBlocked(history, "other", 2)).toBe(false);
    expect(signatureBlocked(history, "unknown", 1)).toBe(false);
  });

  it("a confirmed-applied source proposal is not re-suggested unless evidence keeps growing >50%", () => {
    const history: HistoryRecord[] = [
      { id: "h1", at: 1, signature: "source:routing-mistake", title: "t", outcome: "applied-source", evidenceCount: 4 },
    ];
    expect(signatureBlocked(history, "source:routing-mistake", 4)).toBe(true);
    expect(signatureBlocked(history, "source:routing-mistake", 6)).toBe(true); // ≤1.5×
    expect(signatureBlocked(history, "source:routing-mistake", 7)).toBe(false); // problem persists after the fix — conditions changed
    // prepared-source alone (approved but never confirmed applied) does NOT block
    const prepared: HistoryRecord[] = [
      { id: "h2", at: 1, signature: "source:large-file", title: "t", outcome: "prepared-source", evidenceCount: 4 },
    ];
    expect(signatureBlocked(prepared, "source:large-file", 4)).toBe(false);
  });
});

describe("passive detectors — routing mistakes + oversized memory injection", () => {
  const rec = (action: "build" | "chat", text: string, at: number) => ({ action, text, at });

  it("same request re-sent to the OTHER lane inside the window → routing mistake (both directions)", () => {
    const prev = rec("chat", "add a dark mode toggle to settings", 1000);
    const flipped = detectRoutingMistake(prev, rec("build", "add a dark mode toggle to settings", 30_000));
    expect(flipped).toContain("routed to chat first");
    expect(flipped).toContain("routed to build");
    const reverse = detectRoutingMistake(rec("build", "why is the preview blank right now", 1000), rec("chat", "why is the preview blank right now", 5000));
    expect(reverse).toContain("routed to build first");
  });

  it("no mistake: same lane, different request, outside the window, no previous message, or greetings", () => {
    const prev = rec("chat", "add a dark mode toggle to settings", 1000);
    expect(detectRoutingMistake(prev, rec("chat", "add a dark mode toggle to settings", 2000))).toBeNull();
    expect(detectRoutingMistake(prev, rec("build", "build a calculator app", 2000))).toBeNull();
    expect(detectRoutingMistake(prev, rec("build", "add a dark mode toggle to settings", 1000 + ROUTING_MISTAKE_WINDOW_MS + 1))).toBeNull();
    expect(detectRoutingMistake(null, rec("build", "add a dark mode toggle to settings", 2000))).toBeNull();
    expect(detectRoutingMistake(rec("chat", "salam", 1000), rec("build", "salam", 2000))).toBeNull();
  });

  it("punctuation/case variants of the same request still match", () => {
    const prev = rec("chat", "Add a dark-mode toggle, please!", 1000);
    expect(detectRoutingMistake(prev, rec("build", "add a dark mode toggle please", 4000))).not.toBeNull();
  });

  it("high token usage fires only at ≥90% of the ceiling, with the measured size in the detail", () => {
    expect(highTokenUsageDetail(Math.ceil(2000 * HIGH_TOKEN_USAGE_RATIO) - 1, 2000)).toBeNull();
    const detail = highTokenUsageDetail(1900, 2000);
    expect(detail).toContain("1900");
    expect(detail).toContain("2000");
    expect(highTokenUsageDetail(500, 0)).toBeNull(); // no ceiling → never fires
  });
});

describe("ready-to-paste Rork instruction for approved source proposals", () => {
  it("contains everything needed to apply it, plus the honesty label", () => {
    const p: ImprovementProposal = {
      id: "p9",
      signature: "source:routing-mistake",
      track: "source",
      title: "Tighten chat/build routing rules",
      objective: "Add the misrouted phrasings from the evidence log to the routing keyword rules.",
      reason: "4× routing-mistake events recorded",
      expectedBenefit: "Fewer repeated failures of this class",
      risk: "medium",
      complexity: "medium",
      affectedAreas: ["src/lib/buildOutcome.ts"],
      sourceSuggestion: "Add the misrouted phrasings. Apply via Rork — NOT live until you apply and confirm it.",
      rollbackStrategy: "Revert the source change via Rork / version history",
      evidenceCount: 4,
    };
    const text = buildRorkInstruction(p);
    expect(text).toContain("Tighten chat/build routing rules");
    expect(text).toContain("src/lib/buildOutcome.ts");
    expect(text).toContain("Add the misrouted phrasings from the evidence log");
    expect(text).toContain("4 evidence events");
    expect(text).toContain("Rollback:");
    expect(text).toContain("regression test");
    expect(text).toContain("NOT live");
  });
});

const proposal = (patch?: Partial<typeof DEFAULT_BRAIN_CONFIG>, extra?: Partial<ImprovementProposal>): ImprovementProposal => ({
  id: "p1",
  signature: "config:test",
  track: patch ? "config" : "source",
  title: "Test proposal",
  objective: "obj",
  reason: "reason",
  expectedBenefit: "benefit",
  risk: "low",
  complexity: "low",
  affectedAreas: patch ? (Object.keys(patch) as string[]) : ["src/lib/providers.ts"],
  configPatch: patch,
  sourceSuggestion: patch ? undefined : "Do X. Apply via Rork — NOT live until you apply and confirm it.",
  rollbackStrategy: "restore snapshot",
  evidenceCount: 5,
  ...extra,
});

describe("candidate lifecycle", () => {
  it("only ONE active candidate at a time — and no recursion path exists", () => {
    const first = createCandidate(proposal({ debugMaxRounds: 2 }), DEFAULT_BRAIN_CONFIG, 1, null);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = createCandidate(proposal({ debugMaxRounds: 4 }), DEFAULT_BRAIN_CONFIG, 1, first.candidate);
    expect(second.ok).toBe(false);
    // decided candidates unblock the next cycle
    const rejected = rejectCandidate(first.candidate, "no");
    expect(candidateActive(rejected)).toBe(false);
    expect(createCandidate(proposal({ debugMaxRounds: 4 }), DEFAULT_BRAIN_CONFIG, 1, rejected).ok).toBe(true);
  });

  it("protected areas are blocked without the explicit flag", () => {
    const p = proposal(undefined, { affectedAreas: ["src/lib/authTokens.ts"], signature: "source:x" });
    expect(touchesProtectedArea(p)).toBe(true);
    expect(createCandidate(p, DEFAULT_BRAIN_CONFIG, 1, null).ok).toBe(false);
    expect(createCandidate(p, DEFAULT_BRAIN_CONFIG, 1, null, { allowProtected: true }).ok).toBe(true);
  });

  it("revision limit: 3 attempts, then the candidate fails", () => {
    const res = createCandidate(proposal({ debugMaxRounds: 2 }), DEFAULT_BRAIN_CONFIG, 1, null);
    if (!res.ok) throw new Error("setup failed");
    let c: Candidate = { ...res.candidate, status: "awaiting-approval" };
    for (let i = 1; i <= MAX_REPAIR_ATTEMPTS; i++) {
      c = requestRevision(c, `rev ${i}`);
      expect(c.status).toBe("draft");
      expect(c.repairAttempts).toBe(i);
      c = { ...c, status: "awaiting-approval" };
    }
    c = requestRevision(c, "one too many");
    expect(c.status).toBe("failed");
  });

  it("checks: no-op patches and missing honesty labels fail", () => {
    const noop = createCandidate(proposal({ debugMaxRounds: 3 }), DEFAULT_BRAIN_CONFIG, 1, null);
    if (!noop.ok) throw new Error("setup failed");
    const checks = runCandidateChecks(noop.candidate, DEFAULT_BRAIN_CONFIG);
    expect(checks.find((k) => k.name === "actually-changes")?.pass).toBe(false);

    const dishonest = createCandidate(proposal(undefined, { sourceSuggestion: "just do it silently" }), DEFAULT_BRAIN_CONFIG, 1, null);
    if (!dishonest.ok) throw new Error("setup failed");
    expect(runCandidateChecks(dishonest.candidate, DEFAULT_BRAIN_CONFIG).find((k) => k.name === "honesty-label")?.pass).toBe(false);
  });
});

describe("benchmarks — measured, never fabricated", () => {
  it("no data → no benchmarks → not ready for approval", () => {
    const cand = { ...DEFAULT_BRAIN_CONFIG, memoryMaxChars: 1200 };
    expect(benchmarkConfigs(DEFAULT_BRAIN_CONFIG, cand, { prompts: [], debugConfidences: [] })).toHaveLength(0);
  });

  it("memory slimming measures REAL retrieval and wins when it injects less", () => {
    let memory = emptyProjectMemory("p1");
    for (let i = 0; i < 30; i++) {
      memory = applyBuildFacts(memory, [{ section: "features", key: `feat-${i}`, text: `Implemented feature number ${i} with charts and widgets for dashboard ${i}` }], {
        buildId: `b${i}`,
        prompt: "x",
        files: [],
      }).memory;
    }
    const cand = { ...DEFAULT_BRAIN_CONFIG, memoryMaxChars: 600, memoryMaxEntries: 4 };
    const out = benchmarkConfigs(DEFAULT_BRAIN_CONFIG, cand, { memory, prompts: ["add charts to the dashboard widgets"], debugConfidences: [] });
    const chars = out.find((b) => b.metric === "memory injection size");
    expect(chars).toBeDefined();
    expect(chars?.candidate).toBeLessThanOrEqual(chars?.stable ?? 0);
    expect(chars?.better).not.toBe("stable");
  });

  it("raising the debug gate reduces the measured auto-patch rate over recorded confidences", () => {
    const cand = { ...DEFAULT_BRAIN_CONFIG, debugConfidenceThreshold: 0.65 };
    const out = benchmarkConfigs(DEFAULT_BRAIN_CONFIG, cand, { prompts: [], debugConfidences: [0.5, 0.6, 0.7, 0.9] });
    const rate = out.find((b) => b.metric.includes("auto-patch rate"));
    expect(rate?.stable).toBe(75); // 0.6, 0.7, 0.9 ≥ 0.55
    expect(rate?.candidate).toBe(50); // 0.7, 0.9 ≥ 0.65
    expect(rate?.better).toBe("candidate");
  });

  it("samplesFromEvidence extracts only debug confidences with values", () => {
    const s = samplesFromEvidence([ev("debug-success", 1, { value: 0.8 }), ev("debug-failure", 2, { value: 0.5 }), ev("build-failure", 3, { value: 99 }), ev("debug-worse", 4)]);
    expect(s.debugConfidences).toEqual([0.8, 0.5]);
  });

  it("approval gate: must win ≥1 and lose none", () => {
    const res = createCandidate(proposal({ debugConfidenceThreshold: 0.65 }), DEFAULT_BRAIN_CONFIG, 1, null);
    if (!res.ok) throw new Error("setup failed");
    let c: Candidate = { ...res.candidate, checks: runCandidateChecks(res.candidate, DEFAULT_BRAIN_CONFIG) };
    expect(readyForApproval(c).ready).toBe(false); // no benchmarks yet
    c = { ...c, benchmarks: benchmarkConfigs(DEFAULT_BRAIN_CONFIG, c.config ?? DEFAULT_BRAIN_CONFIG, { prompts: [], debugConfidences: [0.5, 0.6, 0.7, 0.9] }) };
    expect(readyForApproval(c).ready).toBe(true);
    c = { ...c, benchmarks: [{ metric: "m", unit: "x", stable: 1, candidate: 2, better: "stable" }] };
    expect(readyForApproval(c).ready).toBe(false);
  });

  it("approve returns the exact patch (full or selected keys) and the report is honest about tracks", () => {
    const res = createCandidate(proposal({ debugConfidenceThreshold: 0.65, debugMaxRounds: 2 }), DEFAULT_BRAIN_CONFIG, 1, null);
    if (!res.ok) throw new Error("setup failed");
    const full = approveCandidate(res.candidate);
    expect(full.patch).toEqual({ debugConfidenceThreshold: 0.65, debugMaxRounds: 2 });
    expect(full.candidate.status).toBe("promoted");
    const partial = approveCandidate(res.candidate, ["debugMaxRounds"]);
    expect(partial.patch).toEqual({ debugMaxRounds: 2 });
    expect(buildApprovalReport(res.candidate, DEFAULT_BRAIN_CONFIG)).toContain("really promotable");

    const src = createCandidate(proposal(), DEFAULT_BRAIN_CONFIG, 1, null);
    if (!src.ok) throw new Error("setup failed");
    expect(buildApprovalReport(src.candidate, DEFAULT_BRAIN_CONFIG)).toContain("NOT live");
  });
});

describe("modes + auto-rollback", () => {
  it("shouldAutoAnalyze: manual/off never; scheduled weekly; autonomous at 10 events", () => {
    const base = { autoPromote: false, lastAnalysisAt: 1000 };
    expect(shouldAutoAnalyze({ ...base, mode: "manual" }, 1e12, 100)).toBe(false);
    expect(shouldAutoAnalyze({ ...base, mode: "off" }, 1e12, 100)).toBe(false);
    expect(shouldAutoAnalyze({ ...base, mode: "scheduled" }, 1000 + 6 * 24 * 3600 * 1000, 100)).toBe(false);
    expect(shouldAutoAnalyze({ ...base, mode: "scheduled" }, 1000 + 8 * 24 * 3600 * 1000, 0)).toBe(true);
    expect(shouldAutoAnalyze({ ...base, mode: "autonomous" }, 2000, 9)).toBe(false);
    expect(shouldAutoAnalyze({ ...base, mode: "autonomous" }, 2000, 10)).toBe(true);
  });

  it("promotionToRollBack: ≥2 critical failures inside 30min of the LAST promotion", () => {
    const history: HistoryRecord[] = [
      { id: "h1", at: 1000, signature: "s1", title: "t1", outcome: "promoted", evidenceCount: 5 },
    ];
    // one failure — not enough
    expect(promotionToRollBack(history, [ev("build-failure", 2000)], 3000)).toBeNull();
    // two failures inside the window — rollback
    expect(promotionToRollBack(history, [ev("build-failure", 2000), ev("debug-worse", 2500)], 3000)?.id).toBe("h1");
    // outside the window — nothing
    expect(promotionToRollBack(history, [ev("build-failure", 2000), ev("debug-worse", 2500)], 1000 + 31 * 60 * 1000)).toBeNull();
    // already rolled back — never twice
    const rolled = [...history, { id: "h2", at: 2600, signature: "s1", title: "t1", outcome: "rolled-back" as const, evidenceCount: 5 }];
    expect(promotionToRollBack(rolled, [ev("build-failure", 2700), ev("debug-worse", 2800)], 3000)).toBeNull();
    // failures BEFORE the promotion don't count
    expect(promotionToRollBack(history, [ev("build-failure", 500), ev("debug-worse", 600)], 3000)).toBeNull();
  });
});
