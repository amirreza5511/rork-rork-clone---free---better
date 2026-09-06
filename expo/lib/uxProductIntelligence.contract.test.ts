/**
 * Critical UX & Product Intelligence Sprint — contract tests for the six
 * new modules built this sprint: goalOwnership.ts, architectureReplacement.ts,
 * productQualityCritic.ts, websiteIntelligence.ts, navigationIntelligence.ts,
 * userSatisfactionEngine.ts. Real, unmocked function calls.
 */
import { describe, expect, test } from "bun:test";
import { checkGoalOwnership } from "@/lib/goalOwnership";
import { detectArchitectureRejection, decideArchitectureReplacement, buildArchitectureReplacementDirective } from "@/lib/architectureReplacement";
import { evaluateProductQuality } from "@/lib/productQualityCritic";
import { classifyWebsiteArchetype, buildWebsiteIntelligenceNote } from "@/lib/websiteIntelligence";
import { scanNavigationLinks, hasObservableOutcome } from "@/lib/navigationIntelligence";
import { detectUserDissatisfaction, buildDissatisfactionDirective } from "@/lib/userSatisfactionEngine";

describe("goalOwnership", () => {
  test("establishes a new goal when none exists", () => {
    const result = checkGoalOwnership("build me a fitness tracker app", null);
    expect(result.sameGoal).toBe(false);
    expect(result.goal.closed).toBe(false);
  });

  test("a repeated complaint stays under the same goal", () => {
    const goal = { statement: "build a fitness tracker", setAt: Date.now(), closed: false };
    const result = checkGoalOwnership("this still isn't what I wanted", goal);
    expect(result.sameGoal).toBe(true);
    expect(result.goal.statement).toBe(goal.statement);
  });

  test("closes the goal when the user says it's done", () => {
    const goal = { statement: "build a fitness tracker", setAt: Date.now(), closed: false };
    const result = checkGoalOwnership("that's it, all done", goal);
    expect(result.goal.closed).toBe(true);
  });
});

describe("architectureReplacement", () => {
  test("detects a real architecture rejection", () => {
    expect(detectArchitectureRejection("I don't like this, this should not be one page")).toBe(true);
  });

  test("does not false-positive on an ordinary request", () => {
    expect(detectArchitectureRejection("add a login button to the header")).toBe(false);
  });

  test("forces a redesign and builds a directive", () => {
    const decision = decideArchitectureReplacement("start over, this feels cheap");
    expect(decision.rejectArchitecture).toBe(true);
    expect(buildArchitectureReplacementDirective("start over")).toContain("STOP PATCHING");
  });
});

describe("productQualityCritic", () => {
  test("flags generic placeholder content", () => {
    const verdict = evaluateProductQuality([{ path: "app/index.tsx", content: "export default function Home() { return <Text>Coming soon</Text>; }" }], null);
    expect(verdict.passed).toBe(false);
  });

  test("passes real, hierarchy-rich content", () => {
    const verdict = evaluateProductQuality(
      [{ path: "app/index.tsx", content: "export default function Home() { return <View style={{padding: 24, gap: 12}}><Text style={{fontSize: 32, fontWeight: 'bold'}} accessibilityLabel='title'>Welcome</Text></View>; }" }],
      null,
    );
    expect(verdict.passed).toBe(true);
  });
});

describe("websiteIntelligence", () => {
  test("classifies an e-commerce request", () => {
    const c = classifyWebsiteArchetype("build me a shop where people can add products to a cart and checkout");
    expect(c.archetype).toBe("e-commerce");
    expect(buildWebsiteIntelligenceNote(c)).toContain("e-commerce");
  });

  test("stays unclassified when ambiguous", () => {
    const c = classifyWebsiteArchetype("make it better");
    expect(c.confident).toBe(false);
  });
});

describe("navigationIntelligence", () => {
  test("flags a dead-end link", () => {
    const findings = scanNavigationLinks("Footer.tsx", `<a href="/nonexistent-page">About</a>`, ["Home.tsx", "Contact.tsx"]);
    expect(findings.length).toBeGreaterThan(0);
  });

  test("recognizes a real observable outcome", () => {
    expect(hasObservableOutcome("() => setOpen(true)")).toBe(true);
    expect(hasObservableOutcome("() => {}")).toBe(false);
  });
});

describe("userSatisfactionEngine", () => {
  test("detects real dissatisfaction as a hard failure signal", () => {
    const verdict = detectUserDissatisfaction("this looks cheap and isn't professional");
    expect(verdict.dissatisfied).toBe(true);
    expect(buildDissatisfactionDirective(verdict)).toContain("HARD PRODUCT FAILURE");
  });

  test("does not false-positive on an ordinary compliment", () => {
    const verdict = detectUserDissatisfaction("this looks great, thanks");
    expect(verdict.dissatisfied).toBe(false);
  });
});
