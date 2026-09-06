/**
 * AUN2 Project Brain phase — dedicated contract tests for the pre-existing
 * contextSelector.ts (Sections 23/25/33). Proves the real keyword-ranked
 * file selection, dependency pull-in, and small-project fallback against
 * real ProjectFile/ProjectIndex shapes, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import { buildProjectIndex } from "@/lib/projectIndex";
import { selectRelevantContext } from "@/lib/contextSelector";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

function bigFileSet(n: number, matchPath: string): ProjectFile[] {
  const files: ProjectFile[] = [];
  for (let i = 0; i < n; i++) files.push(file(`filler${i}.ts`, "export const nothingRelevant = 1;"));
  files.push(file(matchPath, "export function loginScreen() {}"));
  return files;
}

describe("contextSelector (AUN2 Project Brain, Sections 23/25)", () => {
  test("falls back to sending everything for a small project regardless of query", () => {
    const files = [file("a.ts", "export const x = 1;"), file("b.ts", "export const y = 2;")];
    const idx = buildProjectIndex("p1", files);
    const sel = selectRelevantContext(files, idx, "totally unrelated query", "p1");
    expect(sel.narrowed).toBe(false);
    expect(sel.primary.length).toBe(files.length);
  });

  test("ranks and narrows to the real file matching the query terms on a large project", () => {
    const files = bigFileSet(20, "screens/LoginScreen.tsx");
    const idx = buildProjectIndex("p1", files);
    const sel = selectRelevantContext(files, idx, "login screen", idx.projectId + Math.random());
    expect(sel.narrowed).toBe(true);
    expect(sel.primary.some((f) => f.path === "screens/LoginScreen.tsx")).toBe(true);
    expect(sel.reasons["screens/LoginScreen.tsx"]).toBeDefined();
  });

  test("pulls in a real direct dependency of a top-matched file even if it doesn't match the query itself", () => {
    const files = [
      ...Array.from({ length: 16 }, (_, i) => file(`filler${i}.ts`, "export const nothingRelevant = 1;")),
      file("screens/LoginScreen.tsx", "// depends on lib/authHelpers.ts for login logic"),
      file("lib/authHelpers.ts", "export function checkAuth() {}"),
    ];
    const idx = buildProjectIndex("p1", files);
    const sel = selectRelevantContext(files, idx, "login screen", "p-dep-" + Math.random());
    expect(sel.primary.some((f) => f.path === "lib/authHelpers.ts")).toBe(true);
    expect(sel.reasons["lib/authHelpers.ts"]).toContain("depends on it");
  });

  test("falls back to sending everything when nothing scores above zero on a large project", () => {
    const files = bigFileSet(20, "screens/LoginScreen.tsx");
    const idx = buildProjectIndex("p1", files);
    const sel = selectRelevantContext(files, idx, "zzzznomatchzzzz", "p-nomatch-" + Math.random());
    expect(sel.narrowed).toBe(false);
    expect(sel.primary.length).toBe(files.length);
  });
});
