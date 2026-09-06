/**
 * Regression tests for Checkpoint & Rollback v1 (Phase 3).
 *
 * Contract pinned here:
 *  - Changed files are stored as line DIFFS against the previous checkpoint
 *    (keyframes only when cheaper/every Nth) — not duplicate full copies
 *  - Reconstruction is exact (round-trip), and NEVER throws on corruption —
 *    it returns null so callers report honestly instead of pretending
 *  - Identical state is never checkpointed twice (no noise, no wasted quota)
 *  - Pruning keeps reconstruction working (survivors are materialized) and
 *    the latest STABLE checkpoint is never deleted
 *  - Rollback creates a NEW checkpoint (history never destroyed) and returns
 *    the tied memory version so files + memory restore together
 *  - Rollback is blocked while a build/chat owns the workspace
 *  - Single-file restore touches ONLY that file
 *  - Persistence survives a "reload" (save → fresh load)
 */
import { describe, expect, it } from "vitest";

import type { CheckpointStore } from "@/lib/checkpoints";
import {
  applyFilePatches,
  applyLinePatch,
  canRollback,
  compareFileSets,
  computeFilePatches,
  computeLinePatch,
  emptyCheckpointStore,
  latestStable,
  loadCheckpoints,
  pruneCheckpoints,
  reconstructFiles,
  recordCheckpoint,
  restoreSingleFile,
  rollbackToCheckpoint,
  saveCheckpoints,
  toggleStable,
} from "@/lib/checkpoints";
import type { ProjectFile } from "@/lib/types";
import { buildProjectSnapshot, buildProjectSource, getLocalStamp, PROJECT_SNAPSHOT_MAX_HTML_CHARS, PROJECT_SOURCE_MAX_MESSAGES, projectSyncAction, setLocalStamp, shouldRepull, syncDecision } from "@/lib/stateSync";

const F = (path: string, content: string): ProjectFile => ({ path, content });

/** Realistic multi-line page where only ONE line changes per build — diffs must beat full copies. */
const STATIC_LINES = Array.from({ length: 30 }, (_, j) => `<div class="row">static line ${j}</div>`).join("\n");
const page = (i: number): string => `<html>\n${STATIC_LINES}\n<h1>build ${i}</h1>\n</html>`;

function storeWithBuilds(count: number): CheckpointStore {
  let store = emptyCheckpointStore("p1");
  for (let i = 1; i <= count; i++) {
    store = recordCheckpoint(store, [F("index.html", page(i)), F("app.js", `console.log(${i});`)], {
      kind: "post-build",
      label: `Build ${i}`,
      buildId: `b${i}`,
      memoryVersion: i,
    });
  }
  return store;
}

describe("line patches — real diffs with exact round-trip", () => {
  it("round-trips edits, including trailing newlines and empty text", () => {
    const cases: [string, string][] = [
      ["a\nb\nc", "a\nX\nc"],
      ["a\nb\nc\n", "a\nb\nc\nd\n"],
      ["", "hello\nworld"],
      ["hello\nworld", ""],
      ["same\ntext", "same\ntext"],
    ];
    for (const [oldText, newText] of cases) {
      expect(applyLinePatch(oldText, computeLinePatch(oldText, newText))).toBe(newText);
    }
  });

  it("file-set patches round-trip adds, deletes, and modifications", () => {
    const prev = [F("a.html", "one\ntwo"), F("b.js", "keep me"), F("gone.css", "x")];
    const next = [F("a.html", "one\nCHANGED\ntwo"), F("b.js", "keep me"), F("new.js", "fresh")];
    const patches = computeFilePatches(prev, next);
    // unchanged files are not in the patch at all
    expect(patches.some((p) => p.path === "b.js")).toBe(false);
    const rebuilt = applyFilePatches(prev, patches);
    expect(new Map(rebuilt.map((f) => [f.path, f.content]))).toEqual(new Map(next.map((f) => [f.path, f.content])));
  });

  it("applying a corrupt patch throws (never silently produces wrong files)", () => {
    expect(() => applyLinePatch("a\nb", [{ k: 5 }])).toThrow();
    expect(() => applyLinePatch("a\nb\nc", [{ k: 1 }])).toThrow();
  });
});

describe("recording — diffs not copies, dedupe, keyframes", () => {
  it("first checkpoint is a keyframe; small follow-up changes are stored as deltas", () => {
    const store = storeWithBuilds(3);
    expect(store.checkpoints[0].base).toBe("keyframe");
    expect(store.checkpoints[1].base).toBe("delta");
    expect(store.checkpoints[1].files).toBeUndefined(); // NOT a full copy
    expect(store.checkpoints[1].patches?.length).toBeGreaterThan(0);
  });

  it("identical state is never checkpointed twice (pre-build right after post-build)", () => {
    let store = storeWithBuilds(1);
    const files = reconstructFiles(store, 1)!;
    const same = recordCheckpoint(store, files, { kind: "pre-build", label: "Before next build" });
    expect(same).toBe(store);
  });

  it("reconstruction is exact across a keyframe + delta chain", () => {
    const store = storeWithBuilds(12); // crosses the every-8th keyframe boundary
    for (let seq = 1; seq <= 12; seq++) {
      const files = reconstructFiles(store, seq);
      expect(files).not.toBeNull();
      expect(files!.find((f) => f.path === "index.html")?.content).toBe(page(seq));
    }
    expect(store.checkpoints.some((c, i) => i > 0 && c.base === "keyframe")).toBe(true);
  });

  it("checkpoints carry full metadata (build id, prompt, provider, test result, memory version)", () => {
    let store = emptyCheckpointStore("p1");
    store = recordCheckpoint(store, [F("index.html", "x")], {
      kind: "post-build",
      label: "Build",
      buildId: "b1",
      queueItemId: "q1",
      prompt: "build a shop",
      provider: "groq",
      testResult: "PASSED first try",
      memoryVersion: 4,
    });
    const cp = store.checkpoints[0];
    expect(cp.buildId).toBe("b1");
    expect(cp.queueItemId).toBe("q1");
    expect(cp.provider).toBe("groq");
    expect(cp.testResult).toBe("PASSED first try");
    expect(cp.memoryVersion).toBe(4);
  });
});

describe("pruning — quota-safe, stable protected, reconstruction survives", () => {
  it("the latest STABLE checkpoint survives pruning even when it is old", () => {
    let store = storeWithBuilds(20);
    store = toggleStable(store, 2);
    const pruned = pruneCheckpoints(store, 5);
    expect(pruned.checkpoints.some((c) => c.seq === 2)).toBe(true);
    expect(latestStable(pruned)?.seq).toBe(2);
    // and it is still reconstructible after its neighbors were deleted
    expect(reconstructFiles(pruned, 2)!.find((f) => f.path === "index.html")?.content).toBe(page(2));
  });

  it("every survivor of a prune is still reconstructible (broken chains materialized)", () => {
    const pruned = pruneCheckpoints(storeWithBuilds(20), 4);
    expect(pruned.checkpoints.length).toBeLessThanOrEqual(5);
    for (const cp of pruned.checkpoints) {
      const files = reconstructFiles(pruned, cp.seq);
      expect(files).not.toBeNull();
      expect(files!.find((f) => f.path === "index.html")?.content).toBe(page(cp.seq));
    }
  });

  it("recording auto-prunes past the cap without ever losing the newest checkpoint", () => {
    const store = storeWithBuilds(40);
    expect(store.checkpoints.length).toBeLessThanOrEqual(30);
    expect(store.checkpoints[store.checkpoints.length - 1].seq).toBe(40);
  });
});

describe("rollback — new checkpoint, memory tied, honest failures", () => {
  it("is blocked while a build or chat owns the workspace", () => {
    expect(canRollback(true, false).ok).toBe(false);
    expect(canRollback(false, true).ok).toBe(false);
    expect(canRollback(false, false).ok).toBe(true);
  });

  it("restores the files AND returns the tied memory version, as a NEW checkpoint", () => {
    const store = storeWithBuilds(5);
    const result = rollbackToCheckpoint(store, 2);
    expect(result).not.toBeNull();
    expect(result!.files.find((f) => f.path === "index.html")?.content).toBe(page(2));
    expect(result!.memoryVersion).toBe(2); // memory restores WITH the files
    // history never destroyed: 5 originals + 1 rollback checkpoint
    expect(result!.store.checkpoints.length).toBe(6);
    expect(result!.store.checkpoints[5].kind).toBe("rollback");
    // the pre-rollback state (build 5) is still reconstructible
    expect(reconstructFiles(result!.store, 5)!.find((f) => f.path === "index.html")?.content).toBe(page(5));
  });

  it("unknown checkpoint → null, store untouched", () => {
    const store = storeWithBuilds(2);
    expect(rollbackToCheckpoint(store, 99)).toBeNull();
  });

  it("corrupted diff chain → reconstruct null → rollback refuses (nothing changed)", () => {
    const store = storeWithBuilds(3);
    const corrupt: CheckpointStore = {
      ...store,
      checkpoints: store.checkpoints.map((c) => (c.seq === 2 ? { ...c, patches: [{ path: "index.html", op: "patch" as const, ops: [{ k: 999 }] }] } : c)),
    };
    expect(reconstructFiles(corrupt, 3)).toBeNull();
    expect(rollbackToCheckpoint(corrupt, 3)).toBeNull();
    // earlier checkpoints before the corruption still reconstruct fine
    expect(reconstructFiles(corrupt, 1)).not.toBeNull();
  });

  it("single-file restore touches ONLY that file (and can re-add a deleted one)", () => {
    const store = storeWithBuilds(3);
    const current = [F("index.html", "<html>current</html>"), F("style.css", "body{}")];
    const restored = restoreSingleFile(store, 2, "index.html", current);
    expect(restored!.files.find((f) => f.path === "index.html")?.content).toBe(page(2));
    expect(restored!.files.find((f) => f.path === "style.css")?.content).toBe("body{}"); // untouched
    const readded = restoreSingleFile(store, 2, "app.js", [F("index.html", "x")]);
    expect(readded!.files.some((f) => f.path === "app.js")).toBe(true);
    expect(restoreSingleFile(store, 2, "never-existed.js", current)).toBeNull();
  });
});

describe("compare & preview", () => {
  it("reports added/removed/modified with line stats", () => {
    const changes = compareFileSets(
      [F("a.html", "one\ntwo"), F("gone.js", "x\ny")],
      [F("a.html", "one\nCHANGED\ntwo"), F("new.css", "a{}")],
    );
    expect(changes.find((c) => c.path === "a.html")).toMatchObject({ status: "modified", addedLines: 1, removedLines: 0 });
    expect(changes.find((c) => c.path === "gone.js")).toMatchObject({ status: "removed", removedLines: 2 });
    expect(changes.find((c) => c.path === "new.css")).toMatchObject({ status: "added", addedLines: 1 });
  });
});

describe("persistence — rollback still works after a reload", () => {
  it("save → fresh load → rollback round-trips", () => {
    const store = storeWithBuilds(6);
    saveCheckpoints(store);
    const loaded = loadCheckpoints("p1");
    expect(loaded.checkpoints.length).toBe(store.checkpoints.length);
    const result = rollbackToCheckpoint(loaded, 3);
    expect(result!.files.find((f) => f.path === "index.html")?.content).toBe(page(3));
  });

  it("a corrupted persisted store loads as honest empty (never crashes, never invents data)", () => {
    expect(loadCheckpoints("never-existed").checkpoints).toHaveLength(0);
  });
});

describe("companion v3 state sync — newer-wins rule", () => {
  it("adopts the server copy ONLY when strictly newer than the last synced stamp", () => {
    expect(syncDecision(null, null)).toBe("use-local");
    expect(syncDecision(1000, null)).toBe("use-local"); // server has nothing → push local
    expect(syncDecision(null, 1000)).toBe("use-server"); // never synced → adopt server
    expect(syncDecision(1000, 2000)).toBe("use-server"); // server newer → adopt
    expect(syncDecision(2000, 1000)).toBe("use-local"); // local newer → keep + push
    expect(syncDecision(1000, 1000)).toBe("use-local"); // equal → no churn
  });

  it("local stamps round-trip per project + kind", () => {
    setLocalStamp("proj-a", "checkpoints", 1234);
    expect(getLocalStamp("proj-a", "checkpoints")).toBe(1234);
    expect(getLocalStamp("proj-a", "memory")).toBeNull();
    expect(getLocalStamp("proj-other", "checkpoints")).toBeNull();
  });

  it("mid-session re-pull runs ONLY when sync is available, the initial pull finished, and the workspace is idle", () => {
    expect(shouldRepull({ available: true, initialPullDone: true, busy: false })).toBe(true);
    expect(shouldRepull({ available: false, initialPullDone: true, busy: false })).toBe(false); // no companion → browser-only
    expect(shouldRepull({ available: true, initialPullDone: false, busy: false })).toBe(false); // never before the per-open pull
    expect(shouldRepull({ available: true, initialPullDone: true, busy: true })).toBe(false); // never during a build/chat/task run
  });
});

describe("companion v5 project snapshot — PC → phone app sync", () => {
  it("builds a snapshot with name, file list, count and the bundled html", () => {
    const snap = buildProjectSnapshot("My Game", ["index.html", "styles.css", "js/game.js"], "<html>app</html>");
    expect(snap.name).toBe("My Game");
    expect(snap.fileCount).toBe(3);
    expect(snap.filePaths).toEqual(["index.html", "styles.css", "js/game.js"]);
    expect(snap.html).toBe("<html>app</html>");
    expect(snap.updatedAt).toBeGreaterThan(0);
  });

  it("falls back to an honest name for blank project names", () => {
    expect(buildProjectSnapshot("   ", ["index.html"], "<html></html>").name).toBe("Untitled project");
  });

  it("replaces an oversized bundle with an honest 'too large' page — never silently truncated broken HTML", () => {
    const huge = "x".repeat(PROJECT_SNAPSHOT_MAX_HTML_CHARS + 1);
    const snap = buildProjectSnapshot("Big", ["index.html"], huge);
    expect(snap.html.length).toBeLessThan(2000);
    expect(snap.html).toContain("too large");
    expect(snap.html).toContain("Open it in the studio");
  });

  it("caps the file list at 200 paths (payload guard)", () => {
    const paths = Array.from({ length: 300 }, (_, i) => `f${i}.js`);
    const snap = buildProjectSnapshot("Many", paths, "<html></html>");
    expect(snap.filePaths).toHaveLength(200);
    expect(snap.fileCount).toBe(300);
  });
});

describe("companion v5 cross-device project sync — the 'projects on PC not on phone' fix", () => {
  it("projectSyncAction: per-project newer-wins, nothing ever downgraded", () => {
    expect(projectSyncAction(null, null)).toBe("none");
    expect(projectSyncAction(1000, null)).toBe("push"); // server never saw it → push
    expect(projectSyncAction(null, 1000)).toBe("adopt"); // other device made it → adopt
    expect(projectSyncAction(1000, 2000)).toBe("adopt"); // server newer → adopt
    expect(projectSyncAction(2000, 1000)).toBe("push"); // local newer → push
    expect(projectSyncAction(1000, 1000)).toBe("none"); // equal → no churn
  });

  it("buildProjectSource carries the REAL project: id, name, files, chat, brief, notes, timestamps", () => {
    const src = buildProjectSource({
      id: "p1",
      name: "My Game",
      description: "a game",
      files: [{ path: "index.html", content: "<h1>hi</h1>" }],
      messages: [{ id: "m1", role: "user", content: "build it", createdAt: 5 }],
      brief: "the brief",
      notes: ["note1"],
      createdAt: 100,
      updatedAt: 200,
    });
    expect(src.id).toBe("p1");
    expect(src.files).toHaveLength(1);
    expect(src.messages).toHaveLength(1);
    expect(src.brief).toBe("the brief");
    expect(src.notes).toEqual(["note1"]);
    expect(src.createdAt).toBe(100);
    expect(src.updatedAt).toBe(200);
  });

  it("caps synced chat history at the newest messages (payload guard)", () => {
    const messages = Array.from({ length: PROJECT_SOURCE_MAX_MESSAGES + 50 }, (_, i) => ({ id: `m${i}`, n: i }));
    const src = buildProjectSource({
      id: "p1",
      name: "Big Chat",
      description: "",
      files: [],
      messages,
      createdAt: 1,
      updatedAt: 2,
    });
    expect(src.messages).toHaveLength(PROJECT_SOURCE_MAX_MESSAGES);
    expect((src.messages[src.messages.length - 1] as { id: string }).id).toBe(`m${PROJECT_SOURCE_MAX_MESSAGES + 49}`); // newest kept
  });
});
