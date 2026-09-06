/**
 * AUN1 — durable evidence store persistence check.
 * Asserts the tracked docs/aun-reasoning/ evidence directory (which replaced
 * the abandoned, twice-lost .rork/aun1/ location) still physically exists
 * with all required files after the normal test/build cycle. This is a
 * regression guard, not a content check — content correctness is each
 * manifest's own concern; this only guards against the directory
 * disappearing again unnoticed.
 */
import { existsSync } from "fs";
import { join } from "path";
import { describe, expect, test } from "bun:test";

const ROOT = join(__dirname, "..", "..", "..");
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

describe("AUN1 durable evidence store persistence", () => {
  test("docs/aun-reasoning directory exists", () => {
    expect(existsSync(EVIDENCE_DIR)).toBe(true);
  });

  for (const file of REQUIRED_FILES) {
    test(`docs/aun-reasoning/${file} exists`, () => {
      expect(existsSync(join(EVIDENCE_DIR, file))).toBe(true);
    });
  }

  test(".rork/aun1 is no longer the evidence location (informational, never re-adopted)", () => {
    // Not asserting it's absent (unrelated processes may recreate stray dirs) --
    // only documenting that this test suite never reads from or writes to it.
    expect(EVIDENCE_DIR.includes(".rork")).toBe(false);
  });
});
