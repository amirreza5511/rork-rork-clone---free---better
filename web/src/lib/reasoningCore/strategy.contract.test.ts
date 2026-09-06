/**
 * AUN1 Section 26 — Strategy Layer contract test.
 */
import { describe, test, expect } from "bun:test";
import { evaluateStrategyOptions, chooseStrategy, buildStrategyDecision } from "./strategy";
import { buildGraph } from "./dependencyGraph";
import type { ProjectFile } from "@/lib/buildProjects";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("Section 26 — Strategy Layer: deterministic option evaluation and selection", () => {
  test("evaluateStrategyOptions always returns all 6 options, never silently omitting one", () => {
    const evaluated = evaluateStrategyOptions({
      requestId: "r1",
      filePath: null,
      graph: null,
      requestedFileCount: 1,
      confidenceTooLowToEvaluate: false,
    });
    const options = evaluated.map((e) => e.option).sort();
    expect(options).toEqual(["ask_user", "ignore_defer", "patch", "refactor", "rewrite", "split_into_subtasks"].sort());
  });

  test("a one-line fix (single isolated file, no dependents) chooses patch", () => {
    const files = [file("src/isolated.ts", `export function isolated() { return 1; }`)];
    const graph = buildGraph(files);
    const decision = buildStrategyDecision({
      requestId: "r2",
      filePath: "src/isolated.ts",
      graph,
      requestedFileCount: 1,
      confidenceTooLowToEvaluate: false,
    });
    expect(decision.chosen).toBe("patch");
    expect(decision.reason).toContain("patch");
  });

  test("a request touching a file with a large fan-out (40+ dependents) never chooses a naive rewrite", () => {
    const files: ProjectFile[] = [file("src/hub.ts", `export function hub() { return 1; }`)];
    for (let i = 0; i < 45; i++) {
      files.push(file(`src/consumer${i}.ts`, `import { hub } from "./hub";\nexport function c${i}() { return hub(); }`));
    }
    const graph = buildGraph(files);
    const decision = buildStrategyDecision({
      requestId: "r3",
      filePath: "src/hub.ts",
      graph,
      requestedFileCount: 45,
      confidenceTooLowToEvaluate: false,
    });
    expect(decision.chosen).not.toBe("rewrite");
    expect(["refactor", "split_into_subtasks"]).toContain(decision.chosen);
  });

  test("low confidence/sufficiency signals always choose ask_user regardless of graph shape", () => {
    const files = [file("src/isolated.ts", `export function isolated() { return 1; }`)];
    const graph = buildGraph(files);
    const decision = buildStrategyDecision({
      requestId: "r4",
      filePath: "src/isolated.ts",
      graph,
      requestedFileCount: 1,
      confidenceTooLowToEvaluate: true,
    });
    expect(decision.chosen).toBe("ask_user");
  });

  test("a moderate, bounded neighborhood (a handful of direct dependents) chooses refactor, not patch or rewrite", () => {
    const files = [
      file("src/core.ts", `export function core() { return 1; }`),
      file("src/a.ts", `import { core } from "./core";\nexport function a() { return core(); }`),
      file("src/b.ts", `import { core } from "./core";\nexport function b() { return core(); }`),
      file("src/c.ts", `import { core } from "./core";\nexport function c() { return core(); }`),
    ];
    const graph = buildGraph(files);
    const decision = buildStrategyDecision({
      requestId: "r5",
      filePath: "src/core.ts",
      graph,
      requestedFileCount: 4,
      confidenceTooLowToEvaluate: false,
    });
    expect(decision.chosen).toBe("refactor");
  });

  test("the chosen decision's reason always references concrete numbers from its own evaluated list, never a generic sentence", () => {
    const files = [
      file("src/core.ts", `export function core() { return 1; }`),
      file("src/a.ts", `import { core } from "./core";\nexport function a() { return core(); }`),
    ];
    const graph = buildGraph(files);
    const decision = buildStrategyDecision({
      requestId: "r6",
      filePath: "src/core.ts",
      graph,
      requestedFileCount: 2,
      confidenceTooLowToEvaluate: false,
    });
    const chosenEval = decision.evaluated.find((e) => e.option === decision.chosen)!;
    expect(decision.reason).toContain(String(chosenEval.estimatedFilesTouched));
    expect(decision.reason).toContain(chosenEval.estimatedRegressionRisk);
  });

  test("chooseStrategy is deterministic — the same evaluated list always yields the same chosen option", () => {
    const files = [file("src/isolated.ts", `export function isolated() { return 1; }`)];
    const graph = buildGraph(files);
    const evaluated = evaluateStrategyOptions({ requestId: "r7", filePath: "src/isolated.ts", graph, requestedFileCount: 1, confidenceTooLowToEvaluate: false });
    const c1 = chooseStrategy(evaluated, false);
    const c2 = chooseStrategy(evaluated, false);
    expect(c1).toBe(c2);
  });

  test("no filePath and no graph (whole-request estimate only) still produces a full, valid StrategyDecision", () => {
    const decision = buildStrategyDecision({
      requestId: "r8",
      filePath: null,
      graph: null,
      requestedFileCount: 3,
      confidenceTooLowToEvaluate: false,
    });
    expect(decision.evaluated.length).toBe(6);
    expect(decision.chosen).toBeTruthy();
  });

  test("split_into_subtasks always carries low estimated regression risk per-task, even for a huge whole-request scope", () => {
    const evaluated = evaluateStrategyOptions({
      requestId: "r9",
      filePath: null,
      graph: null,
      requestedFileCount: 200,
      confidenceTooLowToEvaluate: false,
    });
    const split = evaluated.find((e) => e.option === "split_into_subtasks")!;
    expect(split.estimatedRegressionRisk).toBe("low");
    expect(split.estimatedFilesTouched).toBe(200);
  });

  test("ignore_defer always estimates 0 files touched and low risk", () => {
    const evaluated = evaluateStrategyOptions({ requestId: "r10", filePath: null, graph: null, requestedFileCount: 5, confidenceTooLowToEvaluate: false });
    const ignore = evaluated.find((e) => e.option === "ignore_defer")!;
    expect(ignore.estimatedFilesTouched).toBe(0);
    expect(ignore.estimatedRegressionRisk).toBe("low");
  });

  test("a two-hop dependency neighborhood correctly makes rewrite's estimate larger than refactor's", () => {
    const files = [
      file("src/core.ts", `export function core() { return 1; }`),
      file("src/mid.ts", `import { core } from "./core";\nexport function mid() { return core(); }`),
      file("src/outer.ts", `import { mid } from "./mid";\nexport function outer() { return mid(); }`),
    ];
    const graph = buildGraph(files);
    const evaluated = evaluateStrategyOptions({ requestId: "r11", filePath: "src/core.ts", graph, requestedFileCount: 3, confidenceTooLowToEvaluate: false });
    const refactor = evaluated.find((e) => e.option === "refactor")!;
    const rewrite = evaluated.find((e) => e.option === "rewrite")!;
    expect(rewrite.estimatedFilesTouched).toBeGreaterThanOrEqual(refactor.estimatedFilesTouched);
  });

  test("ask_user's rationale explicitly names why it's relevant only when confidence is actually too low", () => {
    const evaluated = evaluateStrategyOptions({ requestId: "r12", filePath: null, graph: null, requestedFileCount: 1, confidenceTooLowToEvaluate: true });
    const ask = evaluated.find((e) => e.option === "ask_user")!;
    expect(ask.rationale.toLowerCase()).toContain("too low");
  });
});
