/**
 * AUN2 Phase 8, Sections 17/29/32 — contract tests for releaseManagement.ts,
 * missingTestDetection.ts, workspaceRecommendations.ts.
 */
import { describe, expect, test } from "vitest";
import { groupIntoReleases, formatRelease } from "@/lib/releaseManagement";
import { detectMissingTests, formatMissingTestFindings } from "@/lib/missingTestDetection";
import { buildWorkspaceRecommendations, formatWorkspaceRecommendations } from "@/lib/workspaceRecommendations";
import type { DeployRecord } from "@/lib/deployTargets";
import type { ProjectFile } from "@/lib/types";

function deploy(id: string, target: "github-pages" | "own-server", ok: boolean, at: number): DeployRecord {
  return { id, target, url: ok ? "https://x.com" : "", ok, createdAt: at };
}

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("releaseManagement (Section 17)", () => {
  test("groups close-together deploys into one release", () => {
    const releases = groupIntoReleases([deploy("a", "github-pages", true, 1000), deploy("b", "github-pages", true, 2000)], 60000);
    expect(releases.length).toBe(1);
    expect(releases[0].allSucceeded).toBe(true);
  });

  test("splits deploys far apart into separate releases", () => {
    const releases = groupIntoReleases([deploy("a", "github-pages", true, 0), deploy("b", "github-pages", true, 1_000_000)], 1000);
    expect(releases.length).toBe(2);
  });

  test("flags a release with a failure", () => {
    const releases = groupIntoReleases([deploy("a", "own-server", false, 0)]);
    expect(releases[0].allSucceeded).toBe(false);
    expect(formatRelease(releases[0])).toContain("failed");
  });
});

describe("missingTestDetection (Section 29)", () => {
  test("flags a file with no matching test", () => {
    const findings = detectMissingTests([file("lib/foo.ts", "export const foo = 1;")]);
    expect(findings.length).toBe(1);
  });

  test("does not flag a file that has a matching test", () => {
    const findings = detectMissingTests([
      file("lib/foo.ts", "export const foo = 1;"),
      file("lib/foo.contract.test.ts", "test('x', () => {});"),
    ]);
    expect(findings.length).toBe(0);
  });

  test("format returns empty for no findings", () => {
    expect(formatMissingTestFindings([])).toBe("");
  });
});

describe("workspaceRecommendations (Section 32)", () => {
  test("merges and prioritizes real findings", () => {
    const report = {
      health: { projectId: "p", fileCount: 1, duplicates: [], deadCode: [{ path: "a.ts", unreferencedExports: ["x"], reason: "unused" }], architectureGaps: [], score: 90, updatedAt: 0 },
      todos: [{ path: "a.ts", line: 1, kind: "TODO" as const, text: "fix this" }],
      envUsage: [],
      secretFindings: [{ path: "b.ts", detail: "hardcoded key" }],
    };
    const recs = buildWorkspaceRecommendations(report, ["consolidate X into Y"], []);
    expect(recs[0].text).toContain("Security risk");
    expect(formatWorkspaceRecommendations(recs).length).toBeGreaterThan(0);
  });
});
