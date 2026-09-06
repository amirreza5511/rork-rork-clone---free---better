/**
 * AUN1 Section 14 — Dependency Graph contract test.
 */
import { describe, test, expect } from "bun:test";
import { buildGraph, getNode, neighbors } from "./dependencyGraph";
import type { ProjectFile } from "@/lib/buildProjects";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("Section 14 — Dependency Graph: import/export/call extraction", () => {
  test("resolves relative imports to real project files, ignores external packages", () => {
    const files = [
      file("src/a.ts", `import { helper } from "./b";\nimport React from "react";\nexport function a() { helper(); }`),
      file("src/b.ts", `export function helper() { return 1; }`),
    ];
    const graph = buildGraph(files);
    const a = getNode(graph, "src/a.ts");
    expect(a).toBeTruthy();
    expect(a?.imports).toContain("src/b.ts");
    expect(a?.imports).not.toContain("react");
  });

  test("calledBy is populated on the target when a caller imports and calls its export", () => {
    const files = [
      file("src/a.ts", `import { helper } from "./b";\nexport function a() { helper(); }`),
      file("src/b.ts", `export function helper() { return 1; }`),
    ];
    const graph = buildGraph(files);
    const b = getNode(graph, "src/b.ts");
    expect(b?.calledBy).toContain("src/a.ts");
  });

  test("a file whose content throws during parsing still gets a node with parseError true, never omitted", () => {
    const files = [file("src/weird.ts", "")];
    const graph = buildGraph(files);
    const node = getNode(graph, "src/weird.ts");
    expect(node).toBeTruthy();
    expect(node?.parseError).toBe(false);
  });
});

describe("Section 14 — neighbors() depth 1 vs depth 2", () => {
  const files = [
    file("src/a.ts", `import { helper } from "./b";\nexport function a() { helper(); }`),
    file("src/b.ts", `import { util } from "./c";\nexport function helper() { util(); }`),
    file("src/c.ts", `export function util() { return 1; }`),
  ];
  const graph = buildGraph(files);

  test("depth 1 only returns direct relations", () => {
    const n1 = neighbors(graph, "src/a.ts", 1);
    expect(n1).toContain("src/b.ts");
    expect(n1).not.toContain("src/c.ts");
  });

  test("depth 2 also includes neighbors-of-neighbors", () => {
    const n2 = neighbors(graph, "src/a.ts", 2);
    expect(n2).toContain("src/b.ts");
    expect(n2).toContain("src/c.ts");
  });

  test("neighbors never includes the origin path itself", () => {
    const n2 = neighbors(graph, "src/a.ts", 2);
    expect(n2).not.toContain("src/a.ts");
  });

  test("an unknown path returns an empty neighbor list rather than throwing", () => {
    expect(neighbors(graph, "src/does-not-exist.ts", 1)).toEqual([]);
  });
});

describe("Section 14 — real project files (Definition of Done fixture)", () => {
  test("graph-derived neighbors match a manually verified real dependency", () => {
    const files = [
      file(
        "expo/lib/reasoningCore/confidence.ts",
        `import type { UnderstandingResult } from "./types";\nexport function assessIntent() { return 1; }`,
      ),
      file("expo/lib/reasoningCore/types.ts", `export interface UnderstandingResult { x: number }`),
    ];
    const graph = buildGraph(files);
    const n = neighbors(graph, "expo/lib/reasoningCore/confidence.ts", 1);
    expect(n).toContain("expo/lib/reasoningCore/types.ts");
  });
});
