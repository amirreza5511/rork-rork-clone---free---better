import { describe, expect, test } from "bun:test";
import {
  extractGithubReferences, extractApiBehaviorSignals, extractSdkMentions, scanPackageResearchSignals,
} from "@/lib/githubApiSdkPackageResearch";
import { parseStackTrace, investigateError } from "@/lib/stackTraceErrorResearch";
import { extractCommunitySignals, extractStandardsReferences } from "@/lib/communityStandardsResearch";
import { parseReleaseNotes, checkVersionCompatibility } from "@/lib/releaseVersionResearch";
import { rankSourceCredibility } from "@/lib/sourceCredibility";

describe("Phase 4 — GitHub Research (Section 6)", () => {
  test("parses owner/repo/kind/number from a real GitHub issue URL", () => {
    const refs = extractGithubReferences(rankSourceCredibility([{ url: "https://github.com/expo/expo/issues/12345", domain: "github.com" }]));
    expect(refs.length).toBe(1);
    expect(refs[0]).toMatchObject({ owner: "expo", repo: "expo", kind: "issue", number: 12345 });
  });
});

describe("Phase 4 — API Research (Section 7)", () => {
  test("extracts real HTTP status codes mentioned in output", () => {
    const signals = extractApiBehaviorSignals("The request returned status 429 Too Many Requests after retrying.");
    expect(signals.some((s) => s.statusCode === 429)).toBe(true);
  });
});

describe("Phase 4 — SDK Research (Section 8)", () => {
  test("detects a known SDK name with an adjacent version", () => {
    const mentions = extractSdkMentions("Upgrade to expo v51.0.2 for the latest fixes.");
    expect(mentions.some((m) => m.name === "expo" && m.version === "51.0.2")).toBe(true);
  });
});

describe("Phase 4 — Package Research (Section 9)", () => {
  test("flags a declared package mentioned with a real risk signal", () => {
    const signals = scanPackageResearchSignals("Note: left-pad is deprecated and no longer maintained.", ["left-pad"]);
    expect(signals.length).toBe(1);
    expect(signals[0].riskFlags).toContain("deprecated");
  });
  test("does not flag a package with no risk wording nearby", () => {
    const signals = scanPackageResearchSignals("react-native works great here.", ["react-native"]);
    expect(signals.length).toBe(0);
  });
});

describe("Phase 4 — Stack Trace Research (Section 10)", () => {
  test("parses error type, message, and frames from a real trace", () => {
    const parsed = parseStackTrace("TypeError: Cannot read property 'foo' of undefined\n    at handler (src/app.ts:42:10)\n    at run (src/index.ts:5:3)");
    expect(parsed.errorType).toBe("TypeError");
    expect(parsed.frames[0]).toMatchObject({ file: "src/app.ts", line: 42, column: 10 });
  });
});

describe("Phase 4 — Error Investigation (Section 11)", () => {
  test("classifies the parsed error via the reused build-error classifier", () => {
    const investigation = investigateError("Error: Cannot find module 'left-pad'\n    at require (index.js:1:1)");
    expect(investigation.classification.category).toBe("module-not-found");
  });
});

describe("Phase 4 — Community Knowledge (Section 12)", () => {
  test("extracts a real vote count near a stackoverflow mention", () => {
    const signals = extractCommunitySignals("See this answer with 42 votes on stackoverflow.com/q/1", (d) => d === "stackoverflow.com");
    expect(signals.some((s) => s.count === 42 && s.kind === "votes")).toBe(true);
  });
});

describe("Phase 4 — RFC & Standards Research (Section 13)", () => {
  test("extracts a real RFC identifier mentioned in text", () => {
    const refs = extractStandardsReferences("This behavior is defined in RFC 6455 for WebSockets.", []);
    expect(refs.some((r) => r.identifier === "RFC 6455")).toBe(true);
  });
});

describe("Phase 4 — Release Notes Analysis (Section 14)", () => {
  test("parses version-headed bullet entries from real changelog text", () => {
    const entries = parseReleaseNotes("## v2.1.0\n- Fixed a crash on launch\n- Improved performance\n## v2.0.0\n- Initial release");
    expect(entries[0]).toMatchObject({ version: "2.1.0" });
    expect(entries[0].notes).toContain("Fixed a crash on launch");
  });
  test("returns empty for non-changelog-shaped text", () => {
    expect(parseReleaseNotes("just a normal sentence with no headers")).toEqual([]);
  });
});

describe("Phase 4 — Version Compatibility Analysis (Section 15)", () => {
  test("flags a mismatch between a declared version and a mentioned requirement", () => {
    const findings = checkVersionCompatibility("expo-router requires version 4.0.0 or higher.", [
      { name: "expo-router", version: "3.5.0", dev: false, usedIn: [] },
    ]);
    expect(findings.length).toBe(1);
    expect(findings[0].looksCompatible).toBe(false);
  });
});
