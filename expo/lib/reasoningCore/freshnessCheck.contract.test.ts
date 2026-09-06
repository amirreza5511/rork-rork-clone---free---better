/**
 * AUN1 Section 27 — Continuous Project Awareness contract test.
 */
import { describe, test, expect } from "bun:test";
import { checkGraphFreshness } from "./freshnessCheck";
import { buildProjectIndex } from "@/lib/projectIndex";
import { buildGraph } from "./dependencyGraph";
import { buildKnowledgeGraph } from "./knowledgeGraph";
import type { ProjectFile } from "@/lib/buildProjects";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

function makePrevious(files: ProjectFile[]) {
  const index = buildProjectIndex("p1", files);
  const depGraph = buildGraph(files);
  const knowledgeGraph = buildKnowledgeGraph(index, depGraph);
  return { index, depGraph, knowledgeGraph };
}

describe("Section 27 — Continuous Project Awareness (freshness)", () => {
  test("no drift at all performs 0 re-index work", () => {
    const files = [file("src/a.ts", "export function a() {}"), file("src/b.ts", "export function b() {}"), file("src/c.ts", "export function c() {}")];
    const previous = makePrevious(files);
    const result = checkGraphFreshness("p1", files, previous);
    expect(result.driftedFilePaths).toEqual([]);
    expect(result.update).toBeNull();
  });

  test("3 out-of-band changes are detected and incrementally re-indexed, not a full rebuild", () => {
    const files = [
      file("src/a.ts", "export function a() {}"),
      file("src/b.ts", "export function b() {}"),
      file("src/c.ts", "export function c() {}"),
      file("src/d.ts", "export function d() {}"),
      file("src/e.ts", "export function e() {}"),
    ];
    const previous = makePrevious(files);
    const driftedFiles = [
      file("src/a.ts", "export function a() { return 2; }"), // changed
      files[1],
      file("src/c.ts", "export function c() { return 3; }"), // changed
      files[3],
      // src/e.ts deleted out-of-band
    ];
    const result = checkGraphFreshness("p1", driftedFiles, previous);
    expect(result.driftedFilePaths.sort()).toEqual(["src/a.ts", "src/c.ts", "src/e.ts"]);
    expect(result.update).not.toBeNull();
    expect(result.update?.fullRebuild).toBe(false);
  });

  test("no previous state at all conservatively marks every file as drifted, never assumed fresh", () => {
    const files = [file("src/a.ts", "export function a() {}")];
    const result = checkGraphFreshness("p1", files, undefined);
    expect(result.driftedFilePaths).toEqual(["src/a.ts"]);
    expect(result.update?.fullRebuild).toBe(true);
  });
});
