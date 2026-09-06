/**
 * AUN2 Phase 8, Sections 2/13/14 — contract tests for environmentIntelligence.ts.
 */
import { describe, expect, test } from "bun:test";
import { scanEnvVarUsage, detectSecretExposure, formatEnvironmentReport } from "./environmentIntelligence";
import type { ProjectFile } from "./buildProjects";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("environmentIntelligence (Sections 2/13/14)", () => {
  test("Section 2/13: finds a real env var reference and classifies it public", () => {
    const usage = scanEnvVarUsage([file("app/config.ts", "const url = process.env.EXPO_PUBLIC_API_URL;")]);
    expect(usage.length).toBe(1);
    expect(usage[0].name).toBe("EXPO_PUBLIC_API_URL");
    expect(usage[0].isPublic).toBe(true);
  });

  test("Section 13: classifies a server-only var as non-public", () => {
    const usage = scanEnvVarUsage([file("functions/handler.ts", "const key = process.env.STRIPE_SECRET_KEY;")]);
    expect(usage[0].isPublic).toBe(false);
  });

  test("Section 14: flags a hardcoded secret-shaped literal", () => {
    const findings = detectSecretExposure([file("app/bad.ts", 'const key = "sk_live_abcdefghijklmnopqrstuvwx";')]);
    expect(findings.some((f) => f.detail.includes("hardcoded"))).toBe(true);
  });

  test("Section 14: flags a non-public env var used from a client file", () => {
    const findings = detectSecretExposure([file("app/(tabs)/index.tsx", "const key = process.env.SECRET_TOKEN;")]);
    expect(findings.some((f) => f.detail.includes("client-rendered"))).toBe(true);
  });

  test("format: empty report when nothing to report", () => {
    expect(formatEnvironmentReport([], [])).toBe("");
  });
});
