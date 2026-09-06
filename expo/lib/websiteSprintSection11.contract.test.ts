/**
 * AUN Website Sprint — Section 11 (Screenshot-Based Design Critique).
 * Real, unmocked assertions against websiteScreenshotCritique.ts.
 */
import { describe, expect, test } from "bun:test";
import { buildScreenshotCritique } from "@/lib/websiteScreenshotCritique";

describe("Website Sprint Section 11 — Screenshot-Based Design Critique", () => {
  test("passes with all three viewports scored when no issues exist", () => {
    const files = [{ path: "app/index.tsx", content: "<Hero /><Text className='text-2xl'>Sub</Text>" }];
    const report = buildScreenshotCritique(files);
    expect(report.entries).toHaveLength(3);
    expect(report.overallPassed).toBe(true);
  });

  test("fails and lowers score when a real design issue exists", () => {
    const files = [{ path: "app/index.tsx", content: 'className="bg-gradient-to-tr from-red-500 to-blue-500"' }];
    const report = buildScreenshotCritique(files);
    expect(report.overallPassed).toBe(false);
    expect(report.entries[0].score).toBeLessThan(100);
  });

  test("every viewport is represented (desktop/tablet/mobile)", () => {
    const files = [{ path: "app/index.tsx", content: "<Hero />" }];
    const report = buildScreenshotCritique(files);
    const viewports = report.entries.map((e) => e.viewport);
    expect(viewports).toEqual(["desktop", "tablet", "mobile"]);
  });

  test("honestly states the static-rubric boundary", () => {
    const files = [{ path: "app/index.tsx", content: "<Hero />" }];
    const report = buildScreenshotCritique(files);
    expect(report.note).toContain("static-evidence rubric");
  });
});
