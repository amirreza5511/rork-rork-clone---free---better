/**
 * Critical UX & Product Intelligence Sprint — second pass. Contract tests
 * for the four modules built this pass: whole-project deep review,
 * website research intelligence, premium design replacement, and
 * conversation ownership.
 */
import { describe, expect, test } from "bun:test";
import { inspectWholeProjectDeep } from "@/lib/pageInspection";
import { decideWebsiteResearchNeed, buildWebsiteResearchDirective } from "@/lib/websiteResearchIntelligence";
import { detectTemplatePatterns, buildPremiumReplacementDirective } from "@/lib/premiumDesignReplacement";
import { checkConversationOwnership, buildOwnershipCorrectionDirective } from "@/lib/conversationOwnership";

describe("pageInspection.inspectWholeProjectDeep", () => {
  test("combines functional, navigation, and quality findings into one summary", () => {
    const files = [
      { path: "src/pages/Home.tsx", content: `export default function Home() { return <a href="/nowhere">Go</a>; }` },
      { path: "src/pages/About.tsx", content: `export default function About() { return <p>Coming soon</p>; }` },
    ];
    const report = inspectWholeProjectDeep(files);
    expect(report.summary).toContain("WHOLE-PROJECT DEEP REVIEW");
    expect(report.quality.passed).toBe(false);
  });
});

describe("websiteResearchIntelligence", () => {
  test("detects a real existing-business request", () => {
    const need = decideWebsiteResearchNeed("redesign our website, it looks outdated");
    expect(need.needed).toBe(true);
    expect(buildWebsiteResearchDirective("redesign our website", need)).toContain("WEBSITE RESEARCH INTELLIGENCE");
  });

  test("does not fire for a brand-new idea", () => {
    const need = decideWebsiteResearchNeed("build me a landing page for my new startup idea");
    expect(need.needed).toBe(false);
    expect(buildWebsiteResearchDirective("build me a landing page", need)).toBeNull();
  });
});

describe("premiumDesignReplacement", () => {
  test("flags a centered-hero-only template pattern", () => {
    const findings = detectTemplatePatterns([
      { path: "src/Home.tsx", content: `<View><Text>Welcome</Text><Text>The best app ever made for you</Text></View>` },
    ]);
    expect(findings.length).toBeGreaterThan(0);
    expect(buildPremiumReplacementDirective(findings)).toContain("PREMIUM DESIGN REPLACEMENT");
  });

  test("does not flag a hero that already has real imagery", () => {
    const findings = detectTemplatePatterns([
      { path: "src/Home.tsx", content: `<View><Image source={hero} /><Text>Welcome</Text><Text>subtitle</Text></View>` },
    ]);
    expect(findings.find((f) => f.pattern === "centered-title-subtitle-only-hero")).toBeUndefined();
  });
});

describe("conversationOwnership", () => {
  test("flags asking the user what a system-created button should do", () => {
    const check = checkConversationOwnership("What should this button do when tapped?", []);
    expect(check.violatesOwnership).toBe(true);
    expect(buildOwnershipCorrectionDirective(check)).toContain("CONVERSATION OWNERSHIP VIOLATION");
  });

  test("does not flag an ordinary informative reply", () => {
    const check = checkConversationOwnership("I've added the button and wired it to open the settings screen.", []);
    expect(check.violatesOwnership).toBe(false);
  });
});
