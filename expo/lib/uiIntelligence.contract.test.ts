/**
 * AUN2 Project Brain phase — contract tests for uiIntelligence.ts
 * (Section 8). Proves real component extraction and navigation-flow
 * linking on realistic multi-file source, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import { buildUiModel, formatUiModel } from "@/lib/uiIntelligence";

describe("uiIntelligence (AUN2 Project Brain, Section 8)", () => {
  test("extracts real exported component definitions from .tsx files", () => {
    const files: ProjectFile[] = [{ path: "app/settings/index.tsx", content: "export default function SettingsScreen() { return null; }" }];
    const model = buildUiModel(files);
    expect(model.components).toEqual([{ name: "SettingsScreen", file: "app/settings/index.tsx" }]);
  });

  test("links a router.push navigation call back to the triggering file", () => {
    const files: ProjectFile[] = [{ path: "app/home.tsx", content: "export function Home() { router.push(\"/settings\"); }" }];
    const model = buildUiModel(files);
    expect(model.navEdges).toEqual([{ from: "app/home.tsx", to: "/settings", via: "router" }]);
  });

  test("recognizes a <Link href> navigation edge", () => {
    const files: ProjectFile[] = [{ path: "app/home.tsx", content: "export function Home() { return <Link href=\"/profile\">Profile</Link>; }" }];
    const model = buildUiModel(files);
    expect(model.navEdges).toEqual([{ from: "app/home.tsx", to: "/profile", via: "link" }]);
  });

  test("recognizes a navigation.navigate call", () => {
    const files: ProjectFile[] = [{ path: "screens/Home.tsx", content: "function go() { navigation.navigate(\"Profile\"); }" }];
    const model = buildUiModel(files);
    expect(model.navEdges).toEqual([{ from: "screens/Home.tsx", to: "Profile", via: "navigation" }]);
  });

  test("formatUiModel is empty when no components or nav edges found", () => {
    expect(formatUiModel(buildUiModel([{ path: "src/a.ts", content: "const x = 1;" }]))).toBe("");
  });
});
