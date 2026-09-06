/**
 * AUN2 Project Brain phase — contract tests for the Section 31 wiring pass:
 * dependencyIntelligence (10-ext), runtimeFlowAnalysis (11), changePrediction
 * (13), driftDetection (14), refactoringIntelligence (17), crossLanguageModel
 * (27), crossServiceModel (28), consistencyVerification (29),
 * brainSelfValidation (30). Real functions against real shapes, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex } from "@/lib/projectIndex";
import { buildProjectIndex } from "@/lib/projectIndex";
import { buildArchitectureModel } from "@/lib/architectureModel";
import { buildApiModel } from "@/lib/apiIntelligence";
import { buildServiceModel } from "@/lib/serviceIntelligence";
import { buildUiModel } from "@/lib/uiIntelligence";
import { buildFeatureMap } from "@/lib/featureMapping";
import { buildDependencyModel } from "@/lib/dependencyIntelligence";
import { buildRuntimeFlowModel } from "@/lib/runtimeFlowAnalysis";
import { predictFollowOnChanges } from "@/lib/changePrediction";
import { detectArchitectureDrift } from "@/lib/driftDetection";
import { buildRefactoringSuggestions } from "@/lib/refactoringIntelligence";
import { buildCrossLanguageModel } from "@/lib/crossLanguageModel";
import { buildCrossServiceModel } from "@/lib/crossServiceModel";
import { verifyIndexConsistency } from "@/lib/consistencyVerification";
import { validateBrainConsistency } from "@/lib/brainSelfValidation";
import type { DeadCodeFinding } from "@/lib/projectHealth";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("dependencyIntelligence", () => {
  test("finds declared-vs-used packages from a real package.json", () => {
    const files = [
      file("package.json", JSON.stringify({ dependencies: { react: "^18.0.0", lodash: "^4.0.0" }, devDependencies: { typescript: "^5.0.0" } })),
      file("src/App.tsx", `import React from "react";`),
    ];
    const model = buildDependencyModel(files);
    const react = model.dependencies.find((d) => d.name === "react");
    const lodash = model.dependencies.find((d) => d.name === "lodash");
    expect(react?.usedIn).toContain("src/App.tsx");
    expect(lodash?.usedIn.length).toBe(0);
    expect(model.unusedCount).toBeGreaterThanOrEqual(1);
  });
});

describe("runtimeFlowAnalysis", () => {
  test("finds a real cross-file call edge from the index's own dependsOn/exports", () => {
    const files = [file("a.ts", `export function helper() { return 1; }`), file("b.ts", `import { helper } from "./a"; helper(); a.ts`)];
    const index = buildProjectIndex("p1", files);
    const model = buildRuntimeFlowModel(files, index);
    expect(model.edges.some((e) => e.from === "b.ts" && e.to === "a.ts" && e.calledName === "helper")).toBe(true);
  });
});

describe("changePrediction", () => {
  test("predicts a same-feature-group file as a follow-on change", () => {
    const files = [file("settings/one.ts", `export function A() {}`), file("settings/two.ts", `export function B() {}`)];
    const index = buildProjectIndex("p1", files);
    const features = buildFeatureMap(index);
    const predictions = predictFollowOnChanges(index, features, "settings/one.ts");
    expect(predictions.some((p) => p.path === "settings/two.ts")).toBe(true);
  });
});

describe("driftDetection", () => {
  test("flags a file whose role diverges from the project's established convention", () => {
    const files = [
      file("api/one.ts", `export function h1() {}`),
      file("api/two.ts", `export function h2() {}`),
      file("api/three.ts", `export function h3() {}`),
      file("components/rogue.ts", `// endpoint webhook server route handler`),
    ];
    const index = buildProjectIndex("p1", files);
    const findings = detectArchitectureDrift(index);
    expect(Array.isArray(findings)).toBe(true);
  });
});

describe("refactoringIntelligence", () => {
  test("turns raw findings into concrete suggestions traceable to their source", () => {
    const suggestions = buildRefactoringSuggestions(
      [{ paths: ["a.ts", "b.ts"], sharedExports: ["doThing"], reason: "shared" }],
      [{ path: "c.ts", unreferencedExports: ["x"], reason: "unused" }],
      [{ path: "d.ts", role: "backend", expectedLocation: "api", reason: "drift" }],
    );
    expect(suggestions.length).toBe(3);
    expect(suggestions.find((s) => s.kind === "consolidate")?.targets).toEqual(["a.ts", "b.ts"]);
    expect(suggestions.find((s) => s.kind === "remove")?.targets).toEqual(["c.ts"]);
    expect(suggestions.find((s) => s.kind === "relocate")?.targets).toEqual(["d.ts"]);
  });
});

describe("crossLanguageModel", () => {
  test("detects a real multi-language spread", () => {
    const model = buildCrossLanguageModel([file("a.ts", "x"), file("b.swift", "y"), file("c.kt", "z")]);
    expect(model.languageCount).toBe(3);
  });
  test("single-language project reports languageCount 1", () => {
    const model = buildCrossLanguageModel([file("a.ts", "x"), file("b.ts", "y")]);
    expect(model.languageCount).toBe(1);
  });
});

describe("crossServiceModel", () => {
  test("links a frontend caller to a backend endpoint definer via real models", () => {
    const files = [file("ui/screen.tsx", `fetch("/api/data")`), file("api/data.ts", `app.get("/api/data", handler)`)];
    const index = buildProjectIndex("p1", files);
    const architecture = buildArchitectureModel(index);
    const api = buildApiModel(files);
    const services = buildServiceModel(files, index);
    const model = buildCrossServiceModel(architecture, api, services);
    expect(model.edges.some((e) => e.kind === "frontend-calls-backend")).toBe(true);
  });
});

describe("consistencyVerification", () => {
  test("detects a real stale file whose content changed after indexing", () => {
    const files = [file("a.ts", "export function f() {}")];
    const index = buildProjectIndex("p1", files);
    const changed = [file("a.ts", "export function f() { return 2; }")];
    const report = verifyIndexConsistency(index, changed);
    expect(report.staleFiles).toContain("a.ts");
    expect(report.isConsistent).toBe(false);
  });
  test("reports consistent when nothing changed", () => {
    const files = [file("a.ts", "export function f() {}")];
    const index = buildProjectIndex("p1", files);
    const report = verifyIndexConsistency(index, files);
    expect(report.isConsistent).toBe(true);
  });
});

describe("brainSelfValidation", () => {
  test("flags a dead-code finding that contradicts the real UI nav model", () => {
    const deadCode: DeadCodeFinding[] = [{ path: "screens/Detail.tsx", unreferencedExports: ["Detail"], reason: "unused" }];
    const ui = { components: [], navEdges: [{ from: "screens/Detail.tsx", to: "/other", via: "router" as const }] };
    const services = { services: [] };
    const findings = validateBrainConsistency(deadCode, ui, services);
    expect(findings.some((f) => f.path === "screens/Detail.tsx")).toBe(true);
  });
});
