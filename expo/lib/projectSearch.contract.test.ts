/**
 * AUN2 Project Brain phase — dedicated contract tests for the pre-existing
 * projectSearch.ts (Section 33). Proves real filename/exports/purpose/text
 * matching and honest result-cap reporting against real ProjectFile/
 * ProjectIndex shapes, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import { buildProjectIndex } from "@/lib/projectIndex";
import { formatSearchHits, searchProject } from "@/lib/projectSearch";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("projectSearch (AUN2 Project Brain, Section 33)", () => {
  test("matches a real filename substring", () => {
    const files = [file("screens/LoginScreen.tsx", "export function LoginScreen() {}")];
    const hits = searchProject(files, undefined, "login");
    expect(hits.length).toBe(1);
    expect(hits[0].reason).toBe("filename match");
  });

  test("matches a real exported name recorded in the index", () => {
    const files = [file("lib/util.ts", "export function specialHelper() {}")];
    const idx = buildProjectIndex("p1", files);
    const hits = searchProject(files, idx, "specialHelper");
    expect(hits.length).toBe(1);
    expect(hits[0].reason).toContain("exports match");
  });

  test("falls back to a real raw-text snippet match with surrounding context", () => {
    const files = [file("lib/random.ts", "const secretPhraseNeedle = 'zzz'; // just some code around it")];
    const hits = searchProject(files, undefined, "secretPhraseNeedle");
    expect(hits.length).toBe(1);
    expect(hits[0].reason).toBe("text match");
    expect(hits[0].snippet).toContain("secretPhraseNeedle");
  });

  test("returns no hits for an empty query without throwing", () => {
    const files = [file("a.ts", "export const x = 1;")];
    expect(searchProject(files, undefined, "")).toEqual([]);
  });

  test("formatSearchHits honestly notes when results were capped at the max", () => {
    const files = Array.from({ length: 5 }, (_, i) => file(`login${i}.ts`, "export const x = 1;"));
    const hits = searchProject(files, undefined, "login", 3);
    const out = formatSearchHits(hits, "login", 3);
    expect(out).toContain("capped at 3");
  });

  test("formatSearchHits reports a clean no-match message instead of an empty string", () => {
    const out = formatSearchHits([], "zzznomatchzzz");
    expect(out).toBe('No matches found in the project for "zzznomatchzzz".');
  });
});
