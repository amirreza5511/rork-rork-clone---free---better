/**
 * Regression tests for the CONFIRMED-FAILURE provider routing patch and the
 * reload-reset (storage quota) fix.
 *
 * Confirmed production behavior that drove these rules:
 *  - Groq → HTTP 413 (request too large)
 *  - Cerebras → HTTP 404 (configured model does not exist)
 *  - Gemini → HTTP 429 (free-tier quota exhausted)
 *  - Mistral → succeeds
 */
import { afterEach, describe, expect, it } from "vitest";

import {
  clearProviderCooldowns,
  fallbackChain,
  GROQ_MAX_REQUEST_CHARS,
  markProviderCooldown,
  providerCooldown,
} from "@/lib/providers";
import { isPermanentProviderError } from "@/services/aiEngine";
import { compactProjectsForStorage } from "@/store/ProjectsContext";
import type { Project, Version } from "@/lib/types";

afterEach(() => clearProviderCooldowns());

describe("provider chain: confirmed-failure routing rules", () => {
  it("Cerebras is NEVER in the automatic chain while its model is the confirmed-404 default", () => {
    expect(fallbackChain().some((ep) => ep.provider === "cerebras")).toBe(false);
    expect(fallbackChain({ requestChars: 500_000 }).some((ep) => ep.provider === "cerebras")).toBe(false);
  });

  it("small requests keep Groq first (fits its free-tier limit)", () => {
    const chain = fallbackChain({ requestChars: 2_000 });
    expect(chain[0].provider).toBe("groq");
  });

  it("LARGE build requests start at Mistral and exclude Groq entirely (would 413)", () => {
    const chain = fallbackChain({ requestChars: GROQ_MAX_REQUEST_CHARS + 1 });
    expect(chain[0].provider).toBe("mistral");
    expect(chain.some((ep) => ep.provider === "groq")).toBe(false);
  });

  it("Rork Cloud stays strictly LAST as the backstop in every chain", () => {
    for (const chain of [fallbackChain(), fallbackChain({ requestChars: 900_000 })]) {
      expect(chain[chain.length - 1].provider).toBe("free");
    }
  });

  it("a quota cooldown removes the provider from the chain, then expiry restores it", () => {
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(true);
    markProviderCooldown("gemini", 60_000, "free-tier quota exhausted (HTTP 429)");
    expect(providerCooldown("gemini")?.reason).toContain("quota");
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(false);
    // Expired cooldown = usable again (simulated with a negative duration).
    markProviderCooldown("gemini", -1, "expired");
    expect(providerCooldown("gemini")).toBeNull();
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(true);
  });
});

describe("permanent errors fail over IMMEDIATELY — never retried on the same provider", () => {
  it("HTTP 413 (too large) is permanent", () => {
    expect(isPermanentProviderError("HTTP 413 from Groq (llama-3.3-70b-versatile) · raw response: Request too large")).toBe(true);
  });
  it("HTTP 404 (model missing) is permanent", () => {
    expect(isPermanentProviderError("HTTP 404 from Cerebras · raw response: model not found")).toBe(true);
  });
  it("HTTP 429 WITH quota markers is permanent (and triggers cooldown)", () => {
    expect(isPermanentProviderError('HTTP 429 from Google Gemini · raw response: {"error":{"status":"RESOURCE_EXHAUSTED","message":"quota exceeded"}}')).toBe(true);
  });
  it("plain rate-limit 429 without quota markers stays retryable", () => {
    expect(isPermanentProviderError("HTTP 429 from Groq · raw response: Too Many Requests, slow down")).toBe(false);
  });
  it("5xx and network stalls stay retryable (genuinely transient)", () => {
    expect(isPermanentProviderError("HTTP 520 from Rork Cloud · raw response: (empty body)")).toBe(false);
    expect(isPermanentProviderError("The AI stream stalled for 90 seconds — the provider stopped responding.")).toBe(false);
  });
});

describe("reload-reset fix: version snapshots are pruned, core data NEVER touched", () => {
  function fakeProject(versionCount: number): Project {
    const versions: Version[] = Array.from({ length: versionCount }, (_, i) => ({
      id: `v${i}`,
      label: `build ${i}`,
      html: `<html>big bundled snapshot ${i} ${"x".repeat(500)}</html>`,
      files: [{ path: "index.html", content: `<html>files ${i}</html>` }],
      createdAt: i,
    }));
    return {
      id: "p1",
      name: "Test",
      description: "d",
      templateId: null,
      files: [{ path: "index.html", content: "<html>current</html>" }],
      messages: [{ id: "m1", role: "user", content: "salam", createdAt: 1 }],
      versions,
      createdAt: 0,
      updatedAt: 0,
    };
  }

  it("level 1 caps versions at 8 and strips duplicate html from all but the newest", () => {
    const [p] = compactProjectsForStorage([fakeProject(15)], 1);
    expect(p.versions).toHaveLength(8);
    const vs = p.versions ?? [];
    for (const v of vs.slice(0, -1)) expect(v.html).toBe("");
    expect(vs[vs.length - 1].html).not.toBe("");
    // every kept snapshot still has its files (restorable)
    for (const v of vs) expect(v.files?.length).toBeGreaterThan(0);
  });

  it("legacy versions WITHOUT files keep their html (it is their only copy)", () => {
    const p = fakeProject(5);
    (p.versions ?? [])[3].files = undefined;
    const [compact] = compactProjectsForStorage([p], 1);
    const legacy = (compact.versions ?? []).find((v) => v.id === "v3");
    expect(legacy?.html).toContain("big bundled snapshot 3");
  });

  it("level 3 drops version history entirely but files, messages and name survive", () => {
    const [p] = compactProjectsForStorage([fakeProject(15)], 3);
    expect(p.versions).toHaveLength(0);
    expect(p.files).toHaveLength(1);
    expect(p.messages).toHaveLength(1);
    expect(p.name).toBe("Test");
  });

  it("each pruning level makes the stored payload strictly smaller", () => {
    const projects = [fakeProject(15)];
    const sizes = [0, 1, 2, 3].map((lvl) => JSON.stringify(compactProjectsForStorage(projects, lvl)).length);
    expect(sizes[1]).toBeLessThan(sizes[0]);
    expect(sizes[2]).toBeLessThan(sizes[1]);
    expect(sizes[3]).toBeLessThan(sizes[2]);
  });
});
