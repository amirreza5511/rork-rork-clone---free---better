/**
 * AUN Website Sprint — Section 3 (Multi-Agent Website Team): visual_critic /
 * browser_verifier role extension. Real, unmocked assertions against the
 * actual TASK_ROLES roster and the two new execution modules.
 */
import { describe, expect, test } from "bun:test";
import { TASK_ROLES } from "@/lib/agentTasks";
import { runVisualCritique } from "@/lib/visualCritic";
import { runBrowserVerification } from "@/lib/browserVerificationAgent";

describe("Website Sprint Section 3 — role extension", () => {
  test("visual_critic and browser_verifier are real, schedulable roles", () => {
    expect(TASK_ROLES).toContain("visual_critic");
    expect(TASK_ROLES).toContain("browser_verifier");
  });

  test("all 21 named specialist roles from the sprint roster are real, schedulable roles", () => {
    const requiredRoles = [
      "creative_director", "brand_strategy", "ux_research", "information_architecture", "ui_design",
      "experience_3d", "motion_design", "frontend", "backend", "api", "database", "accessibility",
      "seo", "performance", "security", "content_strategy", "copywriting", "qa", "visual_critic",
      "browser_verifier", "deployment",
    ];
    for (const role of requiredRoles) {
      expect(TASK_ROLES).toContain(role as typeof TASK_ROLES[number]);
    }
  });

  test("runVisualCritique passes on clean, well-structured UI", () => {
    const files = [{ path: "app/Home.tsx", content: 'const s = { fontWeight: "bold" as const, padding: 16, accessibilityLabel: "home" };' }];
    const result = runVisualCritique(files, null);
    expect(result.role).toBe("visual_critic");
    expect(result.verdict.passed).toBe(true);
  });

  test("runVisualCritique fails on generic placeholder content", () => {
    const files = [{ path: "app/Home.tsx", content: "<Text>Coming soon</Text>" }];
    const result = runVisualCritique(files, null);
    expect(result.verdict.passed).toBe(false);
    expect(result.note).toContain("FAILED");
  });

  test("runBrowserVerification passes with no dead links and no functional errors", () => {
    const files = [{ path: "app/Home.tsx", content: '<Link to="/about">About</Link>' }];
    const result = runBrowserVerification(files, null, ["app/Home.tsx", "app/about.tsx"]);
    expect(result.passed).toBe(true);
  });

  test("runBrowserVerification fails and states the static-analysis boundary honestly", () => {
    const files = [{ path: "app/Home.tsx", content: '<Link to="/nowhere-real">Go</Link>' }];
    const result = runBrowserVerification(files, null, ["app/Home.tsx"]);
    expect(result.passed).toBe(false);
    expect(result.note).toContain("static analysis only");
  });
});
