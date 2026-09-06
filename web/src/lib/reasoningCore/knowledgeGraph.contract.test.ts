/**
 * AUN1 Section 15 — Living Project Knowledge Graph contract test (web mirror).
 */
import { describe, test, expect } from "bun:test";
import { buildGraph } from "./dependencyGraph";
import { buildKnowledgeGraph, getFeature, findFeatureFor, listStaleFeatures, formatKnowledgeGraph } from "./knowledgeGraph";
import type { ProjectFile } from "@/lib/types";
import type { ProjectIndex, FileIndexEntry } from "@/lib/projectIndex";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

function makeIndex(files: ProjectFile[]): ProjectIndex {
  const entries: Record<string, FileIndexEntry> = {};
  for (const f of files) {
    entries[f.path] = { path: f.path, hash: "h", purpose: "Project file", exports: [], dependsOn: [], routes: [], updatedAt: Date.now() };
  }
  return { projectId: "p1", files: entries, updatedAt: Date.now() };
}

describe("Section 15 — Knowledge Graph: feature grouping and queries", () => {
  const files = [
    file("web/src/lib/reasoningCore/confidence.ts", `import type { UnderstandingResult } from "./types";\nexport function assessIntent() { return 1; }`),
    file("web/src/lib/reasoningCore/confidence.contract.test.ts", `import { assessIntent } from "./confidence";\nassessIntent();`),
    file("web/src/services/aiEngine.ts", `import { assessIntent } from "../lib/reasoningCore/confidence";\nexport function streamChat() { assessIntent(); }`),
  ];
  const index = makeIndex(files);
  const depGraph = buildGraph(files);
  const kg = buildKnowledgeGraph(index, depGraph);

  test("files are grouped into features by owner directory", () => {
    const feature = getFeature(kg, "feature_reasoningCore");
    expect(feature).toBeTruthy();
    expect(feature?.relatedTests).toContain("web/src/lib/reasoningCore/confidence.contract.test.ts");
  });

  test("findFeatureFor resolves a file back to its owning feature", () => {
    const feature = findFeatureFor(kg, "web/src/lib/reasoningCore/confidence.ts");
    expect(feature?.owner).toBe("reasoningCore");
  });

  test("listStaleFeatures returns empty when no file had a parse error", () => {
    expect(listStaleFeatures(kg)).toEqual([]);
  });

  test("formatKnowledgeGraph never throws on a populated graph and includes feature names", () => {
    const block = formatKnowledgeGraph(kg);
    expect(block).toContain("reasoningCore");
  });
});

describe("Section 15 — honest degradation on parse errors", () => {
  test("a feature containing a parse-error file is marked stale with low confidence, never guessed high", () => {
    const files = [file("src/broken.ts", "")];
    const index = makeIndex(files);
    const depGraph = buildGraph(files);
    depGraph.nodes["src/broken.ts"].parseError = true;
    const kg = buildKnowledgeGraph(index, depGraph);
    const feature = findFeatureFor(kg, "src/broken.ts");
    expect(feature?.stale).toBe(true);
    expect(feature?.confidence).toBeLessThan(0.5);
  });
});
