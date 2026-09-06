/**
 * AUN Website Sprint — Section 16 (Reusable Website Skill System).
 * Real, unmocked assertions against websiteSkillLibrary.ts.
 */
import { describe, expect, test } from "bun:test";
import { findApplicableSkills, formatApplicableSkills } from "@/lib/websiteSkillLibrary";

describe("Website Sprint Section 16 — Reusable Website Skill System", () => {
  test("finds the corporate skill for a corporate-website archetype", () => {
    const skills = findApplicableSkills("corporate-website");
    expect(skills.some((s) => s.id === "corporate")).toBe(true);
  });

  test("finds multiple applicable skills for an archetype used by more than one skill (e-commerce)", () => {
    const skills = findApplicableSkills("e-commerce");
    expect(skills.some((s) => s.id === "ecommerce")).toBe(true);
    expect(skills.some((s) => s.id === "3d-experience")).toBe(true);
  });

  test("returns no skills for unclassified", () => {
    const skills = findApplicableSkills("unclassified");
    expect(skills).toHaveLength(0);
  });

  test("formats an honest no-match note when nothing applies", () => {
    const note = formatApplicableSkills([]);
    expect(note).toContain("no matching skill");
  });

  test("formats real skill descriptions citing the real modules they wrap", () => {
    const skills = findApplicableSkills("saas");
    const note = formatApplicableSkills(skills);
    expect(note).toContain("websitePlanningEngine.ts");
  });
});
