/**
 * AUN Website Sprint — Section 14 (Performance Engineering).
 * Real, unmocked assertions against websitePerformanceEngineering.ts.
 */
import { describe, expect, test } from "bun:test";
import { evaluateWebsitePerformance } from "@/lib/websitePerformanceEngineering";

describe("Website Sprint Section 14 — Performance Engineering", () => {
  test("passes on clean files with no performance anti-patterns", () => {
    const files = [{ path: "app/index.tsx", content: "<Text>Hello</Text>" }];
    const result = evaluateWebsitePerformance(files);
    expect(result.passed).toBe(true);
  });

  test("flags an unoptimized image with no lazy-loading hint", () => {
    const files = [{ path: "app/index.tsx", content: '<img src="photo.jpg" />' }];
    const result = evaluateWebsitePerformance(files);
    expect(result.passed).toBe(false);
    expect(result.imageIssues.length).toBeGreaterThan(0);
  });

  test("does not flag an image with a lazy-loading hint", () => {
    const files = [{ path: "app/index.tsx", content: '<img src="photo.jpg" loading="lazy" />' }];
    const result = evaluateWebsitePerformance(files);
    expect(result.imageIssues).toHaveLength(0);
  });

  test("flags a large inline base64 asset", () => {
    const bigBlob = "A".repeat(2100);
    const files = [{ path: "app/index.tsx", content: `<img src="data:image/png;base64,${bigBlob}" />` }];
    const result = evaluateWebsitePerformance(files);
    expect(result.passed).toBe(false);
  });

  test("flags heavy 3D shadow usage as a performance risk", () => {
    const content = 'import { Canvas } from "@react-three/fiber"; ' + "castShadow receiveShadow ".repeat(4);
    const files = [{ path: "app/scene.tsx", content }];
    const result = evaluateWebsitePerformance(files);
    expect(result.passed).toBe(false);
  });
});
