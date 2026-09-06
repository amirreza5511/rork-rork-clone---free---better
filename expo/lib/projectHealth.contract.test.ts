/**
 * AUN2 Project Brain phase — contract tests for projectHealth.ts (Sections
 * 15/16/18/33). Proves the real duplicate-logic/dead-code/health-rollup
 * functions on real ProjectIndex shapes, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectIndex, FileIndexEntry } from "@/lib/projectIndex";
import { buildArchitectureModel } from "@/lib/architectureModel";
import { detectDuplicateLogic, detectDeadCode, buildProjectHealthReport, formatProjectHealthReport } from "@/lib/projectHealth";

function entry(path: string, partial: Partial<FileIndexEntry> = {}): FileIndexEntry {
  return { path, hash: "h", purpose: "Project file", exports: [], dependsOn: [], updatedAt: 0, ...partial };
}

function index(files: FileIndexEntry[]): ProjectIndex {
  const map: Record<string, FileIndexEntry> = {};
  for (const f of files) map[f.path] = f;
  return { projectId: "p1", files: map, updatedAt: 1 };
}

describe("projectHealth (AUN2 Project Brain, Sections 15/16/18)", () => {
  test("flags two unrelated files that export the same meaningful names as possible duplicate logic", () => {
    const idx = index([
      entry("a/formatDate.ts", { exports: ["formatDateLong", "formatDateShort"] }),
      entry("b/dateHelpers.ts", { exports: ["formatDateLong", "formatDateShort"] }),
      entry("c/unrelated.ts", { exports: ["totallyDifferent"] }),
    ]);
    const findings = detectDuplicateLogic(idx);
    expect(findings.length).toBe(1);
    expect(findings[0].paths.sort()).toEqual(["a/formatDate.ts", "b/dateHelpers.ts"]);
    expect(findings[0].sharedExports).toContain("formatDateLong");
  });

  test("does not flag duplicate logic when one file legitimately depends on the other", () => {
    const idx = index([
      entry("a/util.ts", { exports: ["helperOne", "helperTwo"] }),
      entry("b/reexport.ts", { exports: ["helperOne", "helperTwo"], dependsOn: ["a/util.ts"] }),
    ]);
    expect(detectDuplicateLogic(idx)).toEqual([]);
  });

  test("flags a file whose exports nothing else depends on as possible dead code, excluding entry points", () => {
    const idx = index([
      entry("lib/orphan.ts", { exports: ["neverUsedHelper"] }),
      entry("app/index.tsx", { exports: ["App"] }), // entry point — must NOT be flagged
      entry("lib/used.ts", { exports: ["realHelper"] }),
      entry("app/screen.tsx", { exports: ["Screen"], dependsOn: ["lib/used.ts"] }),
    ]);
    const dead = detectDeadCode(idx);
    const paths = dead.map((d) => d.path);
    expect(paths).toContain("lib/orphan.ts");
    expect(paths).not.toContain("app/index.tsx");
    expect(paths).not.toContain("lib/used.ts");
  });

  test("project health report rolls up findings into an inspectable, bounded score", () => {
    const idx = index([
      entry("a/dup.ts", { exports: ["sharedNameOne", "sharedNameTwo"] }),
      entry("b/dup.ts", { exports: ["sharedNameOne", "sharedNameTwo"] }),
      entry("lib/orphan.ts", { exports: ["unusedThing"] }),
      entry("components/Home.tsx", { exports: ["Home"] }),
    ]);
    const architecture = buildArchitectureModel(idx);
    const report = buildProjectHealthReport(idx, architecture);
    expect(report.duplicates.length).toBeGreaterThan(0);
    expect(report.deadCode.length).toBeGreaterThan(0);
    expect(report.score).toBeGreaterThanOrEqual(0);
    expect(report.score).toBeLessThanOrEqual(100);
    const block = formatProjectHealthReport(report);
    expect(block).toContain("Project health score");
    expect(block).toContain("advisory only, never auto-applied");
  });

  test("a perfectly clean, well-referenced project produces no findings and an empty (non-noisy) format block", () => {
    const idx = index([
      entry("lib/helper.ts", { exports: ["doThing"] }),
      entry("components/Home.tsx", { exports: ["Home"], dependsOn: ["lib/helper.ts"] }),
      entry("app/index.tsx", { exports: ["App"], dependsOn: ["components/Home.tsx"] }),
    ]);
    const architecture = buildArchitectureModel(idx);
    const report = buildProjectHealthReport(idx, architecture);
    expect(report.duplicates).toEqual([]);
    expect(report.deadCode).toEqual([]);
    expect(report.score).toBe(100);
    expect(formatProjectHealthReport(report)).toBe("");
  });
});
