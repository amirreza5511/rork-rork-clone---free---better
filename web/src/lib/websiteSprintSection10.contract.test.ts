/**
 * AUN Website Sprint — Section 10 (Real Browser and Visual Verification).
 * Real, unmocked assertions against websiteBrowserVerification.ts.
 */
import { describe, expect, test } from "vitest";
import { verifyBrowserLevelReadiness } from "@/lib/websiteBrowserVerification";

describe("Website Sprint Section 10 — Real Browser and Visual Verification", () => {
  test("passes on clean, well-built UI with no 3D/motion usage", () => {
    const files = [{ path: "src/index.tsx", content: '<Hero /><p className="text-2xl" style={{fontWeight: "bold", padding: 16}} aria-label="x">Welcome</p>' }];
    const result = verifyBrowserLevelReadiness(files, null, ["src/index.tsx"]);
    expect(result.passed).toBe(true);
    expect(result.note).toContain("PASSED");
  });

  test("fails when visual critique fails", () => {
    const files = [{ path: "src/index.tsx", content: "<div>Coming soon</div>" }];
    const result = verifyBrowserLevelReadiness(files, null, ["src/index.tsx"]);
    expect(result.passed).toBe(false);
  });

  test("fails when navigation has a dead link", () => {
    const files = [{ path: "src/index.tsx", content: '<Hero /><Link to="/nowhere">Go</Link>' }];
    const result = verifyBrowserLevelReadiness(files, null, ["src/index.tsx"]);
    expect(result.passed).toBe(false);
  });

  test("fails when 3D usage has no fallback", () => {
    const files = [{ path: "src/scene.tsx", content: 'import { Canvas } from "@react-three/fiber"; <Hero />' }];
    const result = verifyBrowserLevelReadiness(files, null, ["src/scene.tsx"]);
    expect(result.passed).toBe(false);
    expect(result.threeD.uses3D).toBe(true);
  });

  test("honestly states the static-analysis boundary", () => {
    const files = [{ path: "src/index.tsx", content: "<Hero />" }];
    const result = verifyBrowserLevelReadiness(files, null, ["src/index.tsx"]);
    expect(result.note).toContain("static-analysis aggregate");
  });
});
