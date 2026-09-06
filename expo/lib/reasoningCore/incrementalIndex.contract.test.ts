/**
 * AUN1 Section 16 — Incremental Indexing contract test.
 */
import { describe, test, expect } from "bun:test";
import { applyIncrementalUpdate, onFileChanged } from "./incrementalIndex";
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

describe("Section 16 — Incremental Indexing", () => {
  test("no previous state forces a full rebuild, all files marked updated", () => {
    const files = [file("src/a.ts", "export function a() {}")];
    const result = applyIncrementalUpdate("p1", files, [], undefined);
    expect(result.fullRebuild).toBe(true);
    expect(result.updatedFilePaths).toEqual(["src/a.ts"]);
  });

  test("a single edit does not trigger a full rebuild", () => {
    const files = [
      file("src/a.ts", "export function a() {}"),
      file("src/b.ts", "export function b() {}"),
    ];
    const previous = makePrevious(files);
    const changedFiles = [file("src/a.ts", "export function a() { return 2; }"), files[1]];
    const result = onFileChanged("p1", changedFiles, { filePath: "src/a.ts", changeType: "edit", timestamp: Date.now() }, previous);
    expect(result.fullRebuild).toBe(false);
    expect(result.updatedFilePaths).toEqual(["src/a.ts"]);
  });

  test("more than the full-rebuild threshold of simultaneous changes falls back to a full rebuild honestly", () => {
    const files = Array.from({ length: 30 }, (_, i) => file(`src/f${i}.ts`, `export function f${i}() {}`));
    const previous = makePrevious(files);
    const changes = files.map((f) => ({ filePath: f.path, changeType: "edit" as const, timestamp: Date.now() }));
    const result = applyIncrementalUpdate("p1", files, changes, previous);
    expect(result.fullRebuild).toBe(true);
  });

  test("deleting a file marks the feature that referenced it as stale, not silently dropped", () => {
    const files = [
      file("src/feature/a.ts", `import { b } from "./b";\nexport function a() { b(); }`),
      file("src/feature/b.ts", "export function b() {}"),
    ];
    const previous = makePrevious(files);
    const remainingFiles = [files[0]];
    const result = onFileChanged(
      "p1",
      remainingFiles,
      { filePath: "src/feature/b.ts", changeType: "delete", timestamp: Date.now() },
      previous,
    );
    expect(result.fullRebuild).toBe(false);
    expect(result.staleFeatureIds.length).toBeGreaterThan(0);
  });
});
