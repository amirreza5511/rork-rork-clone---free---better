/**
 * AUN Website Sprint — Section 6 (3D Website Intelligence).
 * Real, unmocked assertions against website3DIntelligence.ts.
 */
import { describe, expect, test } from "bun:test";
import { assess3DWebsiteExperience } from "@/lib/website3DIntelligence";

describe("Website Sprint Section 6 — 3D Website Intelligence", () => {
  test("no 3D usage detected for ordinary UI files", () => {
    const files = [{ path: "app/index.tsx", content: "<View><Text>Hello</Text></View>" }];
    const result = assess3DWebsiteExperience(files);
    expect(result.uses3D).toBe(false);
    expect(result.signals).toHaveLength(0);
  });

  test("flags a GLTF-loading scene with no Suspense fallback", () => {
    const files = [{ path: "app/scene.tsx", content: 'import { Canvas } from "@react-three/fiber"; useGLTF("model.glb");' }];
    const result = assess3DWebsiteExperience(files);
    expect(result.uses3D).toBe(true);
    expect(result.signals.some((s) => s.label === "missing-loading-strategy")).toBe(true);
  });

  test("flags missing fallback experience for WebGL-unsupported devices", () => {
    const files = [{ path: "app/scene.tsx", content: 'import { Canvas } from "@react-three/fiber";' }];
    const result = assess3DWebsiteExperience(files);
    expect(result.signals.some((s) => s.label === "no-fallback-experience")).toBe(true);
  });

  test("does not flag a well-built 3D scene with loading/fallback/responsive handling", () => {
    const files = [{
      path: "app/scene.tsx",
      content: 'import { Canvas } from "@react-three/fiber"; useGLTF("model.glb"); <Suspense fallback={<Loader />}><ErrorBoundary>{useThree()}</ErrorBoundary></Suspense>',
    }];
    const result = assess3DWebsiteExperience(files);
    expect(result.uses3D).toBe(true);
    expect(result.signals).toHaveLength(0);
  });

  test("flags heavy shadow usage as a performance-budget risk", () => {
    const content = 'import { Canvas } from "@react-three/fiber"; ' + "castShadow receiveShadow ".repeat(4);
    const files = [{ path: "app/scene.tsx", content }];
    const result = assess3DWebsiteExperience(files);
    expect(result.signals.some((s) => s.label === "heavy-shadow-usage")).toBe(true);
  });
});
