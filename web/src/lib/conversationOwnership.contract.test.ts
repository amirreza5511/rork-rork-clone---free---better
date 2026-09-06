/**
 * AUN Autonomous Conversation & Project Leadership Sprint — Section 1
 * (Conversation Ownership) contract tests. Web mirror.
 */
import { describe, test, expect } from "vitest";
import { checkConversationOwnership } from "./conversationOwnership";
import type { DecisionEntry } from "./decisionTimeline";

function makeEntry(overrides: Partial<DecisionEntry>): DecisionEntry {
  return {
    id: "dt_1",
    kind: "build",
    summary: "Built a signup flow with a signup button that navigates to the onboarding screen",
    reason: "requested account creation",
    createdAt: Date.now(),
    ...overrides,
  };
}

describe("checkConversationOwnership", () => {
  test("suppresses a clarifying question that overlaps a real prior build decision", () => {
    const result = checkConversationOwnership(
      "What should the signup button do when pressed?",
      [makeEntry({})],
    );
    expect(result.ownedByAun).toBe(true);
    expect(result.matchedDecision?.id).toBe("dt_1");
    expect(result.note).toBeTruthy();
  });

  test("does not suppress a genuinely new, unrelated question", () => {
    const result = checkConversationOwnership(
      "Should the app support dark mode?",
      [makeEntry({})],
    );
    expect(result.ownedByAun).toBe(false);
    expect(result.matchedDecision).toBeNull();
  });

  test("never suppresses based on a rejection/rollback/verification-only decision", () => {
    const result = checkConversationOwnership(
      "What should the signup button do when pressed?",
      [makeEntry({ kind: "rejection" }), makeEntry({ kind: "rollback" })],
    );
    expect(result.ownedByAun).toBe(false);
  });

  test("handles empty decision history safely", () => {
    const result = checkConversationOwnership("What should this do?", []);
    expect(result.ownedByAun).toBe(false);
    expect(result.note).toBeNull();
  });
});
