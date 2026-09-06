/**
 * AUN1 Section 24 — World Model contract test (web mirror).
 */
import { describe, test, expect } from "bun:test";
import { buildGraph } from "./dependencyGraph";
import { buildKnowledgeGraph } from "./knowledgeGraph";
import { buildWorldModel, impactOfExternalChange } from "./worldModel";
import type { ProjectFile } from "../types";
import type { ProjectIndex } from "../projectIndex";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("Section 24 — World Model: deterministic detection from manifests + imports", () => {
  const files = [
    file(
      "web/package.json",
      JSON.stringify({ dependencies: { react: "^18.0.0", "@supabase/supabase-js": "^2.0.0", "left-pad": "^1.0.0" } }),
    ),
    file("web/src/lib/auth.ts", `import { createClient } from "@supabase/supabase-js";\nexport function login() { createClient("", ""); }`),
    file("web/src/lib/screen.ts", `import { login } from "./auth";\nexport function Screen() { login(); }`),
  ];
  const depGraph = buildGraph(files);
  const index: ProjectIndex = { projectId: "p1", files: {}, updatedAt: Date.now() };
  for (const f of files) index.files[f.path] = { path: f.path, hash: "h", purpose: "x", exports: [], dependsOn: [], routes: [], updatedAt: Date.now() };
  const knowledgeGraph = buildKnowledgeGraph(index, depGraph);
  const world = buildWorldModel(files, depGraph, knowledgeGraph);

  test("a known dependency (supabase) is detected from package.json", () => {
    expect(world.systems["supabase"]).toBeTruthy();
    expect(world.systems["supabase"].kind).toBe("backend_platform");
  });

  test("an unrecognized dependency is recorded as low-confidence other_service, never silently ignored", () => {
    const other = world.systems["other_left_pad"];
    expect(other).toBeTruthy();
    expect(other.kind).toBe("other_service");
    expect(other.confidence).toBeLessThan(0.5);
  });

  test("usedByFilePaths expands to depth-1 dependents via the DependencyGraph", () => {
    const supabase = world.systems["supabase"];
    expect(supabase.usedByFilePaths).toContain("web/src/lib/auth.ts");
    expect(supabase.usedByFilePaths).toContain("web/src/lib/screen.ts");
  });

  test("impactOfExternalChange returns the correct affected files for a known system", () => {
    const impact = impactOfExternalChange(world, "supabase");
    expect(impact.affectedFilePaths).toContain("web/src/lib/auth.ts");
  });

  test("impactOfExternalChange returns empty sets for an unknown systemId, never throws", () => {
    const impact = impactOfExternalChange(world, "does-not-exist");
    expect(impact.affectedFeatureIds).toEqual([]);
    expect(impact.affectedFilePaths).toEqual([]);
  });
});
