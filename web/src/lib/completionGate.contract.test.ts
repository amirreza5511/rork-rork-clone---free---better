import { describe, test, expect } from "vitest";
import { evaluateCompletionClaim, buildCompletionGateInstruction, containsCompletionClaim } from "@/lib/completionGate";

describe("Critical Reliability Sprint — Priority 8 — completionGate (web)", () => {
  test("blocks completion when no evidence was gathered", () => {
    const verdict = evaluateCompletionClaim({ build: null, functional: null });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasons.length).toBeGreaterThan(0);
  });

  test("blocks completion when build verification failed", () => {
    const verdict = evaluateCompletionClaim({ build: { status: "failed", label: "x", detail: "runtime error" }, functional: null });
    expect(verdict.allowed).toBe(false);
  });

  test("blocks completion when a real functional wiring error exists", () => {
    const verdict = evaluateCompletionClaim({
      build: { status: "passed", label: "x", detail: "ok" },
      functional: [{ file: "a.tsx", interactiveCount: 1, findings: [{ file: "a.tsx", element: "onClick", severity: "error", detail: "stub" }] }],
    });
    expect(verdict.allowed).toBe(false);
  });

  test("allows completion when real evidence is clean", () => {
    const verdict = evaluateCompletionClaim({ build: { status: "passed", label: "x", detail: "ok" }, functional: [] });
    expect(verdict.allowed).toBe(true);
  });

  test("detects completion-claim words in text", () => {
    expect(containsCompletionClaim("This is Done and Verified")).toBe(true);
    expect(containsCompletionClaim("still working on it")).toBe(false);
  });

  test("builds an instruction forbidding the claim when not allowed", () => {
    const verdict = evaluateCompletionClaim({ build: null, functional: null });
    const instruction = buildCompletionGateInstruction(verdict);
    expect(instruction).toContain("DO NOT say");
  });
});
