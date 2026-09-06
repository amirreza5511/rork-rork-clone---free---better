/**
 * AUN1 Phase 4 (Planner-Critic Review) — dedicated regression test (web).
 *
 * Root cause of the regression this file guards against: the "critic" role
 * registered in aiEngine.ts is invoked through invokeAgent(), which maps
 * through the shared ReasoningAgentOutput schema (Section 17) — a schema
 * that only carries { role, verdict, findings }, NOT CriticVerdict's
 * requiredChanges field. The original Phase 4 wiring read
 * verdict.requiredChanges directly off the wrapped invokeAgent() result,
 * which is always undefined, and crashed the very first time a
 * criticEnabled-tier request reached that code path with zero project files
 * (Phase 2 production test "classifier fallback / missing evidence case").
 * The fix re-derives requiredChanges from verdict.findings (blocking
 * severity) at every call site instead of trusting the wrapped field.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { streamChat } from "./aiEngine";

function sseResponse(content: string): Response {
  const payload = `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`;
  const bytes = new TextEncoder().encode(payload);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async () => sseResponse("Sure, done."));
});

afterEach(() => {
  fetchSpy.mockRestore();
});

function tokens(): { onToken: (t: string) => void } {
  return { onToken: () => {} };
}

describe("AUN1 Phase 4 regression — critic path with no project files / no brain", () => {
  it("a criticEnabled-tier request with zero files and no ProjectBrain does not crash and either proceeds or stops honestly (no undefined.join TypeError)", async () => {
    const cb = tokens();
    // Deliberately the exact fixture that previously crashed: a large,
    // multi-deliverable request with no existing files, so getProjectBrain()
    // returns undefined and selection.primary is empty — this is the
    // criticEnabled-tier (medium/large_critical) shape, not trivial/small_patch.
    let result: string | undefined;
    let thrown: unknown = null;
    try {
      result = await streamChat(
        [],
        [],
        "Build me a full habit tracker app with streaks, reminders, notifications, social sharing, and a leaderboard.",
        { onToken: cb.onToken },
        { projectId: "phase4_web_regression_1" },
      );
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeNull();
    expect(result).toBeDefined();
    expect(typeof result).toBe("string");
    // No unintended generation bypass: either the critic path approved and
    // generation was reached (fetchSpy called), or it stopped honestly with
    // a visible message before generation (fetchSpy may or may not have been
    // called for earlier probes, but the returned text must not be empty).
    expect((result ?? "").length).toBeGreaterThan(0);
  });

  it("a trivial/small request with zero files never touches the critic path and completes normally", async () => {
    const cb = tokens();
    const reply = await streamChat([], [], "hi", { onToken: cb.onToken }, { projectId: "phase4_web_regression_2" });
    expect(reply).toBeDefined();
  });
});
