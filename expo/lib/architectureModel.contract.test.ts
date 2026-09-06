/**
 * AUN2 Project Brain phase — dedicated contract tests for the pre-existing
 * architectureModel.ts (Sections 4/33). Proves real role classification,
 * model building, roleOf lookup, and boundary-flag detection against real
 * ProjectIndex shapes, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { FileIndexEntry, ProjectIndex } from "@/lib/projectIndex";
import { buildArchitectureModel, classifyFileRole, detectBoundaryFlags, formatArchitectureModel, roleOf } from "@/lib/architectureModel";

function entry(path: string, partial: Partial<FileIndexEntry> = {}): FileIndexEntry {
  return { path, hash: "h", purpose: "Project file", exports: [], dependsOn: [], updatedAt: 0, ...partial };
}

function index(files: FileIndexEntry[]): ProjectIndex {
  const map: Record<string, FileIndexEntry> = {};
  for (const f of files) map[f.path] = f;
  return { projectId: "p1", files: map, updatedAt: 1 };
}

describe("architectureModel (AUN2 Project Brain, Section 4)", () => {
  test("classifies real path/content patterns into their correct roles", () => {
    expect(classifyFileRole("app/api/orders.ts")).toBe("backend");
    expect(classifyFileRole("lib/auth/session.ts")).toBe("auth");
    expect(classifyFileRole("lib/schema.sql")).toBe("database");
    expect(classifyFileRole("components/Card.tsx")).toBe("frontend");
    expect(classifyFileRole("__tests__/foo.test.ts")).toBe("testing");
    expect(classifyFileRole("package.json")).toBe("deployment");
  });

  test("buildArchitectureModel groups real index entries by their classified role", () => {
    const idx = index([entry("app/api/orders.ts"), entry("components/Card.tsx"), entry("lib/schema.sql")]);
    const model = buildArchitectureModel(idx);
    expect(model.roles.backend).toEqual(["app/api/orders.ts"]);
    expect(model.roles.frontend).toEqual(["components/Card.tsx"]);
    expect(model.roles.database).toEqual(["lib/schema.sql"]);
  });

  test("roleOf looks up the real role assigned to a specific path in the model", () => {
    const idx = index([entry("app/api/orders.ts")]);
    const model = buildArchitectureModel(idx);
    expect(roleOf(model, "app/api/orders.ts")).toBe("backend");
    expect(roleOf(model, "does/not/exist.ts")).toBeUndefined();
  });

  test("detectBoundaryFlags warns when an edit touches a sensitive role the request text never mentions", () => {
    const idx = index([entry("lib/auth/session.ts")]);
    const model = buildArchitectureModel(idx);
    const flags = detectBoundaryFlags(model, ["lib/auth/session.ts"], "please fix the button color");
    expect(flags.length).toBe(1);
    expect(flags[0]).toContain("lib/auth/session.ts");
  });

  test("detectBoundaryFlags does not warn when the request text actually mentions the sensitive area", () => {
    const idx = index([entry("lib/auth/session.ts")]);
    const model = buildArchitectureModel(idx);
    const flags = detectBoundaryFlags(model, ["lib/auth/session.ts"], "please fix the login session bug");
    expect(flags).toEqual([]);
  });

  test("formatArchitectureModel omits roles with zero files rather than printing empty sections", () => {
    const idx = index([entry("components/Card.tsx")]);
    const model = buildArchitectureModel(idx);
    const out = formatArchitectureModel(model);
    expect(out).toContain("Frontend / UI");
    expect(out).not.toContain("Backend / API");
  });
});
