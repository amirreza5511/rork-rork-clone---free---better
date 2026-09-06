/**
 * AUN1 Phase 6 — source parity contract test (web side).
 * Identical to expo/lib/reasoningCore/phase6Parity.contract.test.ts.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4 Phase 6 ("Parity contract") and docs/aun-reasoning/PARITY.md.
 */
import { describe, expect, test } from "bun:test";
import * as fs from "fs";
import * as path from "path";
import { REASONING_CORE_VERSION } from "./types";

const WEB_DIR = __dirname;
const EXPO_DIR = path.resolve(__dirname, "../../../../expo/lib/reasoningCore");

// Deterministic (0-model-call) modules that must stay byte-identical across
// platforms except for import paths and platform-labeling comments.
// sufficiency.ts and confidence.ts are excluded from strict byte-parity: they
// contain small, legitimate platform-specific differences (e.g. sufficiency.ts's
// env-evidence check differs between VITE_/EXPO_PUBLIC_ conventions; confidence.ts's
// doc comments reference each platform's own memory module name). Both are still
// covered by BEHAVIORAL parity via phase2Parity.contract.test.ts's golden fixtures
// (documented as an explicit exception in docs/aun-reasoning/PARITY.md).
const DETERMINISTIC_MODULES = ["tiers.ts", "calibration.ts", "types.ts"];

/** Strips import lines and the platform-labeling comment lines both copies are allowed to differ on. */
function normalize(source: string): string {
  return source
    .split("\n")
    .filter((line) => !line.trim().startsWith("import "))
    .filter((line) => !/Identical to (expo|web)/.test(line))
    .filter((line) => !/^\s*\*\s*AUN1\b/.test(line))
    .join("\n")
    .trim();
}

describe("Phase 6 — Web/Expo reasoningCore source parity (web)", () => {
  test("REASONING_CORE_VERSION is exported and matches the documented constant", () => {
    expect(REASONING_CORE_VERSION).toBe("1.0.0");
  });

  for (const moduleName of DETERMINISTIC_MODULES) {
    test(`${moduleName} is byte-identical between web and expo (excluding imports/platform comments)`, () => {
      const webPath = path.join(WEB_DIR, moduleName);
      const expoPath = path.join(EXPO_DIR, moduleName);
      expect(fs.existsSync(webPath)).toBe(true);
      expect(fs.existsSync(expoPath)).toBe(true);
      const webSource = normalize(fs.readFileSync(webPath, "utf8"));
      const expoSource = normalize(fs.readFileSync(expoPath, "utf8"));
      expect(webSource).toBe(expoSource);
    });
  }

  test("PARITY.md exists in the single durable evidence location", () => {
    const parityDoc = path.resolve(__dirname, "../../../../docs/aun-reasoning/PARITY.md");
    expect(fs.existsSync(parityDoc)).toBe(true);
    const content = fs.readFileSync(parityDoc, "utf8");
    expect(content).toContain("REASONING_CORE_VERSION");
  });
});
