/**
 * AUN1 — durable evidence store persistence check (web mirror).
 * See expo/lib/reasoningCore/evidenceStore.contract.test.ts for rationale.
 */
import { existsSync } from "fs";
import { join } from "path";
import { describe, expect, test } from "bun:test";

const ROOT = join(__dirname, "..", "..", "..", "..");
const EVIDENCE_DIR = join(ROOT, "docs", "aun-reasoning");

const REQUIRED_FILES = [
  "README.md",
  "phase1-manifest.json",
  "phase2-manifest.json",
  "phase3-manifest.json",
  "parity-golden.json",
  "known-limitations.json",
  "test-commands.md",
];

describe("AUN1 durable evidence store persistence (web)", () => {
  test("docs/aun-reasoning directory exists", () => {
    expect(existsSync(EVIDENCE_DIR)).toBe(true);
  });

  for (const file of REQUIRED_FILES) {
    test(`docs/aun-reasoning/${file} exists`, () => {
      expect(existsSync(join(EVIDENCE_DIR, file))).toBe(true);
    });
  }
});
