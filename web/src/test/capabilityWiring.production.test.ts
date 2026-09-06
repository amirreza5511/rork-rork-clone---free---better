/**
 * PERMANENT regression tests for the three wires that were missing between
 * AUN's infrastructure and its actual output.
 *
 * All three were reported by the user as one symptom: "you built all this and
 * it still can't do one simple task". None of them was a missing capability —
 * every capability already existed and was simply never connected:
 *
 *  1. Built-in skills all ship `enabled: false`, and only ENABLED skills were
 *     ever sent to the model. A user asking for a 3D animated site therefore
 *     got none of the three.js instructions that were sitting right there.
 *  2. `gemini-2.5-flash` was retired by Google (hard HTTP 404 on every call)
 *     but remained the default AND stayed in already-saved user settings, so a
 *     guaranteed-dead provider burned a slot in the failover chain forever.
 *  3. The chat prompt contained no inventory of real capabilities, so when
 *     asked "which skills and MCPs do you have?" the model invented tool names
 *     that exist nowhere in this codebase.
 */

import { describe, expect, it, beforeEach } from "vitest";
import { skillTextsForRequest, skillInventory, loadSkills, saveSkills } from "@/lib/skills";
import { loadProviderSettings, saveProviderSettings } from "@/lib/providers";

/** The user's real message, verbatim from the conversation that failed. */
const REAL_REQUEST = "Mikham chandin page dashte bashe . Animation dashte bashe . 3d move dashte bashe.";

describe("skill auto-matching — a capability nobody switched on is a capability that does not exist", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("applies the three.js skill to the real request that previously produced plain HTML", () => {
    // Nothing enabled by hand — exactly the state every new user is in.
    expect(loadSkills().every((s) => !s.enabled)).toBe(true);

    const applied = skillTextsForRequest(REAL_REQUEST);
    const names = applied.map((s) => s.name);

    expect(names).toContain("3D Website (three.js)");
    // And it carries the real instructions, not just a label.
    const threeJs = applied.find((s) => s.name === "3D Website (three.js)");
    expect(threeJs?.instructions).toContain("three.js");
  });

  it("stays quiet when the request has nothing to do with a skill", () => {
    expect(skillTextsForRequest("fix the typo in the footer")).toEqual([]);
    expect(skillTextsForRequest("")).toEqual([]);
  });

  it("matches Finglish and Persian spellings, because real requests arrive that way", () => {
    const cases: [string, string][] = [
      ["ye forushgah mikham", "Shop / E-commerce"],
      ["یک فروشگاه میخوام", "Shop / E-commerce"],
      ["ye bazi besaz", "Game Juice"],
      ["سایت فارسی میخوام", "Persian UI"],
      ["build a landing page", "Landing Page Pro"],
      ["I need a dashboard with charts", "Data Visualization"],
    ];
    for (const [request, expected] of cases) {
      expect(skillTextsForRequest(request).map((s) => s.name)).toContain(expected);
    }
  });

  it("never duplicates a skill the user already enabled by hand", () => {
    const skills = loadSkills().map((s) => (s.id === "skill-3d-website" ? { ...s, enabled: true } : s));
    saveSkills(skills);

    const applied = skillTextsForRequest(REAL_REQUEST);
    const threeJsEntries = applied.filter((s) => s.name === "3D Website (three.js)");

    expect(threeJsEntries).toHaveLength(1);
  });

  it("always keeps every hand-enabled skill, even ones the request never mentions", () => {
    const skills = loadSkills().map((s) => (s.id === "skill-minimal-design" ? { ...s, enabled: true } : s));
    saveSkills(skills);

    const names = skillTextsForRequest(REAL_REQUEST).map((s) => s.name);

    expect(names).toContain("Minimal Design System"); // explicit user choice, unrelated to the request
    expect(names).toContain("3D Website (three.js)"); // auto-matched
  });
});

describe("capability inventory — the model can only report what it was told", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("reports every real skill, and nothing that was hallucinated to the user", () => {
    const names = skillInventory().map((s) => s.name);

    expect(names).toContain("3D Website (three.js)");
    expect(names).toContain("Shop / E-commerce");
    expect(names.length).toBeGreaterThanOrEqual(10);

    // These were named confidently in a real reply and exist nowhere in this repo.
    for (const invented of ["hub_repo_search", "hf_fs", "microsoft_docs_search", "search_project", "delegate_to_agent"]) {
      expect(names).not.toContain(invented);
    }
  });

  it("reports enabled state truthfully", () => {
    saveSkills(loadSkills().map((s) => (s.id === "skill-portfolio" ? { ...s, enabled: true } : s)));

    const inventory = skillInventory();

    expect(inventory.find((s) => s.name === "Portfolio Site")?.enabled).toBe(true);
    expect(inventory.find((s) => s.name === "Shop / E-commerce")?.enabled).toBe(false);
  });
});

describe("retired model migration — a dead provider must not keep a slot in the chain", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("never defaults to a model the provider has retired", () => {
    expect(loadProviderSettings().vault.geminiModel).not.toBe("gemini-2.5-flash");
  });

  it("rewrites a retired model that was already saved in the user's settings", () => {
    // A default change alone helps nobody who has used the app before: stored
    // settings win, which is exactly why this 404'd on every single request.
    const settings = loadProviderSettings();
    saveProviderSettings({ ...settings, vault: { ...settings.vault, geminiModel: "gemini-2.5-flash" } });

    expect(loadProviderSettings().vault.geminiModel).not.toBe("gemini-2.5-flash");
  });

  it("leaves a model the user deliberately chose alone", () => {
    const settings = loadProviderSettings();
    saveProviderSettings({ ...settings, vault: { ...settings.vault, geminiModel: "gemini-2.0-pro-exp" } });

    expect(loadProviderSettings().vault.geminiModel).toBe("gemini-2.0-pro-exp");
  });
});
