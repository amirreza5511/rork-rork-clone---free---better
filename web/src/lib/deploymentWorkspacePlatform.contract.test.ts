/**
 * AUN2 Phase 8, Sections 1/3/4/19/28 — contract tests for deploymentPlanner.ts,
 * todoDiscovery.ts, workspaceIntelligenceRuntime.ts.
 */
import { describe, expect, test } from "bun:test";
import { planDeployment, formatDeploymentPlan } from "./deploymentPlanner";
import { discoverTodos, formatTodoFindings } from "./todoDiscovery";
import { runWorkspaceHealthScan, formatWorkspaceHealthReport } from "./workspaceIntelligenceRuntime";
import type { ProjectFile } from "./buildProjects";
import { buildProjectIndex } from "./projectIndex";
import { classifyFileRole } from "./architectureModel";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("deploymentPlanner (Sections 1/3/4)", () => {
  test("blocks when no files to deploy", () => {
    const plan = planDeployment([{ id: "github-pages", label: "GitHub Pages", ready: true }], 0);
    expect(plan.blockers.length).toBeGreaterThan(0);
  });

  test("blocks when no target ready", () => {
    const plan = planDeployment([{ id: "github-pages", label: "GitHub Pages", ready: false }], 3);
    expect(plan.blockers.some((b) => b.includes("No deploy target"))).toBe(true);
  });

  test("recommends github-pages when ready", () => {
    const plan = planDeployment([
      { id: "own-server", label: "Own server", ready: true },
      { id: "github-pages", label: "GitHub Pages", ready: true },
    ], 3);
    expect(plan.recommended).toBe("github-pages");
    expect(formatDeploymentPlan(plan)).toContain("github-pages");
  });
});

describe("todoDiscovery (Section 28)", () => {
  test("finds a real TODO marker with detail", () => {
    const findings = discoverTodos([file("app/index.tsx", "// TODO: wire up the real API call")]);
    expect(findings.length).toBe(1);
    expect(findings[0].kind).toBe("TODO");
    expect(findings[0].text).toContain("wire up");
  });

  test("format returns empty when no findings", () => {
    expect(formatTodoFindings([])).toBe("");
  });
});

describe("workspaceIntelligenceRuntime (Section 19)", () => {
  test("sequences health + todos + env scans into one report", async () => {
    const files = [
      file("app/index.tsx", "// TODO: add loading state\nexport default function Home(){return null;}"),
      file("app/config.ts", "export const url = process.env.EXPO_PUBLIC_API;"),
    ];
    const index = await buildProjectIndex("p1", files);
    const architecture = { roles: { frontend: ["app/index.tsx"] } } as any;
    const report = runWorkspaceHealthScan(index, architecture, files);
    expect(report.todos.length).toBe(1);
    expect(report.envUsage.length).toBe(1);
    const text = formatWorkspaceHealthReport(report);
    expect(text.length).toBeGreaterThan(0);
  });
});
