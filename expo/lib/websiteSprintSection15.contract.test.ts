/**
 * AUN Website Sprint — Section 15 (Website Security and Reliability).
 * Real, unmocked assertions against websiteSecurityReliability.ts.
 */
import { describe, expect, test } from "bun:test";
import { evaluateWebsiteSecurity } from "@/lib/websiteSecurityReliability";

describe("Website Sprint Section 15 — Website Security and Reliability", () => {
  test("passes on clean files with no security/reliability anti-patterns", () => {
    const files = [{ path: "app/Contact.tsx", content: "<form onSubmit={handleSubmit}><Text>Contact</Text></form>" }];
    const result = evaluateWebsiteSecurity(files);
    expect(result.passed).toBe(true);
  });

  test("flags a form with no onSubmit handler", () => {
    const files = [{ path: "app/Contact.tsx", content: "<form><input /></form>" }];
    const result = evaluateWebsiteSecurity(files);
    expect(result.passed).toBe(false);
    expect(result.formIssues.length).toBeGreaterThan(0);
  });

  test("flags a fetch call with no error handling", () => {
    const files = [{ path: "app/data.ts", content: "async function load() { const r = await fetch('/api/data'); return r.json(); }" }];
    const result = evaluateWebsiteSecurity(files);
    expect(result.passed).toBe(false);
    expect(result.apiIssues.length).toBeGreaterThan(0);
  });

  test("does not flag a fetch call wrapped in try/catch", () => {
    const files = [{ path: "app/data.ts", content: "async function load() { try { const r = await fetch('/api/data'); return r.json(); } catch (e) { return null; } }" }];
    const result = evaluateWebsiteSecurity(files);
    expect(result.apiIssues).toHaveLength(0);
  });

  test("flags a hardcoded secret-shaped literal via the reused secret-exposure detector", () => {
    const files = [{ path: "app/config.ts", content: 'const key = "sk_live_abcdefghijklmnopqrstuvwx";' }];
    const result = evaluateWebsiteSecurity(files);
    expect(result.passed).toBe(false);
    expect(result.secretFindings.length).toBeGreaterThan(0);
  });
});
