/**
 * AUN2 Phase 7, Sections 19/25 — mobile checkpoint/rollback parity contract tests.
 * Mirrors web's checkpoints.test.ts core contract on the new mobile module.
 */
import { describe, expect, test } from "bun:test";
import {
  emptyCheckpointStore,
  recordCheckpoint,
  reconstructFiles,
  rollbackToCheckpoint,
  canRollback,
  restoreSingleFile,
  computeLinePatch,
  applyLinePatch,
} from "./checkpoints";
import type { ProjectFile } from "./buildProjects";

function F(path: string, content: string): ProjectFile {
  return { path, content };
}

describe("checkpoints (mobile parity, Sections 19/25)", () => {
  test("round-trips line patches exactly", () => {
    const oldT = "a\nb\nc";
    const newT = "a\nX\nc\nd";
    expect(applyLinePatch(oldT, computeLinePatch(oldT, newT))).toBe(newT);
  });

  test("records and reconstructs a checkpoint", () => {
    let store = emptyCheckpointStore("p1");
    store = recordCheckpoint(store, [F("a.ts", "1")], { kind: "post-build", label: "first" });
    store = recordCheckpoint(store, [F("a.ts", "2")], { kind: "post-build", label: "second" });
    const files = reconstructFiles(store, 1);
    expect(files).toEqual([F("a.ts", "1")]);
  });

  test("rollback creates a new checkpoint without destroying history", () => {
    let store = emptyCheckpointStore("p1");
    store = recordCheckpoint(store, [F("a.ts", "1")], { kind: "post-build", label: "first" });
    store = recordCheckpoint(store, [F("a.ts", "2")], { kind: "post-build", label: "second" });
    const result = rollbackToCheckpoint(store, 1);
    expect(result).not.toBeNull();
    expect(result?.files).toEqual([F("a.ts", "1")]);
    expect(result?.store.checkpoints.length).toBe(3);
  });

  test("rollback is blocked while building or chatting", () => {
    expect(canRollback(true, false).ok).toBe(false);
    expect(canRollback(false, true).ok).toBe(false);
    expect(canRollback(false, false).ok).toBe(true);
  });

  test("restoreSingleFile touches only the requested file", () => {
    let store = emptyCheckpointStore("p1");
    store = recordCheckpoint(store, [F("a.ts", "1"), F("b.ts", "keep")], { kind: "post-build", label: "first" });
    store = recordCheckpoint(store, [F("a.ts", "2"), F("b.ts", "keep")], { kind: "post-build", label: "second" });
    const result = restoreSingleFile(store, 1, "a.ts", [F("a.ts", "2"), F("b.ts", "keep")]);
    expect(result?.files).toEqual([F("a.ts", "1"), F("b.ts", "keep")]);
  });
});
