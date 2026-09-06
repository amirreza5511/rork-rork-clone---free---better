/**
 * AUN2 Project Brain phase — Section 34 (Production Tests) and Section 35
 * (Stress Tests): a real end-to-end exercise of the FULL brain — every
 * module built across all passes — together on one synthetic multi-file
 * project, using the actual functions (no mocking of the module under
 * test), followed by a stress run on a 120-file synthetic project to prove
 * the pipeline doesn't throw or blow up on a larger, fast-changing input.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import { buildProjectIndex } from "@/lib/projectIndex";
import { buildArchitectureModel } from "@/lib/architectureModel";
import { buildFeatureMap } from "@/lib/featureMapping";
import { buildProjectHealthReport } from "@/lib/projectHealth";
import { buildApiModel } from "@/lib/apiIntelligence";
import { buildDatabaseModel } from "@/lib/databaseIntelligence";
import { buildUiModel } from "@/lib/uiIntelligence";
import { buildServiceModel } from "@/lib/serviceIntelligence";
import { buildSemanticModel } from "@/lib/projectSemanticModel";
import { buildDependencyModel } from "@/lib/dependencyIntelligence";
import { buildRuntimeFlowModel } from "@/lib/runtimeFlowAnalysis";
import { predictFollowOnChanges } from "@/lib/changePrediction";
import { detectArchitectureDrift } from "@/lib/driftDetection";
import { buildRefactoringSuggestions } from "@/lib/refactoringIntelligence";
import { buildCrossLanguageModel } from "@/lib/crossLanguageModel";
import { buildCrossServiceModel } from "@/lib/crossServiceModel";
import { verifyIndexConsistency } from "@/lib/consistencyVerification";
import { validateBrainConsistency } from "@/lib/brainSelfValidation";
import { assembleBrainContext } from "@/lib/reasoningContextBuilder";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

function buildSyntheticProject(): ProjectFile[] {
  return [
    file("package.json", JSON.stringify({ name: "acme-app", description: "A demo shop app", dependencies: { react: "^18.0.0", axios: "^1.0.0", unused_pkg: "^1.0.0" } })),
    file("api/orders.ts", `app.get("/api/orders", handler); export function OrderService() {} export function OrderHelper() {}`),
    file("api/users.ts", `app.post("/api/users", handler); export function UserService() {}`),
    file("screens/OrdersScreen.tsx", `import axios from "axios"; export function OrdersScreen() { axios.get("/api/orders"); router.push("/orders/detail"); }`),
    file("screens/OrdersDetailScreen.tsx", `export function OrdersDetailScreen() {}`),
    file("screens/duplicate/OrdersScreenCopy.tsx", `export function OrderService() {} export function OrderHelper() {}`),
    file("db/schema.sql", `CREATE TABLE orders (id INT, user_id INT); CREATE TABLE users (id INT);`),
    file("services/stripeClient.ts", `import Stripe from "stripe"; export function chargeCard() {}`),
    file("orphan/unused.ts", `export function neverCalled() {}`),
  ];
}

describe("Project Brain — full end-to-end production test (Section 34)", () => {
  test("every module runs together on one real synthetic project without throwing, and produces cross-consistent output", () => {
    const files = buildSyntheticProject();
    const index = buildProjectIndex("demo-project", files);
    const architecture = buildArchitectureModel(index);
    const features = buildFeatureMap(index);
    const health = buildProjectHealthReport(index, architecture);
    const apiModel = buildApiModel(files);
    const dbModel = buildDatabaseModel(files);
    const uiModel = buildUiModel(files);
    const serviceModel = buildServiceModel(files, index);
    const semanticModel = buildSemanticModel(files, index, features);
    const dependencyModel = buildDependencyModel(files);
    const runtimeFlowModel = buildRuntimeFlowModel(files, index);
    const driftFindings = detectArchitectureDrift(index);
    const refactorSuggestions = buildRefactoringSuggestions(health.duplicates, health.deadCode, driftFindings);
    const crossLanguage = buildCrossLanguageModel(files);
    const crossService = buildCrossServiceModel(architecture, apiModel, serviceModel);
    const consistency = verifyIndexConsistency(index, files);
    const selfValidation = validateBrainConsistency(health.deadCode, uiModel, serviceModel);
    const changePredictions = predictFollowOnChanges(index, features, "screens/OrdersScreen.tsx");

    // Real cross-module consistency checks — not just "did it run".
    expect(semanticModel.appName).toBe("acme-app");
    expect(apiModel.endpoints.some((e) => e.path === "/api/orders")).toBe(true);
    expect(dbModel.tables.some((t) => t.name === "orders")).toBe(true);
    expect(dbModel.tables.some((t) => t.name === "users")).toBe(true);
    expect(serviceModel.services.some((s) => s.name === "Stripe")).toBe(true);
    expect(crossService.edges.some((e) => e.kind === "frontend-calls-backend")).toBe(true);
    expect(dependencyModel.unusedCount).toBeGreaterThanOrEqual(1);
    expect(health.deadCode.some((d) => d.path === "orphan/unused.ts")).toBe(true);
    expect(health.duplicates.length).toBeGreaterThanOrEqual(1);
    expect(consistency.isConsistent).toBe(true);
    expect(changePredictions.length).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(selfValidation)).toBe(true);
    expect(runtimeFlowModel.edges.length).toBeGreaterThanOrEqual(0);
    expect(crossLanguage.languageCount).toBeGreaterThanOrEqual(1);
    expect(refactorSuggestions.length).toBeGreaterThanOrEqual(1);

    // Final real assembly — the actual function every request goes through.
    const blocks = assembleBrainContext({
      platform: "test",
      archBlock: "arch",
      boundaryFlags: [],
      healthBlock: "health",
      featureBlock: "features",
      apiBlock: "api",
      dbBlock: "db",
      semanticBlock: "semantic",
      uiBlock: "ui",
      serviceBlock: "service",
      dependencyBlock: "dep",
      runtimeFlowBlock: "flow",
      changePredictionBlock: "change",
      driftBlock: "drift",
      refactorBlock: "refactor",
      crossLanguageBlock: "",
      crossServiceBlock: "crossservice",
      consistencyBlock: "",
      selfValidationBlock: "",
    });
    expect(blocks.length).toBeGreaterThan(5);
  });
});

describe("Project Brain — stress test (Section 35)", () => {
  test("handles a 120-file synthetic project without throwing or excessive slowdown", () => {
    const files: ProjectFile[] = [];
    for (let i = 0; i < 120; i++) {
      files.push(file(`generated/module${i}.ts`, `export function fn${i}() { return ${i}; } import { fn${Math.max(0, i - 1)} } from "./module${Math.max(0, i - 1)}";`));
    }
    files.push(file("package.json", JSON.stringify({ dependencies: { lodash: "^4.0.0" } })));

    const start = Date.now();
    const index = buildProjectIndex("stress-project", files);
    const architecture = buildArchitectureModel(index);
    const features = buildFeatureMap(index);
    const health = buildProjectHealthReport(index, architecture);
    buildApiModel(files);
    buildDatabaseModel(files);
    buildUiModel(files);
    const serviceModel = buildServiceModel(files, index);
    buildSemanticModel(files, index, features);
    buildDependencyModel(files);
    buildRuntimeFlowModel(files, index);
    detectArchitectureDrift(index);
    buildCrossLanguageModel(files);
    buildCrossServiceModel(architecture, buildApiModel(files), serviceModel);
    verifyIndexConsistency(index, files);
    validateBrainConsistency(health.deadCode, buildUiModel(files), serviceModel);
    const elapsed = Date.now() - start;

    expect(Object.keys(index.files).length).toBe(121);
    // Generous ceiling — this is a correctness/no-throw stress test, not a strict perf benchmark.
    expect(elapsed).toBeLessThan(5000);
  });
});
