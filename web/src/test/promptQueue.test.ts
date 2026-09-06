/**
 * Regression tests for the PROMPT QUEUE patch.
 *
 * Contract pinned here:
 *  - FIFO order, one runnable item at a time, paused items skipped
 *  - Running items cannot be removed; drag & drop reorder is a pure index move
 *  - Verdict mapping: success→completed, failed→failed, cancelled→cancelled
 *  - Failed items do NOT stop the queue unless stopOnFailure is on;
 *    cancelled (skip) NEVER stops the queue
 *  - "Run Selected Only" runs exactly one item then pauses the engine
 *  - Reload recovery marks a running item FAILED ("result unknown") — it is
 *    never silently re-run
 *  - Stats: remaining count, progress %, ETA from average completed duration
 */
import { describe, expect, it } from "vitest";

import type { PromptQueue } from "@/lib/promptQueue";
import {
  DEFAULT_PROMPT_DURATION_MS,
  addPrompt,
  afterItemFinished,
  appendItemLog,
  cancelQueue,
  editPrompt,
  emptyQueue,
  formatEta,
  nextQueueItem,
  queueStats,
  recoverQueueOnLoad,
  removePrompt,
  reorderQueue,
  retryFailed,
  runSelectedOnly,
  setItemStatus,
  togglePauseItem,
} from "@/lib/promptQueue";

function queueWith(prompts: string[]): PromptQueue {
  let q = { ...emptyQueue(), running: true };
  for (const p of prompts) q = addPrompt(q, p);
  return q;
}

describe("add / remove / reorder", () => {
  it("adds prompts as waiting, in FIFO order, ignoring empty text", () => {
    let q = queueWith(["a", "b"]);
    q = addPrompt(q, "   ");
    expect(q.items.map((i) => i.prompt)).toEqual(["a", "b"]);
    expect(q.items.every((i) => i.status === "waiting")).toBe(true);
    expect(new Set(q.items.map((i) => i.id)).size).toBe(2);
  });

  it("removes waiting items but refuses to remove a RUNNING item", () => {
    let q = queueWith(["a", "b"]);
    q = setItemStatus(q, q.items[0].id, "running");
    const runningId = q.items[0].id;
    expect(removePrompt(q, runningId).items).toHaveLength(2);
    expect(removePrompt(q, q.items[1].id).items.map((i) => i.prompt)).toEqual(["a"]);
  });

  it("reorders by index (drag & drop) and ignores out-of-range moves", () => {
    const q = queueWith(["a", "b", "c"]);
    expect(reorderQueue(q, 2, 0).items.map((i) => i.prompt)).toEqual(["c", "a", "b"]);
    expect(reorderQueue(q, 0, 2).items.map((i) => i.prompt)).toEqual(["b", "c", "a"]);
    expect(reorderQueue(q, 5, 0)).toBe(q);
    expect(reorderQueue(q, 0, 0)).toBe(q);
  });
});

describe("edit prompt (honesty: never rewrite what already ran)", () => {
  it("edits waiting, paused, failed and cancelled items and logs the edit", () => {
    let q = queueWith(["old text", "b", "c", "d"]);
    q = setItemStatus(q, q.items[1].id, "paused");
    q = setItemStatus(q, q.items[2].id, "failed");
    q = setItemStatus(q, q.items[3].id, "cancelled");
    for (const idx of [0, 1, 2, 3]) {
      q = editPrompt(q, q.items[idx].id, `new ${idx}`);
      expect(q.items[idx].prompt).toBe(`new ${idx}`);
      expect(q.items[idx].logs.some((l) => l.includes("prompt edited"))).toBe(true);
    }
  });

  it("REFUSES to edit running and completed items", () => {
    let q = queueWith(["a", "b"]);
    q = setItemStatus(q, q.items[0].id, "running");
    q = setItemStatus(q, q.items[1].id, "completed");
    q = editPrompt(q, q.items[0].id, "changed");
    q = editPrompt(q, q.items[1].id, "changed");
    expect(q.items.map((i) => i.prompt)).toEqual(["a", "b"]);
  });

  it("ignores empty text and identical text (no phantom edit log)", () => {
    const q = queueWith(["a"]);
    expect(editPrompt(q, q.items[0].id, "   ")).toBe(q);
    const same = editPrompt(q, q.items[0].id, "a");
    expect(same.items[0].logs.some((l) => l.includes("prompt edited"))).toBe(false);
  });

  it("an edited failed item re-runs with the NEW text after Retry Failed", () => {
    let q = queueWith(["broken prompt"]);
    q = setItemStatus(q, q.items[0].id, "failed");
    q = editPrompt(q, q.items[0].id, "fixed prompt");
    q = retryFailed(q);
    expect(q.items[0].status).toBe("waiting");
    expect(nextQueueItem(q)?.prompt).toBe("fixed prompt");
  });
});

describe("FIFO scheduler", () => {
  it("returns the first WAITING item, skipping paused ones", () => {
    let q = queueWith(["a", "b", "c"]);
    q = togglePauseItem(q, q.items[0].id);
    expect(nextQueueItem(q)?.prompt).toBe("b");
  });

  it("returns null when the queue engine is paused", () => {
    const q = { ...queueWith(["a"]), running: false };
    expect(nextQueueItem(q)).toBeNull();
  });

  it("Run Selected Only targets exactly that item, even if not first", () => {
    let q = queueWith(["a", "b", "c"]);
    q = runSelectedOnly(q, q.items[2].id);
    expect(nextQueueItem(q)?.prompt).toBe("c");
  });
});

describe("verdicts & queue continuation", () => {
  it("success → completed and the NEXT item becomes runnable", () => {
    let q = queueWith(["a", "b"]);
    q = setItemStatus(q, q.items[0].id, "running");
    q = afterItemFinished(q, q.items[0].id, "success");
    expect(q.items[0].status).toBe("completed");
    expect(q.running).toBe(true);
    expect(nextQueueItem(q)?.prompt).toBe("b");
  });

  it("failure does NOT stop the queue by default", () => {
    let q = queueWith(["a", "b"]);
    q = setItemStatus(q, q.items[0].id, "running");
    q = afterItemFinished(q, q.items[0].id, "failed");
    expect(q.items[0].status).toBe("failed");
    expect(q.running).toBe(true);
    expect(nextQueueItem(q)?.prompt).toBe("b");
  });

  it("failure PAUSES the queue when stopOnFailure is on", () => {
    let q = { ...queueWith(["a", "b"]), stopOnFailure: true };
    q = setItemStatus(q, q.items[0].id, "running");
    q = afterItemFinished(q, q.items[0].id, "failed");
    expect(q.running).toBe(false);
    expect(nextQueueItem(q)).toBeNull();
  });

  it("cancelled (Skip Current) never stops the queue, even with stopOnFailure", () => {
    let q = { ...queueWith(["a", "b"]), stopOnFailure: true };
    q = setItemStatus(q, q.items[0].id, "running");
    q = afterItemFinished(q, q.items[0].id, "cancelled");
    expect(q.items[0].status).toBe("cancelled");
    expect(q.running).toBe(true);
    expect(nextQueueItem(q)?.prompt).toBe("b");
  });

  it("Run Selected Only pauses the engine after its single item", () => {
    let q = queueWith(["a", "b"]);
    q = runSelectedOnly(q, q.items[1].id);
    q = setItemStatus(q, q.items[1].id, "running");
    q = afterItemFinished(q, q.items[1].id, "success");
    expect(q.items[1].status).toBe("completed");
    expect(q.running).toBe(false);
    expect(q.selectedOnly).toBeNull();
  });
});

describe("retry / cancel / pause", () => {
  it("Retry Failed re-queues failed AND cancelled items in place", () => {
    let q = queueWith(["a", "b", "c"]);
    q = setItemStatus(q, q.items[0].id, "failed");
    q = setItemStatus(q, q.items[1].id, "cancelled");
    q = retryFailed(q);
    expect(q.items.map((i) => i.status)).toEqual(["waiting", "waiting", "waiting"]);
    expect(q.items.map((i) => i.prompt)).toEqual(["a", "b", "c"]);
  });

  it("Cancel Queue cancels waiting+paused items and turns the engine off", () => {
    let q = queueWith(["a", "b", "c"]);
    q = setItemStatus(q, q.items[0].id, "running");
    q = togglePauseItem(q, q.items[2].id);
    q = cancelQueue(q);
    expect(q.running).toBe(false);
    expect(q.items.map((i) => i.status)).toEqual(["running", "cancelled", "cancelled"]);
  });

  it("togglePauseItem flips waiting⇄paused and leaves finished items alone", () => {
    let q = queueWith(["a", "b"]);
    q = setItemStatus(q, q.items[1].id, "completed");
    q = togglePauseItem(q, q.items[0].id);
    expect(q.items[0].status).toBe("paused");
    q = togglePauseItem(q, q.items[0].id);
    expect(q.items[0].status).toBe("waiting");
    expect(togglePauseItem(q, q.items[1].id).items[1].status).toBe("completed");
  });
});

describe("reload recovery (honesty rule)", () => {
  it("marks a running item FAILED with 'result unknown' — never re-runs it", () => {
    let q = queueWith(["a", "b"]);
    q = setItemStatus(q, q.items[0].id, "running");
    const recovered = recoverQueueOnLoad(q);
    expect(recovered.items[0].status).toBe("failed");
    expect(recovered.items[0].error).toContain("result unknown");
    expect(recovered.items[0].logs.some((l) => l.includes("interrupted by page reload"))).toBe(true);
    expect(recovered.items[1].status).toBe("waiting");
    // engine state survives — the queue continues with the NEXT item, not a re-run
    expect(nextQueueItem(recovered)?.prompt).toBe("b");
  });

  it("leaves untouched queues untouched", () => {
    const q = queueWith(["a"]);
    expect(recoverQueueOnLoad(q).items[0].status).toBe("waiting");
  });
});

describe("logs, stats & ETA", () => {
  it("caps per-item logs at 80 lines", () => {
    let q = queueWith(["a"]);
    for (let i = 0; i < 100; i += 1) q = appendItemLog(q, q.items[0].id, `line ${i}`);
    expect(q.items[0].logs).toHaveLength(80);
    expect(q.items[0].logs[79]).toBe("line 99");
  });

  it("computes remaining, progress % and default ETA", () => {
    let q = queueWith(["a", "b", "c", "d"]);
    q = setItemStatus(q, q.items[0].id, "completed");
    q = setItemStatus(q, q.items[1].id, "failed");
    const stats = queueStats(q);
    expect(stats.total).toBe(4);
    expect(stats.completed).toBe(1);
    expect(stats.failed).toBe(1);
    expect(stats.remaining).toBe(2);
    expect(stats.progressPct).toBe(50);
    expect(stats.etaMs).toBe(2 * DEFAULT_PROMPT_DURATION_MS);
  });

  it("ETA uses the average duration of completed items when samples exist", () => {
    let q = queueWith(["a", "b", "c"]);
    q = {
      ...q,
      items: q.items.map((i, idx) =>
        idx === 0 ? { ...i, status: "completed" as const, startedAt: 1_000, finishedAt: 31_000 } : i,
      ),
    };
    expect(queueStats(q).etaMs).toBe(2 * 30_000);
  });

  it("formats ETA for humans", () => {
    expect(formatEta(0)).toBe("0s");
    expect(formatEta(45_000)).toBe("~45s");
    expect(formatEta(200_000)).toBe("~3m 20s");
    expect(formatEta(3_900_000)).toBe("~1h 05m");
  });
});
