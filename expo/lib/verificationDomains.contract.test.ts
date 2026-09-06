/**
 * AUN2 Phase 7, Sections 7-12 — contract tests for verificationDomains.ts.
 * Real, unmocked assertions against real ProjectFile shapes.
 */
import { describe, expect, test } from "bun:test";
import {
  verifyUiDomain,
  verifyApiDomain,
  verifyDatabaseDomain,
  verifyPerformanceDomain,
  verifySecurityDomain,
  verifyAccessibilityDomain,
  verifyAllDomains,
  formatDomainVerdicts,
} from "./verificationDomains";
import type { ProjectFile } from "./buildProjects";

function file(path: string, content: string): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("verificationDomains (Sections 7-12)", () => {
  test("UI domain: unverified when no components found", () => {
    const v = verifyUiDomain([file("app/util.ts", "export const x = 1;")]);
    expect(v.status).toBe("unverified");
  });

  test("UI domain: fails on a nav edge with no matching file", () => {
    const files = [file("app/Home.tsx", "export default function Home() { router.push('/missing'); }")];
    const v = verifyUiDomain(files);
    expect(v.status).toBe("failed");
    expect(v.evidence.length).toBeGreaterThan(0);
  });

  test("UI domain: passes when nav edges resolve", () => {
    const files = [
      file("app/Home.tsx", "export default function Home() { router.push('/profile'); }"),
      file("app/profile.tsx", "export default function Profile() { return null; }"),
    ];
    const v = verifyUiDomain(files);
    expect(v.status).toBe("passed");
  });

  test("API domain: fails on an orphaned relative client call", () => {
    const files = [file("app/api.ts", "fetch('/api/orders', { method: 'POST' });")];
    const v = verifyApiDomain(files);
    expect(v.status).toBe("failed");
  });

  test("Database domain: fails on a schema-less table", () => {
    const files = [file("app/db.ts", "supabase.from('widgets').select('*');")];
    const v = verifyDatabaseDomain(files);
    expect(v.status).toBe("failed");
  });

  test("Performance domain: flags a nested for-loop", () => {
    const files = [file("app/heavy.tsx", "for (let i=0;i<n;i++) { for (let j=0;j<m;j++) { doWork(i,j); } }")];
    const v = verifyPerformanceDomain(files);
    expect(v.status).toBe("failed");
  });

  test("Security domain: flags a hardcoded secret", () => {
    const files = [file("app/config.ts", 'const apiKey = "sk_live_abcdefghijklmnop";')];
    const v = verifySecurityDomain(files);
    expect(v.status).toBe("failed");
  });

  test("Security domain: passes with no secrets/eval", () => {
    const files = [file("app/config.ts", "export const x = process.env.EXPO_PUBLIC_KEY;")];
    const v = verifySecurityDomain(files);
    expect(v.status).toBe("passed");
  });

  test("Accessibility domain: flags a Pressable with no accessibilityLabel", () => {
    const files = [file("app/Btn.tsx", "<Pressable onPress={doThing}><Text>Go</Text></Pressable>")];
    const v = verifyAccessibilityDomain(files);
    expect(v.status).toBe("failed");
  });

  test("verifyAllDomains + formatDomainVerdicts renders a summary with confidence and recovery", () => {
    const files = [file("app/config.ts", 'const secret = "sk_live_abcdefghijklmnop";')];
    const verdicts = verifyAllDomains(files);
    const text = formatDomainVerdicts(verdicts);
    expect(text).toContain("security");
    expect(text).toMatch(/confidence \d+%/);
  });
});
