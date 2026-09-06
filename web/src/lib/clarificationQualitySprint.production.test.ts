/**
 * Real Chat Quality Sprint — clarification escalation + response quality filter
 * regression suite. Web mirror of expo/lib/clarificationQualitySprint.production.test.ts.
 * Covers the 7 named scenarios plus the required response-quality phrase-blocking
 * assertions, against the real, unmocked `clarificationEscalation.ts`/`responseQualityFilter.ts`.
 */
import { describe, expect, it } from "vitest";
import { decideClarificationEscalation } from "./clarificationEscalation";
import { filterPermissionSeeking, containsPermissionSeeking } from "./responseQualityFilter";

describe("Clarification escalation — 7 named regression scenarios", () => {
  it("huge prompt → internal decomposition, no simplify request", () => {
    const result = decideClarificationEscalation({
      question: "Which of the 40 pages should I build first?",
      hasActiveGoal: true,
      hasProjectContext: true,
      hasMemory: false,
      researchAvailable: false,
    });
    expect(result.allowClarify).toBe(false);
    expect(result.fallback).toBe("proceed_with_context");
  });

  it("low confidence + available project context → continue", () => {
    const result = decideClarificationEscalation({
      question: "What should the dashboard show?",
      hasActiveGoal: false,
      hasProjectContext: true,
      hasMemory: false,
      researchAvailable: false,
    });
    expect(result.allowClarify).toBe(false);
    expect(result.fallback).toBe("proceed_with_context");
  });

  it("low confidence + research available → research instead of asking", () => {
    const result = decideClarificationEscalation({
      question: "What's the latest Stripe API version?",
      hasActiveGoal: false,
      hasProjectContext: false,
      hasMemory: false,
      researchAvailable: true,
    });
    expect(result.allowClarify).toBe(false);
    expect(result.fallback).toBe("research_instead");
  });

  it("'do whatever is best' → autonomous decision", () => {
    const result = decideClarificationEscalation({
      question: "Do whatever you think is best for the color scheme",
      hasActiveGoal: false,
      hasProjectContext: false,
      hasMemory: false,
      researchAvailable: false,
    });
    expect(result.allowClarify).toBe(false);
    expect(result.fallback).toBe("proceed_with_assumptions");
  });

  it("'still bad' → redesign, not clarification", () => {
    const result = decideClarificationEscalation({
      question: "What specifically is still bad about it?",
      hasActiveGoal: true,
      hasProjectContext: false,
      hasMemory: false,
      researchAvailable: false,
    });
    expect(result.allowClarify).toBe(false);
    expect(result.fallback).toBe("proceed_with_context");
  });

  it("genuinely missing critical credential → clarification allowed", () => {
    const result = decideClarificationEscalation({
      question: "What is your Stripe secret key so I can wire up payments?",
      hasActiveGoal: true,
      hasProjectContext: true,
      hasMemory: true,
      researchAvailable: true,
    });
    expect(result.allowClarify).toBe(true);
    expect(result.fallback).toBe("clarify");
  });

  it("active BuildSession → never generic chat fallback", () => {
    const result = decideClarificationEscalation({
      question: "What should this button do?",
      hasActiveGoal: true,
      hasProjectContext: false,
      hasMemory: true,
      researchAvailable: true,
    });
    expect(result.allowClarify).toBe(false);
    expect(result.fallback).toBe("proceed_with_context");
  });
});

describe("Response Quality Filter — blocked phrases when work can continue", () => {
  const cases: string[] = [
    "Great, it's done. Want me to continue?",
    "I made the change. Let me know which one.",
    "Should I proceed?",
    "Would you like me to add a footer as well?",
    // Scope-reduction and vague-clarify filler: AUN owns scoping and already has
    // the project context, so handing either back to the user is scripted filler.
    "Can you simplify your request?",
    "What specific area should I focus on?",
  ];

  for (const text of cases) {
    it(`"${text}" is stripped when autonomous continuation is allowed`, () => {
      expect(containsPermissionSeeking(text)).toBe(true);
      const { filtered } = filterPermissionSeeking(text, true);
      const lower = filtered.toLowerCase();
      expect(lower).not.toContain("want me to continue");
      expect(lower).not.toContain("let me know which");
      expect(lower).not.toContain("should i proceed");
      expect(lower).not.toContain("would you like me to");
      expect(lower).not.toContain("can you simplify");
      expect(lower).not.toContain("what specific area");
    });
  }

  it("does not alter a plain, decisive reply with no permission-seeking phrasing", () => {
    const text = "Done — added the footer with your logo and social links.";
    const { filtered, removedPhrases } = filterPermissionSeeking(text, true);
    expect(filtered).toBe(text);
    expect(removedPhrases.length).toBe(0);
  });

  it("never strips permission-seeking phrasing when autonomous continuation is NOT allowed", () => {
    const text = "Should I proceed?";
    const { filtered } = filterPermissionSeeking(text, false);
    expect(filtered).toBe(text);
  });
});
