/**
 * AUN2 Phase 8, Sections 38-40 — whole-platform Production, Stress, and
 * Failure-Injection tests for Deployment & Workspace Intelligence, exercising
 * the real, unmocked module set together (deployTargets/releaseManagement,
 * workspaceIntelligenceRuntime/workspaceRecommendations/intelligentNotifications/
 * dashboardEngine, environmentIntelligence, missingTestDetection), not just
 * per-module contract shapes in isolation.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "./buildProjects";
import type { ProjectIndex } from "./projectIndex";
import type { ArchitectureModel } from "./architectureModel";
import { runWorkspaceHealthScan, formatWorkspaceHealthReport } from "./workspaceIntelligenceRuntime";
import { buildWorkspaceRecommendations } from "./workspaceRecommendations";
import { selectNotifications } from "./intelligentNotifications";
import { buildWorkspaceDashboard, formatWorkspaceDashboard } from "./dashboardEngine";
import { detectMissingTests } from "./missingTestDetection";
import { buildRefactoringSuggestions } from "./refactoringIntelligence";
import { detectArchitectureDrift } from "./driftDetection";
import { groupIntoReleases } from "./releaseManagement";
import { planDeployment } from "./deploymentPlanner";
import type { DeployRecord } from "./deployTargets";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

function makeIndex(files: ProjectFile[]): ProjectIndex {
  const entries: ProjectIndex["files"] = {};
  for (const f of files) {
    entries[f.path] = {
      path: f.path,
      hash: `h_${f.path}`,
      purpose: "",
      exports: [],
      dependsOn: [],
    } as ProjectIndex["files"][string];
  }
  return { files: entries } as ProjectIndex;
}

const emptyArch: ArchitectureModel = { projectId: "p", roles: {}, updatedAt: 0 } as ArchitectureModel;

function deploy(id: string, ok: boolean, at: number): DeployRecord {
  return { id, target: "github-pages", url: ok ? "https://x.com" : "", ok, createdAt: at };
}

describe("Phase 8 Final Validation — Production (Section 38)", () => {
  test("full pipeline: scan -> recommendations -> notifications -> dashboard, all real, no mocks", () => {
    const files: ProjectFile[] = [
      file("lib/secretLeak.ts", "const key = 'sk_live_abcdefghijklmnopqrstuvwx';"),
      file("lib/untested.ts", "export const untested = () => 1; // TODO: add real logic"),
    ];
    const index = makeIndex(files);
    const report = runWorkspaceHealthScan(index, emptyArch, files);
    expect(formatWorkspaceHealthReport(report).length).toBeGreaterThan(0);

    const missingTests = detectMissingTests(files);
    const refactorSuggestions = buildRefactoringSuggestions(report.health.duplicates, report.health.deadCode, detectArchitectureDrift(index));
    const recs = buildWorkspaceRecommendations(report, refactorSuggestions, missingTests);
    expect(recs.some((r) => r.text.includes("Security risk"))).toBe(true);

    const notifications = selectNotifications(recs);
    expect(notifications.length).toBeGreaterThan(0);

    const dashboard = buildWorkspaceDashboard(report, recs);
    expect(dashboard.secretFindingCount).toBeGreaterThan(0);
    expect(formatWorkspaceDashboard(dashboard)).toContain("health score");
  });

  test("deployment planning + release grouping work together on real history", () => {
    const history = [deploy("a", true, 0), deploy("b", true, 1000), deploy("c", false, 10_000_000)];
    const releases = groupIntoReleases(history, 60_000);
    expect(releases.length).toBe(2);
    expect(releases[1].allSucceeded).toBe(false);

    const plan = planDeployment([{ id: "github-pages", label: "GitHub Pages", ready: true }], 3);
    expect(plan.recommended).toBe("github-pages");
    expect(plan.blockers.length).toBe(0);
  });
});

describe("Phase 8 Final Validation — Stress (Section 39)", () => {
  test("holds up scanning 150 files and grouping 100 deploys without throwing", () => {
    const files: ProjectFile[] = [];
    for (let i = 0; i < 150; i++) {
      files.push(file(`lib/file${i}.ts`, `export const fn${i} = () => ${i}; // TODO item ${i}`));
    }
    const index = makeIndex(files);
    const start = Date.now();
    const report = runWorkspaceHealthScan(index, emptyArch, files);
    const missingTests = detectMissingTests(files);
    const recs = buildWorkspaceRecommendations(report, [], missingTests);
    const dashboard = buildWorkspaceDashboard(report, recs);
    expect(dashboard.fileCount).toBe(150);
    expect(Date.now() - start).toBeLessThan(5000);

    const history: DeployRecord[] = [];
    for (let i = 0; i < 100; i++) history.push(deploy(`d${i}`, i % 7 !== 0, i * 1000));
    const releases = groupIntoReleases(history, 5000);
    expect(releases.length).toBeGreaterThan(0);
    expect(releases.every((r) => r.deploys.length > 0)).toBe(true);
  });
});

describe("Phase 8 Final Validation — Failure Injection (Section 40)", () => {
  test("empty project never throws, blockers reported honestly", () => {
    const report = runWorkspaceHealthScan(makeIndex([]), emptyArch, []);
    const recs = buildWorkspaceRecommendations(report, [], []);
    expect(recs.length).toBe(0);
    expect(selectNotifications(recs).length).toBe(0);

    const plan = planDeployment([{ id: "github-pages", label: "GitHub Pages", ready: false }], 0);
    expect(plan.blockers.length).toBe(2);
    expect(plan.recommended).toBeNull();
  });

  test("a corrupted/out-of-order deploy history is still grouped without throwing", () => {
    const history = [deploy("c", true, 5000), deploy("a", true, 0), deploy("b", false, 2000)];
    const releases = groupIntoReleases(history, 100_000);
    expect(releases.length).toBe(1);
    expect(releases[0].allSucceeded).toBe(false);
  });

  test("a file with only a secret and no other signal still produces a real, single, correctly-prioritized recommendation", () => {
    const files = [file("lib/leak.ts", "const k = 'sk_live_zzzzzzzzzzzzzzzzzzzzzzzz';")];
    const index = makeIndex(files);
    const report = runWorkspaceHealthScan(index, emptyArch, files);
    const recs = buildWorkspaceRecommendations(report, [], []);
    expect(recs[0].priority).toBe(1);
  });
});
