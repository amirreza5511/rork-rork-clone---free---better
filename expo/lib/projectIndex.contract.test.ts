/**
 * AUN2 Project Brain phase — dedicated contract tests for the pre-existing
 * projectIndex.ts (Sections 2/3/19/20/33). Proves the real incremental
 * indexing, export/dependency extraction, and ripple-effect lookup against
 * real ProjectFile shapes, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import { buildProjectIndex, findRippleEffects, formatProjectIndex } from "@/lib/projectIndex";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("projectIndex (AUN2 Project Brain, Sections 2/3/19/20)", () => {
  test("extracts real exported function/const/class names from raw content", () => {
    const idx = buildProjectIndex("p1", [
      file("a/util.ts", "export function formatName(x: string) { return x; }\nexport const helperOne = () => 1;\nexport class Thing {}"),
    ]);
    const entry = idx.files["a/util.ts"];
    expect(entry.exports).toContain("formatName");
    expect(entry.exports).toContain("helperOne");
    expect(entry.exports).toContain("Thing");
  });

  test("detects real dependsOn relationships via literal filename mentions", () => {
    const idx = buildProjectIndex("p1", [
      file("a/util.ts", "export function helper() {}"),
      file("b/screen.tsx", "// references a/util.ts for helper logic"),
    ]);
    expect(idx.files["b/screen.tsx"].dependsOn).toContain("a/util.ts");
  });

  test("incremental rebuild: unchanged file content is carried over by hash, not re-parsed", () => {
    const files = [file("a/util.ts", "export function helper() {}")];
    const first = buildProjectIndex("p1", files);
    const firstEntry = first.files["a/util.ts"];
    const second = buildProjectIndex("p1", files, first);
    expect(second.files["a/util.ts"]).toBe(firstEntry);
  });

  test("changed file content is re-parsed with a new hash", () => {
    const first = buildProjectIndex("p1", [file("a/util.ts", "export function helperOne() {}")]);
    const second = buildProjectIndex("p1", [file("a/util.ts", "export function helperTwo() {}")], first);
    expect(second.files["a/util.ts"].hash).not.toBe(first.files["a/util.ts"].hash);
    expect(second.files["a/util.ts"].exports).toContain("helperTwo");
  });

  test("findRippleEffects finds real dependents of a target file via dependsOn", () => {
    const idx = buildProjectIndex("p1", [
      file("a/util.ts", "export function helper() {}"),
      file("b/screen.tsx", "// references a/util.ts"),
      file("c/other.tsx", "nothing relevant here"),
    ]);
    const ripple = findRippleEffects(idx, "a/util.ts");
    expect(ripple.dependents).toEqual(["b/screen.tsx"]);
    expect(ripple.isShared).toBe(true);
  });

  test("findRippleEffects reports a leaf file (no dependents, no exports) as not shared", () => {
    const idx = buildProjectIndex("p1", [file("a/leaf.ts", "const x = 1;")]);
    const ripple = findRippleEffects(idx, "a/leaf.ts");
    expect(ripple.dependents).toEqual([]);
    expect(ripple.isShared).toBe(false);
  });

  test("formatProjectIndex honestly reports truncation instead of silently dropping files", () => {
    const files = Array.from({ length: 5 }, (_, i) => file(`f${i}.ts`, `export function fn${i}() {}`));
    const idx = buildProjectIndex("p1", files);
    const out = formatProjectIndex(idx, 3);
    expect(out).toContain("truncated: showing 3 of 5 files");
  });
});
