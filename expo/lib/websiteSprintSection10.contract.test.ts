/**
 * AUN Website Sprint — Section 10 (Real Browser and Visual Verification).
 * Real, unmocked assertions against websiteBrowserVerification.ts.
 */
import { describe, expect, test } from "bun:test";
import { verifyBrowserLevelReadiness } from "@/lib/websiteBrowserVerification";

describe("Website Sprint Section 10 — Real Browser and Visual Verification", () => {
  test("passes on clean, well-built UI with no 3D/motion usage", () => {
    const files = [{ path: "app/index.tsx", content: '<Hero /><Text className="text-2xl" fontWeight="bold" padding={16} accessibilityLabel="x">Welcome</Text>' }];
    const result = verifyBrowserLevelReadiness(files, null, ["app/index.tsx"]);
    expect(result.passed).toBe(true);
    expect(result.note).toContain("PASSED");
  });

  test("fails when visual critique fails", () => {
    const files = [{ path: "app/index.tsx", content: "<Text>Coming soon</Text>" }];
    const result = verifyBrowserLevelReadiness(files, null, ["app/index.tsx"]);
    expect(result.passed).toBe(false);
  });

  test("fails when navigation has a dead link", () => {
    const files = [{ path: "app/index.tsx", content: '<Hero /><Link to="/nowhere">Go</Link>' }];
    const result = verifyBrowserLevelReadiness(files, null, ["app/index.tsx"]);
    expect(result.passed).toBe(false);
  });

  test("fails when 3D usage has no fallback", () => {
    const files = [{ path: "app/scene.tsx", content: 'import { Canvas } from "@react-three/fiber"; <Hero />' }];
    const result = verifyBrowserLevelReadiness(files, null, ["app/scene.tsx"]);
    expect(result.passed).toBe(false);
    expect(result.threeD.uses3D).toBe(true);
  });

  test("honestly states the static-analysis boundary", () => {
    const files = [{ path: "app/index.tsx", content: "<Hero />" }];
    const result = verifyBrowserLevelReadiness(files, null, ["app/index.tsx"]);
    expect(result.note).toContain("static-analysis aggregate");
  });
});
