/**
 * AUN2 — PERMANENT LATENCY CEILING regression tests (web).
 *
 * These exist because of a REAL production bug this change caused and fixed:
 * every one of the eleven deliberation domains held its OWN budget (up to 4
 * model calls / 45s each), so a single chat turn could serialize eight or more
 * budgets before emitting its first token. The engine was reasoning correctly
 * and the chat was still unusable — from the user's seat, "not working at all".
 *
 * The fix is a per-turn ledger shared by every domain. These tests lock it in:
 * a turn can never spend more than the turn ceiling no matter how many
 * decisions run, and domains that run after the pot is empty degrade HONESTLY
 * to their deterministic fallback rather than extending the turn.
 */
import { describe, expect, it } from "vitest";
import {
  deliberate,
  createTurnLedger,
  turnLedgerExhausted,
  TURN_MAX_MODEL_CALLS,
  TURN_MAX_MS,
  ALL_DELIBERATION_DOMAINS,
  type DeliberationInput,
} from "@/lib/reasoningCore/deliberation";
import { evidence as ev, DELIBERATION_CALL_TIMEOUT_MS } from "@/lib/reasoningCore/deliberationWiring";

/** A transport that always answers, so ONLY the budget can stop the loop. */
function countingTransport(): { complete: (p: string) => Promise<string>; count: () => number } {
  let count = 0;
  return {
    count: () => count,
    complete: async (prompt: string) => {
      count += 1;
      if (prompt.includes("MATERIALLY DIFFERENT candidate approaches")) {
        return JSON.stringify({
          candidates: [
            { approach: "a genuinely distinct first approach with real tradeoffs", assumptions: ["a1"], sacrifices: ["s1"], mappedOption: "patch" },
            { approach: "a materially different second approach for the same goal", assumptions: ["a2"], sacrifices: ["s2"], mappedOption: "refactor" },
          ],
        });
      }
      return JSON.stringify({
        critiques: [{ candidateId: "r1c1", dimension: "design_quality", severity: "minor", finding: "acceptable", blocking: false }],
        comparisons: [{ candidateId: "r1c1", verdict: "strongest overall", strengths: ["clear"], weaknesses: [] }],
        winner: "r1c1",
        winningReason: "best fit for the project's real purpose",
        confidence: 0.8,
      });
    },
  };
}

function input(domain: DeliberationInput["domain"], overrides: Partial<DeliberationInput> = {}): DeliberationInput {
  return {
    domain,
    requestText: "build me a booking site for my dental clinic",
    evidence: [ev("project_files", "projectIndex", "the project has no files yet")],
    invalidatedDirections: [],
    vetoes: [],
    deterministicFallback: { chosen: "patch", mappedOption: "patch", reason: "file-count arithmetic" },
    ...overrides,
  };
}

describe("AUN2 turn budget — one turn can never serialize eleven separate budgets", () => {
  it("caps TOTAL model calls across ALL eleven domains at the turn ceiling", async () => {
    const t = countingTransport();
    const ledger = createTurnLedger(0, { maxModelCalls: TURN_MAX_MODEL_CALLS, maxMs: 10 ** 9 });

    for (const domain of ALL_DELIBERATION_DOMAINS) {
      await deliberate(input(domain, { turnLedger: ledger }), { complete: t.complete, now: () => 0 });
    }

    // Without the shared ledger this would be ~11 domains x up to 4 calls.
    expect(t.count()).toBeLessThanOrEqual(TURN_MAX_MODEL_CALLS);
    expect(ledger.modelCallsUsed).toBeLessThanOrEqual(TURN_MAX_MODEL_CALLS);
  });

  it("domains that run after the pot is empty degrade honestly, not silently", async () => {
    const t = countingTransport();
    const ledger = createTurnLedger(0, { maxModelCalls: 2, maxMs: 10 ** 9 });

    const first = await deliberate(input("intent_interpretation", { turnLedger: ledger }), { complete: t.complete, now: () => 0 });
    const later = await deliberate(input("execution_strategy", { turnLedger: ledger }), { complete: t.complete, now: () => 0 });

    expect(first.source).toBe("deliberated");
    // The later domain got nothing from the pot, so it must say so.
    expect(later.source).toBe("deterministic_fallback");
    expect(later.trace.budget.stoppedBy).toBe("turn_budget_exhausted");
    expect(later.chosen).toBe("patch");
    expect(later.trace.candidates).toEqual([]);
    expect(later.trace.winningReason).toContain("deterministic");
  });

  it("the turn's wall-clock ceiling also stops further spending", async () => {
    const t = countingTransport();
    const ledger = createTurnLedger(0, { maxModelCalls: 999, maxMs: 1000 });
    let clock = 0;

    const d = await deliberate(input("planning", { turnLedger: ledger }), {
      complete: t.complete,
      now: () => {
        clock += 5000; // the turn has already blown past its wall clock
        return clock;
      },
    });

    expect(d.source).toBe("deterministic_fallback");
    expect(d.trace.budget.stoppedBy).toBe("turn_budget_exhausted");
  });

  it("exposes an honest exhaustion predicate", () => {
    const ledger = createTurnLedger(0, { maxModelCalls: 1, maxMs: 100 });
    expect(turnLedgerExhausted(ledger, 0)).toBe(false);
    expect(turnLedgerExhausted(ledger, 500)).toBe(true); // time
    ledger.modelCallsUsed = 1;
    expect(turnLedgerExhausted(ledger, 0)).toBe(true); // calls
  });

  it("keeps a single model call time-boxed well under the transport's 90s stall ceiling", () => {
    expect(DELIBERATION_CALL_TIMEOUT_MS).toBeLessThan(90_000);
    // A whole turn of deliberation must fit inside normal chat latency.
    expect(TURN_MAX_MS).toBeLessThanOrEqual(30_000);
  });

  it("a hung provider degrades to the deterministic result instead of freezing the turn", async () => {
    // Never resolves — exactly the failure mode the 90s transport stall allowed.
    const hung = () => new Promise<string>(() => {});
    const { decideByDeliberation } = await import("@/lib/reasoningCore/deliberationWiring");

    const started = Date.now();
    const d = await decideByDeliberation(
      "architecture_selection",
      {
        projectId: "latency-test",
        requestText: "build me a booking site",
        deps: { complete: hung },
        perCallTimeoutMs: 60,
      },
      [ev("project_files", "projectIndex", "no files yet")],
      { chosen: "patch", mappedOption: "patch", reason: "deterministic sizing" },
    );

    expect(Date.now() - started).toBeLessThan(3000);
    expect(d.source).toBe("deterministic_fallback");
    expect(d.trace.budget.stoppedBy).toBe("model_unavailable");
  });
});

/**
 * CIRCUIT BREAKER regression tests.
 *
 * The user reported chat "not working at all" a SECOND time after the ledger
 * landed, and the ledger was not the whole bug. When the gateway returns 5xx
 * (real ai-gateway logs show 500/520 responses taking 11-46s), EVERY remaining
 * domain independently re-walked the same already-proven-broken provider chain,
 * each paying the stall ceiling again. Worse, the failure LOWERED understanding
 * confidence, which made the turn "non-trivial", which caused MORE model calls
 * against the dead transport — a broken model produced more work, not less.
 */
describe("AUN2 transport circuit breaker — a dead model must cost ONE failure, not eleven", () => {
  it("stops calling the transport for the rest of the turn after the first failure", async () => {
    let attempts = 0;
    const dead = async (): Promise<string> => {
      attempts += 1;
      throw new Error("AI request failed (520)");
    };
    const ledger = createTurnLedger(0, { maxModelCalls: 99, maxMs: 10 ** 9 });

    const results = [];
    for (const domain of ALL_DELIBERATION_DOMAINS) {
      results.push(await deliberate(input(domain, { turnLedger: ledger }), { complete: dead, now: () => 0 }));
    }

    // The whole point: one failed round-trip for the turn, not one per domain.
    expect(attempts).toBe(1);
    expect(ledger.transportFailed).toBe(true);
    // And every domain still produced an honest, usable answer.
    expect(results).toHaveLength(ALL_DELIBERATION_DOMAINS.length);
    for (const r of results) {
      expect(r.source).toBe("deterministic_fallback");
      expect(r.chosen).toBe("patch");
      expect(r.trace.budget.stoppedBy).toBe("model_unavailable");
      expect(r.trace.candidates).toEqual([]);
    }
  });

  it("a pre-tripped breaker means zero network attempts (understanding already failed)", async () => {
    let attempts = 0;
    const transport = async (): Promise<string> => {
      attempts += 1;
      return "{}";
    };
    const ledger = createTurnLedger(0);
    // This is what the pipeline does when runUnderstanding's call already failed.
    ledger.transportFailed = true;

    const d = await deliberate(input("intent_interpretation", { turnLedger: ledger }), { complete: transport, now: () => 0 });

    expect(attempts).toBe(0);
    expect(d.source).toBe("deterministic_fallback");
    expect(d.trace.budget.stoppedBy).toBe("model_unavailable");
  });

  it("a healthy transport is never short-circuited", async () => {
    const t = countingTransport();
    const ledger = createTurnLedger(0, { maxModelCalls: 99, maxMs: 10 ** 9 });

    const d = await deliberate(input("planning", { turnLedger: ledger }), { complete: t.complete, now: () => 0 });

    expect(ledger.transportFailed).toBe(false);
    expect(d.source).toBe("deliberated");
    expect(t.count()).toBeGreaterThan(0);
  });

  it("exhaustion predicate treats a failed transport as exhausted", () => {
    const ledger = createTurnLedger(0, { maxModelCalls: 99, maxMs: 10 ** 9 });
    expect(turnLedgerExhausted(ledger, 0)).toBe(false);
    ledger.transportFailed = true;
    expect(turnLedgerExhausted(ledger, 0)).toBe(true);
  });
});
