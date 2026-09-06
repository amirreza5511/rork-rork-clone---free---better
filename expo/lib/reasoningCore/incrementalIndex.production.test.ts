/**
 * AUN1 Section 16 — Incremental Indexing production-path test.
 * Proves getIncrementalProjectState (the real entry point wired into
 * expo/lib/buildEngine.ts) is genuinely reachable and behaves per
 * applyIncrementalUpdate's own documented rules across repeated calls that
 * simulate consecutive requests for the same project, not just in isolated
 * unit tests of applyIncrementalUpdate/onFileChanged.
 */
import { describe, test, expect, beforeEach } from "bun:test";
import { getIncrementalProjectState, resetIncrementalIndexCache } from "./incrementalIndex";
import type { ProjectFile } from "@/lib/buildProjects";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

beforeEach(() => {
  resetIncrementalIndexCache();
});

describe("Section 16 — Incremental Indexing, production-path", () => {
  test("first call for a project performs a full rebuild (cold cache)", () => {
    const projectId = `prod-p1-${Date.now()}`;
    const files = [file("src/a.ts", "export function a() {}"), file("src/b.ts", "export function b() {}")];
    const result = getIncrementalProjectState(projectId, files);
    expect(result.fullRebuild).toBe(true);
    expect(result.updatedFilePaths.sort()).toEqual(["src/a.ts", "src/b.ts"]);
  });

  test("a second call with only one file edited reuses the cache and performs a real incremental update, not a full rebuild", () => {
    const projectId = `prod-p2-${Date.now()}`;
    const files = [file("src/a.ts", "export function a() {}"), file("src/b.ts", "export function b() {}")];
    getIncrementalProjectState(projectId, files);

    const editedFiles = [file("src/a.ts", "export function a() { return 1; }"), files[1]];
    const second = getIncrementalProjectState(projectId, editedFiles);
    expect(second.fullRebuild).toBe(false);
    expect(second.updatedFilePaths).toEqual(["src/a.ts"]);
  });

  test("a repeat call with no file changes at all reports zero updated paths", () => {
    const projectId = `prod-p3-${Date.now()}`;
    const files = [file("src/a.ts", "export function a() {}")];
    getIncrementalProjectState(projectId, files);
    const second = getIncrementalProjectState(projectId, files);
    expect(second.fullRebuild).toBe(false);
    expect(second.updatedFilePaths).toEqual([]);
  });

  test("deleting a file between two calls marks the referencing feature stale via the real cached-state path", () => {
    const projectId = `prod-p4-${Date.now()}`;
    const files = [
      file("src/feature/a.ts", `import { b } from "./b";\nexport function a() { b(); }`),
      file("src/feature/b.ts", "export function b() {}"),
    ];
    getIncrementalProjectState(projectId, files);

    const remaining = [files[0]];
    const second = getIncrementalProjectState(projectId, remaining);
    expect(second.fullRebuild).toBe(false);
    expect(second.staleFeatureIds.length).toBeGreaterThan(0);
  });

  test("a different project's cache is completely independent — no cross-project bleed", () => {
    const projectA = `prod-pa-${Date.now()}`;
    const projectB = `prod-pb-${Date.now()}`;
    const filesA = [file("src/a.ts", "export function a() {}")];
    const filesB = [file("src/a.ts", "export function a() {}"), file("src/b.ts", "export function b() {}")];

    getIncrementalProjectState(projectA, filesA);
    const resultB = getIncrementalProjectState(projectB, filesB);
    // Project B never had a cache entry -> honest full rebuild, unaffected by project A's cache.
    expect(resultB.fullRebuild).toBe(true);
  });
});
