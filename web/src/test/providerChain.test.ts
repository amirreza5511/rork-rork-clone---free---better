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
  clearProviderDeadModels,
  fallbackChain,
  isBrowserBlockedProvider,
  GROQ_MAX_REQUEST_CHARS,
  loadProviderSettings,
  markProviderCooldown,
  markProviderDeadModel,
  providerCooldown,
  providerDeadModel,
  providerDisabledReason,
  saveProviderSettings,
} from "@/lib/providers";
import { isPermanentProviderError, recordProviderFailure } from "@/services/aiEngine";
import { compactProjectsForStorage } from "@/store/ProjectsContext";
import type { Project, Version } from "@/lib/types";

afterEach(() => {
  clearProviderCooldowns();
  clearProviderDeadModels();
});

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

/**
 * The "all 7 providers failed / never got a response" report: NVIDIA NIM answers a
 * CORS preflight with NO access-control-allow-origin header, so the browser refuses
 * the request before it is sent. It ships with a seeded key, so it used to sit near
 * the front of every chain burning two guaranteed-failing attempts per build.
 */
describe("browser-blocked providers: never in the chain (no CORS header = can never work)", () => {
  it("NVIDIA NIM is browser-blocked and NEVER appears in the automatic chain", () => {
    expect(isBrowserBlockedProvider("nvidia")).toBe(true);
    expect(fallbackChain().some((ep) => ep.provider === "nvidia")).toBe(false);
    expect(fallbackChain({ requestChars: 500_000 }).some((ep) => ep.provider === "nvidia")).toBe(false);
  });

  it("the reason explains it is CORS, not an outage or a bad key", () => {
    const reason = providerDisabledReason("nvidia", loadProviderSettings());
    expect(reason).toContain("CORS");
    expect(reason).toContain("browser");
  });

  it("providers with verified CORS headers stay usable", () => {
    for (const id of ["groq", "gemini", "mistral", "openrouter", "cohere", "free"] as const) {
      expect(isBrowserBlockedProvider(id)).toBe(false);
    }
  });

  it("removing NVIDIA never empties the chain — Rork Cloud is still the backstop", () => {
    const chain = fallbackChain();
    expect(chain.length).toBeGreaterThan(0);
    expect(chain[chain.length - 1].provider).toBe("free");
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

/**
 * Provider Router: a confirmed dead model (HTTP 404) must change FUTURE routing.
 * Before this, a retired model stayed at the head of the chain forever and burned
 * a real failed network attempt on every single request.
 */
describe("dead-model quarantine: a 404 is remembered, not re-tried on every request", () => {
  /** The model the automatic chain would actually use for a provider right now. */
  const modelFor = (provider: string): string =>
    fallbackChain().find((ep) => ep.provider === provider)?.model ?? "";

  it("a provider whose CURRENT model returned 404 is dropped from the automatic chain", () => {
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(true);
    markProviderDeadModel("gemini", modelFor("gemini"), "HTTP 404 — model not available on this account");
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(false);
  });

  it("the quarantine explains itself, naming the dead model", () => {
    const model = modelFor("gemini");
    markProviderDeadModel("gemini", model, "HTTP 404 — model not available on this account");
    const reason = providerDisabledReason("gemini", loadProviderSettings());
    expect(reason).toContain(model);
    expect(reason).toContain("404");
  });

  it("quarantine is keyed BY MODEL — a DIFFERENT dead model does not disable a working one", () => {
    markProviderDeadModel("gemini", "gemini-2.5-flash-some-retired-model", "HTTP 404");
    // The configured model is not the quarantined one, so routing is untouched.
    expect(providerDisabledReason("gemini", loadProviderSettings())).toBeNull();
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(true);
  });

  it("changing the model in Settings re-enables the provider with no manual reset", () => {
    const dead = modelFor("gemini");
    markProviderDeadModel("gemini", dead, "HTTP 404");
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(false);
    const s = loadProviderSettings();
    saveProviderSettings({ ...s, vault: { ...s.vault, geminiModel: "gemini-2.0-flash-exp-different" } });
    expect(providerDisabledReason("gemini", loadProviderSettings())).toBeNull();
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(true);
    saveProviderSettings(s);
  });

  it("unlike a cooldown, waiting does NOT clear it — only changing the model does", () => {
    markProviderDeadModel("gemini", modelFor("gemini"), "HTTP 404");
    const record = providerDeadModel("gemini");
    expect(record).not.toBeNull();
    // No expiry field exists to wait out — the record is unconditional.
    expect(record).not.toHaveProperty("until");
    expect(providerCooldown("gemini")).toBeNull();
  });
});

describe("recordProviderFailure: chat and build learn the SAME lesson from one error", () => {
  const modelFor = (provider: string): string =>
    fallbackChain().find((ep) => ep.provider === provider)?.model ?? "";

  it("a 404 quarantines the model and says so", () => {
    const model = modelFor("gemini");
    const note = recordProviderFailure("gemini", model, "HTTP 404 from Google Gemini · raw response: model not found");
    expect(note).toContain(model);
    expect(providerDeadModel("gemini")?.model).toBe(model);
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(false);
  });

  it("a quota-429 cools the provider down instead of quarantining it (it WILL come back)", () => {
    const note = recordProviderFailure(
      "gemini",
      modelFor("gemini"),
      'HTTP 429 from Google Gemini · raw response: {"error":{"status":"RESOURCE_EXHAUSTED","message":"quota exceeded"}}',
    );
    expect(note).toContain("cooldown");
    expect(providerCooldown("gemini")).not.toBeNull();
    expect(providerDeadModel("gemini")).toBeNull();
  });

  it("a transient failure changes NOTHING about future routing", () => {
    expect(recordProviderFailure("gemini", modelFor("gemini"), "HTTP 520 · raw response: (empty body)")).toBeNull();
    expect(recordProviderFailure("groq", modelFor("groq"), "The AI stream stalled for 90 seconds")).toBeNull();
    expect(providerDeadModel("gemini")).toBeNull();
    expect(providerCooldown("gemini")).toBeNull();
    expect(fallbackChain().some((ep) => ep.provider === "gemini")).toBe(true);
  });

  it("a 413 (too large) is NOT a dead model — it is request-size routing, already handled", () => {
    expect(recordProviderFailure("groq", modelFor("groq"), "HTTP 413 from Groq · raw response: Request too large")).toBeNull();
    expect(providerDeadModel("groq")).toBeNull();
  });

  it("the Rork Cloud backstop is never removed by a quarantine", () => {
    markProviderDeadModel("free", modelFor("free"), "HTTP 404");
    const chain = fallbackChain();
    expect(chain[chain.length - 1].provider).toBe("free");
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
