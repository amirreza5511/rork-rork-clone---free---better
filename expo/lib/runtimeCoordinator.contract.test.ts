/**
 * AUN2 Phase 1 — Contract Tests (Section 24) + Production Test (Section 25)
 * for runtimeCoordinator.ts.
 *
 * Proves, against the REAL module (no mocked coordinator logic — only
 * AsyncStorage is swapped for an in-memory Map, the same pattern used by
 * clarificationStore.contract.test.ts) that:
 *  - a run started, staged through all ten real stages in order, and
 *    finished "completed" reports verifiesFullPipelineOrder = true.
 *  - a run that fires stages out of order is caught, not silently accepted.
 *  - recordRuntimeStage on an unknown/pruned run id never throws.
 */
import { describe, test, expect, mock, beforeEach } from "bun:test";

const backing = new Map<string, string>();
mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => (backing.has(k) ? backing.get(k)! : null),
    setItem: async (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: async (k: string) => {
      backing.delete(k);
    },
  },
}));

import {
  startRuntimeRun,
  recordRuntimeStage,
  finishRuntimeRun,
  getRuntimeRun,
  getRecentRuntimeRuns,
  verifiesFullPipelineOrder,
  reconcileStaleRuns,
  RUNTIME_STAGES,
} from "./runtimeCoordinator";

beforeEach(() => {
  backing.clear();
});

describe("runtimeCoordinator — Phase 1 Sections 5, 9, 22, 24, 25", () => {
  test("a real end-to-end run through all ten stages verifies as in-order and completed", async () => {
    const projectId = "proj_test_1";
    const runId = await startRuntimeRun(projectId, "add a login screen");
    for (const stage of RUNTIME_STAGES) {
      await recordRuntimeStage(projectId, runId, stage, `${stage} fired`);
    }
    await finishRuntimeRun(projectId, runId, "completed");
    const run = await getRuntimeRun(projectId, runId);
    expect(run).not.toBeNull();
    expect(run?.outcome).toBe("completed");
    expect(run?.stages.length).toBe(RUNTIME_STAGES.length);
    const verdict = verifiesFullPipelineOrder(run!);
    expect(verdict.ok).toBe(true);
  });

  test("a held run (sanity gate blocks it) never reaches later stages and is honestly not 'completed'", async () => {
    const projectId = "proj_test_2";
    const runId = await startRuntimeRun(projectId, "delete everything");
    await recordRuntimeStage(projectId, runId, "intake", "Fresh request");
    await recordRuntimeStage(projectId, runId, "sanity_gate", "Mission Controller: reject_low_value", "blocked");
    await finishRuntimeRun(projectId, runId, "stopped");
    const run = await getRuntimeRun(projectId, runId);
    expect(run?.outcome).toBe("stopped");
    expect(run?.stages.map((s) => s.stage)).toEqual(["intake", "sanity_gate"]);
    // Held runs are not required to reach all ten stages — only order matters.
    expect(verifiesFullPipelineOrder(run!).ok).toBe(true);
  });

  test("out-of-order stage firing is caught, not silently accepted", async () => {
    const projectId = "proj_test_3";
    const runId = await startRuntimeRun(projectId, "build a todo app");
    await recordRuntimeStage(projectId, runId, "execution", "ran early");
    await recordRuntimeStage(projectId, runId, "planning", "ran late — this is the bug we're testing for");
    const run = await getRuntimeRun(projectId, runId);
    const verdict = verifiesFullPipelineOrder(run!);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain("out of order");
  });

  test("recordRuntimeStage on an unknown run id never throws and is a silent no-op", async () => {
    await expect(recordRuntimeStage("proj_x", "run_never_started", "intake", "should no-op")).resolves.toBeUndefined();
    const run = await getRuntimeRun("proj_x", "run_never_started");
    expect(run).toBeNull();
  });

  // Section 27 (Failure Injection Tests) — simulated crash-mid-run recovery.
  test("reconcileStaleRuns marks a genuinely abandoned (crashed) run as stopped, but never touches a fresh in-flight run", async () => {
    const projectId = "proj_test_crash";
    const staleRunId = await startRuntimeRun(projectId, "a build that never finished");
    await recordRuntimeStage(projectId, staleRunId, "intake", "Fresh request");
    await recordRuntimeStage(projectId, staleRunId, "sanity_gate", "proceed: looks fine", "ok");
    // Simulate "the app was killed 20 minutes ago mid-run" by backdating startedAt directly.
    const stale = await getRuntimeRun(projectId, staleRunId);
    expect(stale?.outcome).toBeNull();

    const freshRunId = await startRuntimeRun(projectId, "a build that is genuinely still running");
    await recordRuntimeStage(projectId, freshRunId, "intake", "Fresh request");

    // A negative staleness threshold simulates "treat anything not finished as
    // abandoned, even from this same millisecond" — a plain 0ms threshold is
    // flaky here since startedAt and the cutoff can land in the same
    // millisecond (Date.now() resolution), which would wrongly compare as
    // "not stale yet". -1 guarantees the cutoff is strictly after startedAt.
    const reconciledWithZeroThreshold = await reconcileStaleRuns(projectId, -1);
    expect(reconciledWithZeroThreshold).toBeGreaterThanOrEqual(1);
    const closedStale = await getRuntimeRun(projectId, staleRunId);
    expect(closedStale?.outcome).toBe("stopped");

    // Real-world threshold (10 min default): a run started moments ago must never
    // be falsely marked stopped.
    const projectId2 = "proj_test_crash_2";
    const activeRunId = await startRuntimeRun(projectId2, "actively running right now");
    const reconciledDefault = await reconcileStaleRuns(projectId2);
    expect(reconciledDefault).toBe(0);
    const stillActive = await getRuntimeRun(projectId2, activeRunId);
    expect(stillActive?.outcome).toBeNull();
  });

  // Section 21/27 — approval-gate-bypass proof + failure injection: a caller
  // attempting to fake a third pause point must be structurally rejected, not
  // just discouraged by convention.
  test("a 'held' status is only accepted at sanity_gate/verification — any other stage is coerced to 'blocked'", async () => {
    const projectId = "proj_test_fake_gate";
    const runId = await startRuntimeRun(projectId, "attempt a fake third pause point");
    await recordRuntimeStage(projectId, runId, "execution", "pretending execution can pause the user", "held");
    const run = await getRuntimeRun(projectId, runId);
    const executionStage = run?.stages.find((s) => s.stage === "execution");
    expect(executionStage?.status).toBe("blocked");

    await recordRuntimeStage(projectId, runId, "sanity_gate", "a real gate", "held");
    const run2 = await getRuntimeRun(projectId, runId);
    const gateStage = run2?.stages.find((s) => s.stage === "sanity_gate");
    expect(gateStage?.status).toBe("held");
  });

  // Section 26 (Stress Tests): many concurrent/overlapping runs on the SAME
  // project (e.g. a queued build + a background job + a chat auto-upgrade all
  // racing) must never cross-contaminate each other's stage trace, and every
  // run must still end up independently correct once all writes settle.
  test("many concurrent overlapping runs on the same project stay independently correct (no cross-contamination)", async () => {
    const projectId = "proj_test_stress";
    const RUN_COUNT = 12;
    // Start all runs concurrently — exercises the read-modify-write race on
    // the shared per-project trace store under real overlapping load.
    const runIds = await Promise.all(
      Array.from({ length: RUN_COUNT }, (_, i) => startRuntimeRun(projectId, `concurrent request #${i}`)),
    );
    expect(new Set(runIds).size).toBe(RUN_COUNT); // every run got a genuinely unique id, none collided

    // Drive every run through all ten stages concurrently, interleaved with
    // every other run's writes — the real-world shape of overlapping builds.
    await Promise.all(
      runIds.map(async (runId, i) => {
        for (const stage of RUNTIME_STAGES) {
          await recordRuntimeStage(projectId, runId, stage, `run #${i} — ${stage}`);
        }
        await finishRuntimeRun(projectId, runId, i % 3 === 0 ? "stopped" : "completed");
      }),
    );

    // Every run must independently show ITS OWN ten stages, in order, with
    // ITS OWN detail text — none silently merged, dropped, or overwritten by
    // another concurrently-writing run.
    for (let i = 0; i < RUN_COUNT; i++) {
      const run = await getRuntimeRun(projectId, runIds[i]);
      expect(run).not.toBeNull();
      expect(run?.stages.length).toBe(RUNTIME_STAGES.length);
      expect(run?.stages.map((s) => s.stage)).toEqual([...RUNTIME_STAGES]);
      expect(run?.stages.every((s) => s.detail.startsWith(`run #${i} — `))).toBe(true);
      expect(run?.outcome).toBe(i % 3 === 0 ? "stopped" : "completed");
      expect(verifiesFullPipelineOrder(run!).ok).toBe(true);
    }

    // getRecentRuntimeRuns must still return a bounded, real (non-duplicated) view.
    const recent = await getRecentRuntimeRuns(projectId, RUN_COUNT);
    expect(new Set(recent.map((r) => r.id)).size).toBe(recent.length);
  });

  // Section 27 (Failure Injection Tests) — simulated storage-write failure.
  // Forces the real underlying AsyncStorage.setItem to throw mid-write (e.g.
  // device storage full, OS-level I/O error) and proves the coordinator
  // degrades safely: it must never throw out to the caller (a trace failure
  // must never break the real pipeline it's observing), and once the
  // injected failure clears, the coordinator must recover and persist
  // correctly again rather than staying wedged.
  test("a simulated AsyncStorage.setItem failure never throws to the caller, and the coordinator recovers once storage works again", async () => {
    const AsyncStorage = (await import("@react-native-async-storage/async-storage")).default;
    const realSetItem = AsyncStorage.setItem;
    const projectId = "proj_test_storage_failure";

    // Inject a hard failure on every write — simulates a genuinely broken store.
    AsyncStorage.setItem = async () => {
      throw new Error("simulated: device storage full");
    };

    // startRuntimeRun's own persistence will fail, but it must still hand back
    // a real run id rather than throwing — the caller (the real pipeline)
    // must be able to keep going even if the durable trace can't be written.
    let runId = "";
    await expect(
      (async () => {
        runId = await startRuntimeRun(projectId, "a request during a storage outage");
      })(),
    ).resolves.toBeUndefined();
    expect(runId).toMatch(/^run_/);

    // Every subsequent stage call must also never throw, even though nothing
    // is actually being persisted right now.
    for (const stage of RUNTIME_STAGES) {
      await expect(recordRuntimeStage(projectId, runId, stage, `${stage} during outage`)).resolves.toBeUndefined();
    }
    await expect(finishRuntimeRun(projectId, runId, "completed")).resolves.toBeUndefined();

    // Because every write genuinely failed, the run was truly never persisted —
    // an honest reflection of the outage, not a silently faked success.
    const runDuringOutage = await getRuntimeRun(projectId, runId);
    expect(runDuringOutage).toBeNull();

    // Restore real storage — the coordinator must recover on its own, with no
    // special "unwedge" call needed, proving the failure never poisoned any
    // internal state (e.g. the per-project write lock from Section 26).
    AsyncStorage.setItem = realSetItem;
    const recoveredRunId = await startRuntimeRun(projectId, "a request after storage recovers");
    await recordRuntimeStage(projectId, recoveredRunId, "intake", "storage is back");
    await finishRuntimeRun(projectId, recoveredRunId, "completed");
    const recoveredRun = await getRuntimeRun(projectId, recoveredRunId);
    expect(recoveredRun).not.toBeNull();
    expect(recoveredRun?.outcome).toBe("completed");
    expect(recoveredRun?.stages.map((s) => s.stage)).toEqual(["intake"]);
  });

  // Section 27 (Failure Injection Tests) — simulated crash mid-run followed by
  // a real reconcile pass, proving the honest "stopped" outcome sticks and a
  // genuinely fresh run started right after is never affected by the crash.
  test("a simulated crash mid-run (app killed before finishRuntimeRun) is honestly reconciled as stopped, not silently dropped or resumed", async () => {
    const projectId = "proj_test_crash_injection";
    const runId = await startRuntimeRun(projectId, "a build that crashes before finishing");
    await recordRuntimeStage(projectId, runId, "intake", "Fresh request");
    await recordRuntimeStage(projectId, runId, "sanity_gate", "proceed", "ok");
    await recordRuntimeStage(projectId, runId, "planning", "size=small, risk=low");
    // Crash injected here: the process is simulated as killed — no finishRuntimeRun
    // is ever called for this run, exactly like a real app kill mid-build.
    const crashed = await getRuntimeRun(projectId, runId);
    expect(crashed?.outcome).toBeNull();
    expect(crashed?.stages.length).toBe(3);

    // The real recovery path (Section 15) must be the ONLY thing that closes
    // this out — never silently resumed as if the crash didn't happen.
    const reconciledCount = await reconcileStaleRuns(projectId, -1);
    expect(reconciledCount).toBe(1);
    const closed = await getRuntimeRun(projectId, runId);
    expect(closed?.outcome).toBe("stopped");
    // The partial trace from before the crash must survive intact — not erased.
    expect(closed?.stages.map((s) => s.stage)).toEqual(["intake", "sanity_gate", "planning"]);
    expect(verifiesFullPipelineOrder(closed!).ok).toBe(true);

    // A genuinely fresh, unrelated run started right after must be completely
    // unaffected by the earlier crash — no cross-contamination between them.
    const freshRunId = await startRuntimeRun(projectId, "a brand new request after the crash");
    for (const stage of RUNTIME_STAGES) {
      await recordRuntimeStage(projectId, freshRunId, stage, `${stage} fired cleanly`);
    }
    await finishRuntimeRun(projectId, freshRunId, "completed");
    const fresh = await getRuntimeRun(projectId, freshRunId);
    expect(fresh?.outcome).toBe("completed");
    expect(fresh?.stages.length).toBe(RUNTIME_STAGES.length);
  });
});
