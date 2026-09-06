/**
 * AUN1 Section 15 — Living Project Knowledge Graph contract test.
 */
import { describe, test, expect } from "bun:test";
import { buildGraph } from "./dependencyGraph";
import { buildKnowledgeGraph, getFeature, findFeatureFor, listStaleFeatures, formatKnowledgeGraph } from "./knowledgeGraph";
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex, FileIndexEntry } from "@/lib/projectIndex";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

function makeIndex(files: ProjectFile[]): ProjectIndex {
  const entries: Record<string, FileIndexEntry> = {};
  for (const f of files) {
    entries[f.path] = { path: f.path, hash: "h", purpose: "Project file", exports: [], dependsOn: [], updatedAt: Date.now() };
  }
  return { projectId: "p1", files: entries, updatedAt: Date.now() };
}

describe("Section 15 — Knowledge Graph: feature grouping and queries", () => {
  const files = [
    file("expo/lib/reasoningCore/confidence.ts", `import type { UnderstandingResult } from "./types";\nexport function assessIntent() { return 1; }`),
    file("expo/lib/reasoningCore/confidence.contract.test.ts", `import { assessIntent } from "./confidence";\nassessIntent();`),
    file("expo/lib/buildEngine.ts", `import { assessIntent } from "./reasoningCore/confidence";\nexport function runBuildChat() { assessIntent(); }`),
  ];
  const index = makeIndex(files);
  const depGraph = buildGraph(files);
  const kg = buildKnowledgeGraph(index, depGraph);

  test("files are grouped into features by owner directory", () => {
    const feature = getFeature(kg, "feature_reasoningCore");
    expect(feature).toBeTruthy();
    expect(feature?.relatedTests).toContain("expo/lib/reasoningCore/confidence.contract.test.ts");
  });

  test("findFeatureFor resolves a file back to its owning feature", () => {
    const feature = findFeatureFor(kg, "expo/lib/reasoningCore/confidence.ts");
    expect(feature?.owner).toBe("reasoningCore");
  });

  test("a feature's dependencies are resolved via the DependencyGraph, not re-derived independently", () => {
    const rootFeature = findFeatureFor(kg, "expo/lib/buildEngine.ts");
    expect(rootFeature?.dependencies).toContain("expo/lib/reasoningCore/confidence.ts");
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
    // Force a parse error to simulate a real failure mode.
    depGraph.nodes["src/broken.ts"].parseError = true;
    const kg = buildKnowledgeGraph(index, depGraph);
    const feature = findFeatureFor(kg, "src/broken.ts");
    expect(feature?.stale).toBe(true);
    expect(feature?.confidence).toBeLessThan(0.5);
  });
});
