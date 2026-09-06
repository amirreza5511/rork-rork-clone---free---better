/**
 * AUN2 Project Brain phase — contract tests for projectSemanticModel.ts
 * (Section 1). Proves real declared-identity extraction and recurring-
 * concept detection on realistic multi-file source, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex } from "@/lib/projectIndex";
import { buildProjectIndex } from "@/lib/projectIndex";
import { buildFeatureMap } from "@/lib/featureMapping";
import { buildSemanticModel, formatSemanticModel } from "@/lib/projectSemanticModel";

function indexOf(files: ProjectFile[]): ProjectIndex {
  return buildProjectIndex("test-project", files);
}

describe("projectSemanticModel (AUN2 Project Brain, Section 1)", () => {
  test("reads the real declared name/description from package.json, not a guess", () => {
    const files: ProjectFile[] = [
      { path: "package.json", content: JSON.stringify({ name: "aun-deep-mind", description: "An AI build agent." }) },
    ];
    const model = buildSemanticModel(files, indexOf(files), []);
    expect(model.appName).toBe("aun-deep-mind");
    expect(model.appDescription).toBe("An AI build agent.");
  });

  test("reads app.json's expo.name/description when package.json is absent", () => {
    const files: ProjectFile[] = [{ path: "app.json", content: JSON.stringify({ expo: { name: "MyApp", description: "A mobile app." } }) }];
    const model = buildSemanticModel(files, indexOf(files), []);
    expect(model.appName).toBe("MyApp");
    expect(model.appDescription).toBe("A mobile app.");
  });

  test("carries over the real Section 5 feature domains, not recomputed", () => {
    const files: ProjectFile[] = [
      { path: "app/settings/index.tsx", content: "export default function SettingsScreen() { return null; }" },
      { path: "app/settings/notifications.tsx", content: "export default function NotificationsScreen() { return null; }" },
    ];
    const index = indexOf(files);
    const features = buildFeatureMap(index);
    const model = buildSemanticModel(files, index, features);
    expect(model.domains).toEqual(features.map((f) => f.name));
    expect(model.domains).toContain("settings");
  });

  test("detects a recurring PascalCase concept appearing across multiple files' exports", () => {
    const files: ProjectFile[] = [
      { path: "src/models/Todo.ts", content: "export class Todo {}" },
      { path: "src/hooks/useTodos.ts", content: "export function Todo() {}" },
      { path: "src/screens/TodoList.tsx", content: "export default function TodoList() { const t = Todo; return t; }" },
    ];
    const index = indexOf(files);
    const model = buildSemanticModel(files, index, []);
    const concept = model.concepts.find((c) => c.name === "Todo");
    expect(concept).toBeDefined();
    expect(concept!.fileCount).toBeGreaterThanOrEqual(2);
  });

  test("formatSemanticModel produces empty string for a model with no identity/domains/concepts", () => {
    const files: ProjectFile[] = [{ path: "src/a.ts", content: "const x = 1;" }];
    const model = buildSemanticModel(files, indexOf(files), []);
    expect(formatSemanticModel(model)).toBe("");
  });
});
