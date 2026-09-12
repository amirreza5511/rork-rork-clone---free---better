/**
 * Permanent regression guard for the reported failure: a real build order,
 * written in Finglish, was answered as conversation — and the reply handed the
 * user a menu of frameworks instead of deciding and building.
 *
 * Every case here is driven through the SAME functions the live UI calls
 * (classifyMessageWithConfidence / decideRoute / looksLikeOptionMenu), never a
 * mock of them.
 */
import { describe, expect, it } from "vitest";

import type { MessageMode } from "@/services/aiEngine";
import { classifyMessageWithConfidence, decideRoute, looksLikeOptionMenu } from "@/services/aiEngine";

/** Offline classifier stub: heuristic only, zero network — mirrors the "ai-unavailable" fallback. */
const offlineClassify = async (t: string): Promise<{ mode: MessageMode; via: "instant" | "ai" | "ai-unavailable" }> => {
  const { mode, confident } = classifyMessageWithConfidence(t);
  return { mode, via: confident ? "instant" : "ai-unavailable" };
};

/** The user's verbatim message that AUN answered with a framework menu. */
const VERBATIM = "Mikham chandin page dashte bashe . Animation dashte bashe . 3d move dashte bashe.";

describe("the exact reported message must be understood as a build order", () => {
  it("routes to BUILD, confidently — not AI_CHAT", () => {
    const routed = classifyMessageWithConfidence(VERBATIM);
    expect(routed.mode).toBe("BUILD");
    expect(routed.confident).toBe(true);
  });

  it("reaches the build executor through decideRoute with Plan Mode OFF", async () => {
    const d = await decideRoute(VERBATIM, { planMode: false, imageCount: 0 }, offlineClassify);
    expect(d.action).toBe("build");
    expect(d.mode).toBe("BUILD");
    expect(d.usePlan).toBe(false);
  });

  it("understanding does not depend on message length (the old >80-char coin flip is gone)", () => {
    // Deliberately SHORT — under the retired 80-character threshold.
    const short = "mikham ye site 3d";
    expect(short.length).toBeLessThan(80);
    const routed = classifyMessageWithConfidence(short);
    expect(routed.mode).toBe("BUILD");
    expect(routed.confident).toBe(true);
  });
});

describe("Persian/Finglish ways of stating a want are build orders", () => {
  const wants: string[] = [
    "mikham ye forushgah dashte bashe",
    "mikhaam ye dashboard",
    "mikhastam ye bazi besazam",
    "ye landing page lazem daram",
    "niaz daram ye site portfolio",
    "animation dashte bashe",
    "میخوام چندین صفحه داشته باشه",
    "یه فروشگاه میخوام",
    "انیمیشن داشته باشه",
    "یه بازی لازم دارم",
  ];
  for (const text of wants) {
    it(`"${text}" → BUILD (confident)`, () => {
      const r = classifyMessageWithConfidence(text);
      expect(r.mode).toBe("BUILD");
      expect(r.confident).toBe(true);
    });
  }
});

describe("existing question/complaint behaviour is NOT swallowed by the new rules", () => {
  it('"chera dorost nemishe?" stays a question, never a confident build', () => {
    const r = classifyMessageWithConfidence("chera dorost nemishe?");
    expect(r.mode).not.toBe("BUILD");
  });

  it('"chera rang avaz nemishe?" still routes to AI_CHAT', () => {
    expect(classifyMessageWithConfidence("chera rang avaz nemishe?").mode).toBe("AI_CHAT");
  });

  it('a want phrased as a question ("mikham bedoonam chera site kar nemikone?") is never a build order', () => {
    const r = classifyMessageWithConfidence("mikham bedoonam chera site kar nemikone?");
    expect(r.mode).not.toBe("BUILD");
  });

  it("plain greetings are untouched", () => {
    expect(classifyMessageWithConfidence("salam").mode).toBe("LOCAL_CHAT");
  });

  it("genuine questions with no buildable noun stay confident AI_CHAT", () => {
    expect(classifyMessageWithConfidence("what is react?")).toEqual({ mode: "AI_CHAT", confident: true });
  });
});

describe("a reply that hands back a menu of options is a failure, and is detectable", () => {
  it("catches the exact shape AUN replied with — a framework list plus 'which do you prefer?'", () => {
    const menuReply = [
      "Great idea! For a 3D animated multi-page site we could go a few ways:",
      "1. React + three.js",
      "2. Vue + GSAP",
      "3. Plain HTML with CSS animations",
      "Which one do you prefer?",
    ].join("\n");
    expect(looksLikeOptionMenu(menuReply)).toBe(true);
  });

  it("catches the Persian phrasing of the same failure", () => {
    const menuReply = "میتونیم با ری‌اکت یا وی‌یو بسازیم:\n- react\n- vue\nکدوم رو ترجیح میدی؟";
    expect(looksLikeOptionMenu(menuReply)).toBe(true);
  });

  it("a decisive reply that states ONE choice and builds is not flagged", () => {
    const decisive =
      "Building it with three.js for the 3D scene and a simple client-side router for the pages — best free-tier fit for animated multi-page sites.\n```file:index.html\n<html></html>\n```";
    expect(looksLikeOptionMenu(decisive)).toBe(false);
  });

  it("an ordinary numbered list of WORK DONE is not a menu (no choice is being asked for)", () => {
    const report = "Done:\n1. Added the hero animation\n2. Added the 3D scene\n3. Wired the router";
    expect(looksLikeOptionMenu(report)).toBe(false);
  });

  it("a single clarifying question with no option list is not flagged (destructive-action questions stay allowed)", () => {
    expect(looksLikeOptionMenu("This will overwrite your existing index.html — should I continue?")).toBe(false);
  });
});
