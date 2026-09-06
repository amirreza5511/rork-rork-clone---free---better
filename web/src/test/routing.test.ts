/**
 * Regression tests for the routing bug where explicit build requests only
 * executed with Plan Mode ON: polite/question-shaped build requests were
 * confidently misrouted to AI_CHAT, and Plan Mode was accidentally the only
 * path to the build executor. These tests pin the fixed behavior for BOTH
 * Plan Mode states using the same decideRoute logic the UI calls.
 */
import { describe, expect, it } from "vitest";

import type { MessageMode } from "@/services/aiEngine";
import { shouldUpgradeChatToBuild } from "@/lib/buildOutcome";
import { classifyMessage, classifyMessageWithConfidence, decideRoute } from "@/services/aiEngine";

/** Offline classifier stub: heuristic only, zero network — mirrors the "ai-unavailable" fallback. */
const offlineClassify = async (t: string): Promise<{ mode: MessageMode; via: "instant" | "ai" | "ai-unavailable" }> => {
  const { mode, confident } = classifyMessageWithConfidence(t);
  return { mode, via: confident ? "instant" : "ai-unavailable" };
};

/** Classifier stub that must never run — Plan Mode and image builds bypass classification. */
const mustNotClassify = async (): Promise<{ mode: MessageMode; via: "instant" }> => {
  throw new Error("classifier must not be called for Plan Mode / image routes");
};

describe("classifier: explicit build/edit/fix requests are BUILD (the reported bug)", () => {
  const buildRequests: string[] = [
    "build a todo app",
    "create a landing page for my startup",
    "can you build me a portfolio site?", // exact shape of the reported misroute
    "could you please add a dark mode toggle",
    "can u fix the header?",
    "please make the buttons bigger",
    "implement search with filters",
    "i want you to build a chat app",
    "let's create a pomodoro timer",
    "i need a dashboard app for my sales team",
    "fix the preview error",
    "edit the footer text to say AUN",
  ];
  for (const text of buildRequests) {
    it(`"${text}" → BUILD`, () => {
      expect(classifyMessage(text)).toBe("BUILD");
    });
  }
});

describe("classifier: Finglish/Persian commands are BUILD (the 'chat doesn't understand me' bug)", () => {
  const persianBuilds: string[] = [
    "background ro avaz kon",
    "ye dokme ezafe kon",
    "in ghesmat ro hazf kon",
    "header ro dorostesh kon",
    "rangesh ro taghir bede",
    "bazi ro kamel kon",
    "edame bede",
    "این دکمه رو حذف کن",
    "رنگ رو عوض کن",
    "یک منو اضافه کن",
  ];
  for (const text of persianBuilds) {
    it(`"${text}" → BUILD (confident)`, () => {
      const r = classifyMessageWithConfidence(text);
      expect(r.mode).toBe("BUILD");
      expect(r.confident).toBe(true);
    });
  }

  it("a command phrase inside a QUESTION is ambiguous — never a confident build", () => {
    const r = classifyMessageWithConfidence("chera nemitooni background ro avaz koni? avaz kon dige?");
    expect(r.confident).toBe(false);
  });

  it("Persian complaints/questions without a command phrase stay out of BUILD", () => {
    expect(classifyMessage("chera rang avaz nemishe?")).toBe("AI_CHAT");
  });
});

describe("classifier: ordinary questions and small talk stay OUT of the build executor", () => {
  const chatCases: { text: string; mode: MessageMode }[] = [
    { text: "what is react?", mode: "AI_CHAT" },
    { text: "how does the failover chain work?", mode: "AI_CHAT" },
    { text: "explain the provider order", mode: "AI_CHAT" },
    { text: "which provider is fastest?", mode: "AI_CHAT" },
    { text: "can you explain how the preview works?", mode: "AI_CHAT" },
    { text: "why is the preview blank?", mode: "DEBUG" },
    { text: "what files does the project have?", mode: "FILE_QUERY" },
    { text: "salam", mode: "LOCAL_CHAT" },
  ];
  for (const { text, mode } of chatCases) {
    it(`"${text}" → ${mode}`, () => {
      expect(classifyMessage(text)).toBe(mode);
    });
  }
});

describe("AUTO-UPGRADE: a chat reply carrying complete file blocks is ALWAYS applied as a build", () => {
  it("AI_CHAT with 1+ complete file blocks upgrades to BUILD (files written, no 'apply that' step)", () => {
    expect(shouldUpgradeChatToBuild("AI_CHAT", 1)).toBe(true);
    expect(shouldUpgradeChatToBuild("AI_CHAT", 5)).toBe(true);
  });
  it("AI_CHAT stays chat ONLY with zero file blocks", () => {
    expect(shouldUpgradeChatToBuild("AI_CHAT", 0)).toBe(false);
  });
  it("DEBUG/LOCAL_CHAT/FILE_QUERY never auto-upgrade (DEBUG is told not to generate files)", () => {
    expect(shouldUpgradeChatToBuild("DEBUG", 2)).toBe(false);
    expect(shouldUpgradeChatToBuild("LOCAL_CHAT", 1)).toBe(false);
    expect(shouldUpgradeChatToBuild("FILE_QUERY", 1)).toBe(false);
  });
  it("regression: the exact misroute — question-shaped prompt, confident AI_CHAT, reply WITH files — must be applied", () => {
    // The routing condition that caused the bug: a trailing “?” (or question-word
    // start) with no build verb → confident AI_CHAT → runChat, which then only
    // warned instead of writing. The upgrade rule now catches the reply itself.
    const routed = classifyMessageWithConfidence("can you show me a complete snake game?");
    expect(routed.mode).toBe("AI_CHAT");
    expect(shouldUpgradeChatToBuild(routed.mode, 3)).toBe(true);
  });
});

describe("classifier: question-shaped messages WITH a build verb are no longer confident AI_CHAT", () => {
  it('"what about adding a search bar?" is ambiguous (AI gets a say)', () => {
    const result = classifyMessageWithConfidence("what about adding a search bar?");
    expect(result.confident).toBe(false);
  });
  it('"what is react?" stays confident AI_CHAT (no build verb)', () => {
    const result = classifyMessageWithConfidence("what is react?");
    expect(result).toEqual({ mode: "AI_CHAT", confident: true });
  });
});

describe("routing: Plan Mode OFF — build requests reach the build executor", () => {
  it('polite build request "can you build me a todo app?" routes to build', async () => {
    const d = await decideRoute("can you build me a todo app?", { planMode: false, imageCount: 0 }, offlineClassify);
    expect(d.action).toBe("build");
    expect(d.usePlan).toBe(false);
  });
  it("imperative build request routes to build without a plan", async () => {
    const d = await decideRoute("create a snake game with a scoreboard", { planMode: false, imageCount: 0 }, offlineClassify);
    expect(d).toMatchObject({ action: "build", mode: "BUILD", usePlan: false });
  });
  it("ordinary question routes to chat, never the executor", async () => {
    const d = await decideRoute("how does the failover chain work?", { planMode: false, imageCount: 0 }, offlineClassify);
    expect(d).toMatchObject({ action: "chat", mode: "AI_CHAT" });
  });
});

describe("routing: active-goal continuation messages never fall into LOCAL_CHAT/generic AI_CHAT (architectural fix)", () => {
  const continuations = ["continue", "still bad", "you decide", "do whatever's best", "why did you stop", "fix it", "try again", "I don't like it"];
  for (const text of continuations) {
    it(`"${text}" with an active goal resolves to BUILD (continuation), not chat`, async () => {
      const d = await decideRoute(text, { planMode: false, imageCount: 0, hasActiveGoal: true }, offlineClassify);
      expect(d.action).toBe("build");
    });
  }
  it("a genuine greeting with an active goal also resolves to BUILD, not a session-one greeting", async () => {
    const d = await decideRoute("hi", { planMode: false, imageCount: 0, hasActiveGoal: true }, offlineClassify);
    expect(d.action).toBe("build");
  });
  it('reconnect + short follow-up ("ok") with an active goal stays attached to the project', async () => {
    const d = await decideRoute("ok", { planMode: false, imageCount: 0, hasActiveGoal: true }, offlineClassify);
    expect(d.action).toBe("build");
  });
  it("no active project — a genuine greeting stays LOCAL_CHAT/chat, not forced into build", async () => {
    const d = await decideRoute("hi", { planMode: false, imageCount: 0, hasActiveGoal: false }, offlineClassify);
    expect(d.action).toBe("chat");
    expect(d.mode).toBe("LOCAL_CHAT");
  });
});

describe("routing: Plan Mode ON — plans first, but is not the only executing route", () => {
  it("routes to the build executor with usePlan=true and skips classification", async () => {
    const d = await decideRoute("build a todo app", { planMode: true, imageCount: 0 }, mustNotClassify);
    expect(d).toMatchObject({ action: "build", mode: "BUILD", usePlan: true, via: "plan-mode" });
  });
  it("image attachments build immediately (no plan, no classification)", async () => {
    const d = await decideRoute("make this design", { planMode: false, imageCount: 2 }, mustNotClassify);
    expect(d).toMatchObject({ action: "build", mode: "BUILD", usePlan: false, via: "images" });
  });
  it("Plan Mode + images: images win, plan skipped (existing behavior preserved)", async () => {
    const d = await decideRoute("make this design", { planMode: true, imageCount: 1 }, mustNotClassify);
    expect(d).toMatchObject({ action: "build", usePlan: false });
  });
});
