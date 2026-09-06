/**
 * Regression tests for the Phase 1 RECOVERY-ORDER FIX.
 *
 * Contract pinned here (the bug: a reload used to mark EVERY running queue
 * item Failed, even when its build kept running on the companion server):
 *  - Queue items record their server job link the moment a server build starts
 *  - Reload recovery asks the SERVER before judging an item:
 *      queued/running → item stays Running and reattaches (never restarted)
 *      completed      → reconciled & committed exactly once → Completed
 *      failed         → Failed with the server's real error
 *      cancelled      → Cancelled
 *      job unknown    → honest "result unknown"
 *  - "result unknown" ONLY without a server link or when the server lost the job
 *  - Recovery blocks scheduling — nothing starts until every verdict is in
 *  - Server unreachable → item stays visibly "checking…", re-checked, NOT failed
 *  - No duplicate execution after refresh: a recovered item is never re-run;
 *    Retry Failed is explicit, clears the job link, and counts the retry
 */
import { describe, expect, it } from "vitest";

import type { PromptQueue } from "@/lib/promptQueue";
import {
  addPrompt,
  addRunningItem,
  afterItemFinished,
  clearCompleted,
  emptyQueue,
  finishItemByServerJob,
  hasRecoveringItems,
  nextQueueItem,
  queueRecoveryVerdict,
  recoverQueueOnLoad,
  resolveRecovery,
  retryFailed,
  setItemServerJob,
  setItemStatus,
} from "@/lib/promptQueue";
import { bootRecoveryAction, duplicateDecision } from "@/lib/serverJobs";

function queueWith(prompts: string[]): PromptQueue {
  let q = { ...emptyQueue(), running: true };
  for (const p of prompts) q = addPrompt(q, p);
  return q;
}

/** A queue whose first item is running WITH a server job link, then reloaded. */
function reloadedServerQueue(): PromptQueue {
  let q = queueWith(["build a shop", "add a cart"]);
  q = setItemStatus(q, q.items[0].id, "running");
  q = setItemServerJob(q, q.items[0].id, "sj_1");
  return recoverQueueOnLoad(q);
}

describe("server job link", () => {
  it("records the server job id + an explicit log line on the item", () => {
    let q = queueWith(["a"]);
    q = setItemServerJob(q, q.items[0].id, "sj_9");
    expect(q.items[0].serverJobId).toBe("sj_9");
    expect(q.items[0].logs.some((l) => l.includes("sj_9"))).toBe(true);
  });

  it("maps server status → recovery verdict (missing ONLY for a 404, never for network errors)", () => {
    expect(queueRecoveryVerdict("queued")).toBe("reattach");
    expect(queueRecoveryVerdict("running")).toBe("reattach");
    expect(queueRecoveryVerdict("completed")).toBe("completed");
    expect(queueRecoveryVerdict("failed")).toBe("failed");
    expect(queueRecoveryVerdict("cancelled")).toBe("cancelled");
    expect(queueRecoveryVerdict(null)).toBe("missing");
  });
});

describe("reload during a running SERVER job (the fixed bug)", () => {
  it("keeps the item Running in a checking state instead of failing it", () => {
    const q = reloadedServerQueue();
    expect(q.items[0].status).toBe("running");
    expect(q.items[0].recovering).toBe(true);
    expect(q.items[0].error).toBeUndefined();
    expect(hasRecoveringItems(q)).toBe(true);
  });

  it("blocks ALL scheduling until the server verdict is in", () => {
    const q = reloadedServerQueue();
    // 2nd item is waiting and the engine is on — but nothing may start.
    expect(q.items[1].status).toBe("waiting");
    expect(q.running).toBe(true);
    expect(nextQueueItem(q)).toBeNull();
  });

  it("server says still running → item stays Running, reattached, never re-run", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, queueRecoveryVerdict("running"));
    expect(q.items[0].status).toBe("running");
    expect(q.items[0].recovering).toBeUndefined();
    expect(q.items[0].logs.some((l) => l.includes("reattach"))).toBe(true);
    // a Running item still blocks the scheduler — no duplicate build can start
    expect(nextQueueItem(q)).toBeNull();
  });

  it("reload WITHOUT a server link still fails honestly with 'result unknown' (in-browser stream died with the page)", () => {
    let q = queueWith(["a", "b"]);
    q = setItemStatus(q, q.items[0].id, "running");
    const recovered = recoverQueueOnLoad(q);
    expect(recovered.items[0].status).toBe("failed");
    expect(recovered.items[0].error).toContain("result unknown");
    expect(nextQueueItem(recovered)?.prompt).toBe("b");
  });
});

describe("reload after the server job finished while the page was closed", () => {
  it("completed on server → item stays Running while the result is collected, then Completed via the reattach flow", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, queueRecoveryVerdict("completed"));
    // still Running — the reattach flow commits ONCE, then lands the verdict:
    expect(q.items[0].status).toBe("running");
    q = finishItemByServerJob(q, "sj_1", "success");
    expect(q.items[0].status).toBe("completed");
    // now (and only now) the next item may start
    expect(nextQueueItem(q)?.prompt).toBe("add a cart");
  });

  it("commit is exactly-once at the queue level: a second finish for the same job is a no-op", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, "completed");
    q = finishItemByServerJob(q, "sj_1", "success");
    const finishedAt = q.items[0].finishedAt;
    const again = finishItemByServerJob(q, "sj_1", "success");
    expect(again).toBe(q);
    expect(again.items[0].finishedAt).toBe(finishedAt);
  });

  it("failed on server → Failed with the server's REAL error", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, "failed", "every provider returned 429");
    expect(q.items[0].status).toBe("failed");
    expect(q.items[0].error).toBe("every provider returned 429");
    expect(q.items[0].recovering).toBeUndefined();
  });

  it("cancelled on server → Cancelled (not Failed)", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, "cancelled");
    expect(q.items[0].status).toBe("cancelled");
  });

  it("server no longer knows the job → honest 'result unknown'", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, queueRecoveryVerdict(null));
    expect(q.items[0].status).toBe("failed");
    expect(q.items[0].error).toContain("result unknown");
    expect(q.items[0].error).toContain("sj_1");
  });
});

describe("server unreachable during recovery", () => {
  it("keeps the item visibly checking — NOT failed — and marks the check time for the re-check", () => {
    let q = reloadedServerQueue();
    const before = q.items[0].lastCheckedAt;
    q = resolveRecovery(q, q.items[0].id, "unreachable");
    expect(q.items[0].status).toBe("running");
    expect(q.items[0].recovering).toBe(true);
    expect(q.items[0].lastCheckedAt).not.toBe(before);
    expect(nextQueueItem(q)).toBeNull();
  });

  it("repeated unreachable checks do not spam duplicate log lines", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, "unreachable");
    const logCount = q.items[0].logs.length;
    q = resolveRecovery(q, q.items[0].id, "unreachable");
    expect(q.items[0].logs.length).toBe(logCount);
  });

  it("resolveRecovery is a no-op for items that are not recovering", () => {
    let q = queueWith(["a"]);
    q = setItemStatus(q, q.items[0].id, "running");
    const resolved = resolveRecovery(q, q.items[0].id, "failed", "x");
    expect(resolved.items[0].status).toBe("running");
  });
});

describe("companion restart recovery", () => {
  it("server resumes queued/running jobs on boot; the queue simply reattaches (verdict 'reattach')", () => {
    // server side (mirrored rule, already pinned in serverJobs.test.ts):
    expect(bootRecoveryAction("running")).toBe("resume");
    expect(bootRecoveryAction("queued")).toBe("resume");
    // queue side: the resumed job reads as running → reattach, item stays Running
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, queueRecoveryVerdict("running"));
    expect(q.items[0].status).toBe("running");
  });
});

describe("no duplicate execution after refresh", () => {
  it("a recovered Running item is never offered to the scheduler again", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, "reattach");
    // even with the engine on and a waiting item behind it:
    expect(nextQueueItem(q)).toBeNull();
    // duplicate server creates reuse the existing job (idempotency key = job id):
    expect(duplicateDecision("running")).toBe("reuse");
    expect(duplicateDecision(undefined)).toBe("create");
  });

  it("Retry Failed is the ONLY re-run path: explicit, clears the job link, counts the retry", () => {
    let q = reloadedServerQueue();
    q = resolveRecovery(q, q.items[0].id, "missing");
    q = retryFailed(q);
    expect(q.items[0].status).toBe("waiting");
    expect(q.items[0].serverJobId).toBeUndefined();
    expect(q.items[0].retryCount).toBe(1);
    q = setItemStatus(q, q.items[0].id, "failed");
    q = retryFailed(q);
    expect(q.items[0].retryCount).toBe(2);
  });
});

describe("manual builds in the queue + Clear done", () => {
  it("a manual build appears as the RUNNING item and blocks the scheduler like any other run", () => {
    let q = queueWith(["queued later"]);
    q = addRunningItem(q, "qm_1", "build a landing page");
    expect(q.items[1].status).toBe("running");
    expect(nextQueueItem(q)).toBeNull();
    q = afterItemFinished(q, "qm_1", "success");
    expect(q.items[1].status).toBe("completed");
    expect(nextQueueItem(q)?.prompt).toBe("queued later");
  });

  it("addRunningItem is idempotent per id and ignores empty prompts", () => {
    let q = emptyQueue();
    q = addRunningItem(q, "qm_1", "x");
    q = addRunningItem(q, "qm_1", "x");
    q = addRunningItem(q, "qm_2", "   ");
    expect(q.items).toHaveLength(1);
  });

  it("Clear done removes ONLY completed items", () => {
    let q = queueWith(["a", "b", "c", "d"]);
    q = setItemStatus(q, q.items[0].id, "completed");
    q = setItemStatus(q, q.items[1].id, "failed");
    q = setItemStatus(q, q.items[2].id, "running");
    const cleared = clearCompleted(q);
    expect(cleared.items.map((i) => i.status)).toEqual(["failed", "running", "waiting"]);
    // no completed items → same object, no pointless state churn
    expect(clearCompleted(cleared)).toBe(cleared);
  });
});
