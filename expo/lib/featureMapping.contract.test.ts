/**
 * AUN2 Project Brain phase — contract tests for featureMapping.ts (Section 5/33).
 * Proves real grouping behavior on real ProjectIndex shapes, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectIndex, FileIndexEntry } from "@/lib/projectIndex";
import { buildFeatureMap, formatFeatureMap } from "@/lib/featureMapping";

function entry(path: string, partial: Partial<FileIndexEntry> = {}): FileIndexEntry {
  return { path, hash: "h", purpose: "Project file", exports: [], dependsOn: [], updatedAt: 0, ...partial };
}

function index(files: FileIndexEntry[]): ProjectIndex {
  const map: Record<string, FileIndexEntry> = {};
  for (const f of files) map[f.path] = f;
  return { projectId: "p1", files: map, updatedAt: 1 };
}

describe("featureMapping (AUN2 Project Brain, Section 5)", () => {
  test("groups files under a shared non-generic folder segment into one feature", () => {
    const idx = index([
      entry("app/settings/index.tsx"),
      entry("app/settings/notifications.tsx"),
      entry("lib/settingsStore.ts"),
    ]);
    const groups = buildFeatureMap(idx);
    const settings = groups.find((g) => g.name === "settings");
    expect(settings).toBeDefined();
    expect(settings!.files.length).toBe(2);
    expect(settings!.files).toContain("app/settings/index.tsx");
    expect(settings!.files).toContain("app/settings/notifications.tsx");
  });

  test("does not report a single-file group as a feature (noise filter)", () => {
    const idx = index([entry("app/onboarding/welcome.tsx"), entry("lib/other.ts")]);
    const groups = buildFeatureMap(idx);
    expect(groups.find((g) => g.name === "onboarding")).toBeUndefined();
  });

  test("formatFeatureMap is empty for no groups, non-empty otherwise", () => {
    expect(formatFeatureMap([])).toBe("");
    const idx = index([entry("app/settings/index.tsx"), entry("app/settings/notifications.tsx")]);
    const block = formatFeatureMap(buildFeatureMap(idx));
    expect(block.length).toBeGreaterThan(0);
    expect(block).toContain("settings");
  });
});
