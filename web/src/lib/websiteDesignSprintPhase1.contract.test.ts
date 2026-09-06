/**
 * AUN Website Design & Engineering Intelligence Sprint — Sections 1-2
 * contract tests (Project Understanding + Planning Engine).
 */
import { describe, expect, test } from "bun:test";
import { understandWebsiteProject, buildProjectUnderstandingNote } from "./websiteProjectUnderstanding";
import { buildWebsitePlan, formatWebsitePlan } from "./websitePlanningEngine";
import { classifyWebsiteArchetype } from "./websiteIntelligence";

describe("websiteProjectUnderstanding", () => {
  test("detects a local-service business type and conversion goal", () => {
    const u = understandWebsiteProject("I run a restaurant and want customers to book a table online");
    expect(u.businessType).toBe("local-service");
    expect(u.conversionGoals).toContain("book-appointment");
  });

  test("detects integrations mentioned in the request", () => {
    const u = understandWebsiteProject("I need stripe payments and a newsletter signup");
    expect(u.integrations).toContain("payments");
    expect(u.integrations).toContain("email");
  });

  test("returns unspecified when nothing matches", () => {
    const u = understandWebsiteProject("make it look nice");
    expect(u.businessType).toBe("unspecified");
  });

  test("note is null when nothing was detected", () => {
    const u = understandWebsiteProject("make it look nice");
    expect(buildProjectUnderstandingNote(u)).toBeNull();
  });

  test("note fires and mentions the audience gap when relevant signals exist", () => {
    const u = understandWebsiteProject("sell products online with stripe checkout");
    const note = buildProjectUnderstandingNote(u);
    expect(note).not.toBeNull();
    expect(note as string).toContain("audience");
  });
});

describe("websitePlanningEngine", () => {
  test("returns null when the archetype is unclassified", () => {
    const classification = classifyWebsiteArchetype("make it look nice");
    const u = understandWebsiteProject("make it look nice");
    expect(buildWebsitePlan(classification, u)).toBeNull();
  });

  test("builds a real plan with pages and design direction for a classified archetype", () => {
    const classification = classifyWebsiteArchetype("I want an online store to sell products");
    const u = understandWebsiteProject("I want an online store to sell products");
    const plan = buildWebsitePlan(classification, u);
    expect(plan).not.toBeNull();
    expect(plan!.pages.length).toBeGreaterThan(0);
    expect(plan!.designDirection).toContain("commerce");
  });

  test("formats the plan into a readable directive naming review roles", () => {
    const classification = classifyWebsiteArchetype("I want an online store to sell products");
    const u = understandWebsiteProject("I want an online store to sell products");
    const plan = buildWebsitePlan(classification, u)!;
    const formatted = formatWebsitePlan(plan);
    expect(formatted).toContain("architect");
    expect(formatted).toContain("WEBSITE PLAN");
  });
});
