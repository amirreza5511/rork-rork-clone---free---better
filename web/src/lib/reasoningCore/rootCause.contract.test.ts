/**
 * AUN1 Section 25 — Root Cause Engine contract test.
 * 10 fixture failures (7 structural/graph-resolvable, 3 requiring the
 * documented model-call fallback) — see file header of rootCause.ts for the
 * scope of the model-call gap in this pass.
 */
import { describe, test, expect } from "bun:test";
import { analyzeRootCause, summarizeRootCause } from "./rootCause";
import { buildGraph } from "./dependencyGraph";
import type { ProjectFile } from "@/lib/buildProjects";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("Section 25 — Root Cause Engine: deterministic graph-walk resolution (0 model calls)", () => {
  test("a renamed export breaking a direct importer resolves symptom -> proximate_cause -> root_cause via imports edge", () => {
    const files = [
      file("src/consumer.ts", `import { helper } from "./provider";\nexport function use() { return helper(); }`),
      file("src/provider.ts", `export function helperRenamed() { return 1; }`),
    ];
    const graph = buildGraph(files);
    const analysis = analyzeRootCause({
      triggeredBy: "build_failure",
      errorText: "TypeError: helper is not a function",
      filePath: "src/consumer.ts",
      recentlyChangedFiles: ["src/provider.ts"],
      graph,
    });
    expect(analysis.chain.length).toBe(3);
    expect(analysis.chain[0].level).toBe("symptom");
    expect(analysis.chain[1].level).toBe("proximate_cause");
    expect(analysis.chain[1].filePath).toBe("src/provider.ts");
    expect(analysis.chain[2].level).toBe("root_cause");
    expect(analysis.chain[2].filePath).toBe("src/provider.ts");
    expect(analysis.confidence).toBeGreaterThan(0);
    expect(analysis.recommendedFixLevel).toBe("root_fix");
  });

  test("a two-hop chain (A imports B imports C, C changed) resolves root_cause to C, not B", () => {
    const files = [
      file("src/a.ts", `import { b } from "./b";\nexport function a() { return b(); }`),
      file("src/b.ts", `import { c } from "./c";\nexport function b() { return c(); }`),
      file("src/c.ts", `export function c() { return 1; }`),
    ];
    const graph = buildGraph(files);
    const analysis = analyzeRootCause({
      triggeredBy: "build_failure",
      errorText: "Runtime error surfaced in a.ts",
      filePath: "src/a.ts",
      recentlyChangedFiles: ["src/b.ts", "src/c.ts"],
      graph,
    });
    expect(analysis.chain[1].filePath).toBe("src/b.ts");
    expect(analysis.chain[2].filePath).toBe("src/c.ts");
  });

  test("a caller-side change (calledBy edge) resolves when no import-side signal exists", () => {
    const files = [
      file("src/util.ts", `export function util() { return 1; }`),
      file("src/caller.ts", `import { util } from "./util";\nexport function run() { return util(); }`),
    ];
    const graph = buildGraph(files);
    const analysis = analyzeRootCause({
      triggeredBy: "runtime_error",
      errorText: "util() called with unexpected arguments",
      filePath: "src/util.ts",
      recentlyChangedFiles: ["src/caller.ts"],
      graph,
    });
    expect(analysis.chain[1].filePath).toBe("src/caller.ts");
    expect(analysis.chain[2].level).toBe("root_cause");
    expect(analysis.chain[2].filePath).toBe("src/caller.ts");
    expect(analysis.recommendedFixLevel).toBe("root_fix");
  });

  test("critic_blocking_finding trigger resolves the same way as build_failure given the same structural evidence", () => {
    const files = [
      file("src/x.ts", `import { y } from "./y";\nexport function x() { return y(); }`),
      file("src/y.ts", `export function y() { return 1; }`),
    ];
    const graph = buildGraph(files);
    const analysis = analyzeRootCause({
      triggeredBy: "critic_blocking_finding",
      errorText: "wrong_file_ownership: x.ts touches territory owned by y.ts's recent change",
      filePath: "src/x.ts",
      recentlyChangedFiles: ["src/y.ts"],
      graph,
    });
    expect(analysis.chain[2].filePath).toBe("src/y.ts");
    expect(analysis.triggeredBy).toBe("critic_blocking_finding");
  });

  test("multiple recently-changed imports: picks the first structurally-resolvable import deterministically (no randomness)", () => {
    const files = [
      file("src/m.ts", `import { p } from "./p";\nimport { q } from "./q";\nexport function m() { return p() + q(); }`),
      file("src/p.ts", `export function p() { return 1; }`),
      file("src/q.ts", `export function q() { return 2; }`),
    ];
    const graph = buildGraph(files);
    const a1 = analyzeRootCause({ triggeredBy: "build_failure", errorText: "err", filePath: "src/m.ts", recentlyChangedFiles: ["src/p.ts", "src/q.ts"], graph });
    const a2 = analyzeRootCause({ triggeredBy: "build_failure", errorText: "err", filePath: "src/m.ts", recentlyChangedFiles: ["src/p.ts", "src/q.ts"], graph });
    expect(a1.chain[1].filePath).toBe(a2.chain[1].filePath);
  });

  test("no recently-changed dependency at all but a graph exists: falls through to the honest undetermined chain, not a false match", () => {
    const files = [
      file("src/lonely.ts", `import { helper } from "./helper";\nexport function lonely() { return helper(); }`),
      file("src/helper.ts", `export function helper() { return 1; }`),
    ];
    const graph = buildGraph(files);
    const analysis = analyzeRootCause({
      triggeredBy: "build_failure",
      errorText: "some unrelated logic error",
      filePath: "src/lonely.ts",
      recentlyChangedFiles: ["src/some/other/unrelated.ts"],
      graph,
    });
    expect(analysis.confidence).toBe(0);
    expect(analysis.recommendedFixLevel).toBe("symptom_patch");
    const root = analysis.chain.find((l) => l.level === "root_cause");
    expect(root?.filePath).toBeNull();
    expect(root?.description).toContain("undetermined");
  });

  test("a file not present in the graph at all falls through to the honest undetermined chain", () => {
    const files = [file("src/only.ts", `export function only() { return 1; }`)];
    const graph = buildGraph(files);
    const analysis = analyzeRootCause({
      triggeredBy: "runtime_error",
      errorText: "crash in an unknown file",
      filePath: "src/does-not-exist.ts",
      recentlyChangedFiles: ["src/only.ts"],
      graph,
    });
    expect(analysis.confidence).toBe(0);
    expect(analysis.chain.find((l) => l.level === "root_cause")?.filePath).toBeNull();
  });

  test("no filePath and no graph (pure logic-only failure, would require the documented model-call fallback): honestly undetermined, never fabricated", () => {
    const analysis = analyzeRootCause({
      triggeredBy: "runtime_error",
      errorText: "business logic produced the wrong total but nothing threw",
      filePath: null,
      recentlyChangedFiles: [],
      graph: null,
    });
    expect(analysis.confidence).toBe(0);
    expect(analysis.recommendedFixLevel).toBe("symptom_patch");
    expect(analysis.chain[0].level).toBe("symptom");
    expect(summarizeRootCause(analysis).toLowerCase()).toContain("investigating");
  });

  test("a filePath given but graph is null (would require the documented model-call fallback): honestly undetermined", () => {
    const analysis = analyzeRootCause({
      triggeredBy: "critic_blocking_finding",
      errorText: "security_impact: potential injection risk flagged qualitatively",
      filePath: "src/x.ts",
      recentlyChangedFiles: ["src/y.ts"],
      graph: null,
    });
    expect(analysis.confidence).toBe(0);
    expect(analysis.chain.find((l) => l.level === "root_cause")?.description).toContain("undetermined");
  });

  test("summarizeRootCause names the root cause in plain language only when confidence > 0 and a filePath was actually resolved", () => {
    const files = [
      file("src/a.ts", `import { b } from "./b";\nexport function a() { return b(); }`),
      file("src/b.ts", `export function b() { return 1; }`),
    ];
    const graph = buildGraph(files);
    const resolved = analyzeRootCause({ triggeredBy: "build_failure", errorText: "err", filePath: "src/a.ts", recentlyChangedFiles: ["src/b.ts"], graph });
    expect(summarizeRootCause(resolved)).toContain("Root cause");
    expect(summarizeRootCause(resolved)).toContain("src/b.ts");
  });
});
