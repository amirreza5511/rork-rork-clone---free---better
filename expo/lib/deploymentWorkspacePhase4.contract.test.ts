/**
 * AUN2 Phase 8, Sections 5-12 — contract tests for providerDeploymentIntelligence.ts,
 * containerCicdIntelligence.ts.
 */
import { describe, expect, test } from "bun:test";
import { detectDeploymentProviders, formatProviderDetections } from "./providerDeploymentIntelligence";
import { detectContainerAndCicd, formatContainerCicdReport } from "./containerCicdIntelligence";
import type { ProjectFile } from "./buildProjects";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("providerDeploymentIntelligence (Sections 5-9)", () => {
  test("detects vercel via config file", () => {
    const dets = detectDeploymentProviders([file("vercel.json", "{}")]);
    expect(dets.some((d) => d.provider === "vercel")).toBe(true);
  });

  test("detects supabase via package usage", () => {
    const dets = detectDeploymentProviders([file("lib/db.ts", "import { createClient } from '@supabase/supabase-js';")]);
    expect(dets.some((d) => d.provider === "supabase")).toBe(true);
  });

  test("detects multiple providers at once", () => {
    const dets = detectDeploymentProviders([file("wrangler.toml", ""), file("fly.toml", "")]);
    expect(dets.length).toBe(2);
  });

  test("returns empty for a project with no provider signals", () => {
    expect(detectDeploymentProviders([file("a.ts", "const x = 1;")]).length).toBe(0);
  });

  test("format returns empty for no detections", () => {
    expect(formatProviderDetections([])).toBe("");
  });
});

describe("containerCicdIntelligence (Sections 10-12)", () => {
  test("detects a Dockerfile", () => {
    const r = detectContainerAndCicd([file("Dockerfile", "FROM node:20")]);
    expect(r.hasDocker).toBe(true);
  });

  test("detects a GitHub Actions workflow", () => {
    const r = detectContainerAndCicd([file(".github/workflows/ci.yml", "name: CI")]);
    expect(r.hasCicd).toBe(true);
    expect(r.cicdProvider).toBe("GitHub Actions");
  });

  test("detects no container/cicd signals honestly", () => {
    const r = detectContainerAndCicd([file("a.ts", "const x = 1;")]);
    expect(r.hasDocker).toBe(false);
    expect(r.hasKubernetes).toBe(false);
    expect(r.hasCicd).toBe(false);
    expect(formatContainerCicdReport(r)).toBe("");
  });
});
