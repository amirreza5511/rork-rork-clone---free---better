/**
 * AUN1 Phase 2/6 — Web <-> Expo parity contract test (Expo side).
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4 Phase 6 ("Parity contract") and section 20 (regression
 * protection). Identical to web/src/lib/reasoningCore/phase2Parity.test.ts.
 *
 * Two independent guarantees, both enforced here (and mirrored on web):
 *
 * 1. BEHAVIORAL PARITY — the same structured fixture, fed through this
 *    platform's real understanding.ts / confidence.ts / requirementChecklist.ts,
 *    must produce output identical to a shared, checked-in golden fixture
 *    (.rork/aun1/parity-golden.json). That file was generated once from this
 *    exact code path and is the single source of truth both platforms are
 *    graded against — so if either platform's logic drifts, this test fails
 *    with a readable object diff naming exactly which field diverged.
 *
 * 2. SOURCE PARITY — confidence.ts, understanding.ts, requirementChecklist.ts
 *    and types.ts are specified (AUN1 section 2) to be byte-identical between
 *    platforms except import paths/file-header comments. This test reads the
 *    counterpart web file directly off disk and diffs it, failing loudly and
 *    naming the file + first differing line if anyone edits one platform's
 *    reasoning-core logic without the other.
 *
 * Documented ALLOWED differences (never a failure):
 *   - import paths (relative specifiers differ by platform).
 *   - file-header doc-comment lines that name the platform or the file's own
 *     path (e.g. "Run with: bun test ..." vs "Run with: bun test web/...").
 *   - decisionTimeline.ts persistence adapter (AsyncStorage vs localStorage) —
 *     out of scope for this suite; that file is intentionally NOT required to
 *     be source-identical (AUN1 section 2: "only genuinely platform-specific
 *     code stays outside the core: ... persistence adapters").
 */
import { describe, expect, test } from "bun:test";
import * as fs from "fs";
import * as path from "path";
import { runUnderstanding } from "./understanding";
import { assessConfidence } from "./confidence";
import { buildRequirementChecklist } from "./requirementChecklist";
import type { ConfidenceAssessment, UnderstandingResult } from "./types";

const PROJECT_ROOT = path.resolve(__dirname, "../../../");
const GOLDEN_PATH = path.join(PROJECT_ROOT, ".rork/aun1/parity-golden.json");

interface GoldenEntry {
  input: {
    id: string;
    text: string;
    memory: { entryScores: number[]; relevanceFloor: number; unresolvedConflicts: number };
    context: { requiredEvidenceKinds: number; presentEvidenceKinds: number };
  };
  understanding: UnderstandingResult;
  confidence: ConfidenceAssessment;
  checklistItemCounts: { deliverable: number; constraint: number; prohibition: number; emptyChecklistWarning: boolean };
}

function loadGolden(): Record<string, GoldenEntry> {
  const raw = fs.readFileSync(GOLDEN_PATH, "utf8");
  return JSON.parse(raw) as Record<string, GoldenEntry>;
}

async function computeLocal(entry: GoldenEntry) {
  const understanding = await runUnderstanding(entry.input.text, "", {
    complete: async () => {
      throw new Error("no live model in deterministic parity fixtures");
    },
  });
  const confidence = assessConfidence({
    userText: entry.input.text,
    understanding,
    context: { requiredEvidenceKinds: entry.input.context.requiredEvidenceKinds, presentEvidenceKinds: entry.input.context.presentEvidenceKinds, projectIndexUpdatedAt: null, now: 1_800_000_000_000 },
    memory: entry.input.memory,
    plan: { criticBlockingFindings: null, criticWarningFindings: null },
  });
  const checklist = buildRequirementChecklist(`fixture_${entry.input.id}`, understanding);
  const checklistItemCounts = {
    deliverable: checklist.items.filter((i) => i.kind === "deliverable").length,
    constraint: checklist.items.filter((i) => i.kind === "constraint").length,
    prohibition: checklist.items.filter((i) => i.kind === "prohibition").length,
    emptyChecklistWarning: checklist.emptyChecklistWarning,
  };
  return { understanding, confidence, checklistItemCounts };
}

describe("Phase 2/6 parity (Expo) — behavioral parity against the shared golden fixture", () => {
  const golden = loadGolden();

  for (const [id, entry] of Object.entries(golden)) {
    test(`scenario "${id}" matches the shared golden output exactly`, async () => {
      const local = await computeLocal(entry);
      expect(local.understanding).toEqual(entry.understanding);
      expect(local.confidence.overallAction).toBe(entry.confidence.overallAction);
      expect(local.confidence.intent.band).toBe(entry.confidence.intent.band);
      expect(local.confidence.context.band).toBe(entry.confidence.context.band);
      expect(local.confidence.memory.band).toBe(entry.confidence.memory.band);
      expect(local.confidence.plan.band).toBe(entry.confidence.plan.band);
      // Full dimension objects (score/evidence/reason/etc.) must match exactly too.
      expect(local.confidence).toEqual(entry.confidence);
      expect(local.checklistItemCounts).toEqual(entry.checklistItemCounts);
    });
  }

  test("decision coverage — every overallAction variant exercised by this platform appears in the golden fixture at least once", () => {
    const actionsSeen = new Set(Object.values(golden).map((e) => e.confidence.overallAction));
    // At minimum this corpus must exercise clarify (ambiguous) and proceed
    // (clear) so a real clarify/stop/retrieve_more_context divergence between
    // platforms cannot hide behind an all-"proceed" fixture set.
    expect(actionsSeen.has("clarify")).toBe(true);
    expect(actionsSeen.has("proceed")).toBe(true);
  });
});

describe("Phase 2/6 parity (Expo) — source parity against the web counterpart", () => {
  const CORE_FILES = ["types.ts", "understanding.ts", "confidence.ts", "requirementChecklist.ts"];

  // Strips only the documented-allowed differences (platform-naming file-header
  // comment lines and blank-line noise) before comparing — everything else
  // (actual logic, formulas, thresholds, exported signatures) must match.
  function normalize(source: string): string {
    return source
      .split("\n")
      .filter((line) => !/Run with: bun test (expo|web)\//.test(line))
      .filter((line) => !/Identical to (expo|web)\//.test(line))
      // Doc-comment lines describing where a value ORIGINATES on this platform
      // (e.g. "computed by buildMemory.ts" on Expo vs "computed by
      // projectMemory.ts" on web) name a real, allowed platform-specific
      // dependency/persistence detail, not a logic divergence — stripped
      // entirely rather than partially, since diffing them token-by-token
      // would still flag the wording difference.
      .filter((line) => !/\bbuildMemory\.ts\b/.test(line) && !/\bprojectMemory\.ts\b/.test(line))
      // Doc-comment lines describing the relevance floor's existing-code origin
      // wording differ per-platform in prose only (both describe the exact
      // same numeric contract: "score > 0 counts as relevant") — an allowed
      // wording difference, not a logic divergence.
      .filter((line) => !/relevance floor above which an entry counts as "relevant"/.test(line))
      .filter((line) => line.trim().length > 0 && line.trim() !== "*")
      .join("\n")
      .trim();
  }

  for (const file of CORE_FILES) {
    test(`${file} is source-identical to its web counterpart (only documented header/comment differences allowed)`, () => {
      const expoPath = path.join(__dirname, file);
      const webPath = path.join(PROJECT_ROOT, "web/src/lib/reasoningCore", file);
      expect(fs.existsSync(webPath)).toBe(true);
      const expoSource = normalize(fs.readFileSync(expoPath, "utf8"));
      const webSource = normalize(fs.readFileSync(webPath, "utf8"));
      if (expoSource !== webSource) {
        const expoLines = expoSource.split("\n");
        const webLines = webSource.split("\n");
        let firstDiffLine = -1;
        for (let i = 0; i < Math.max(expoLines.length, webLines.length); i++) {
          if (expoLines[i] !== webLines[i]) {
            firstDiffLine = i;
            break;
          }
        }
        const detail = firstDiffLine >= 0
          ? `First divergence at normalized line ${firstDiffLine + 1}:\n  expo: ${JSON.stringify(expoLines[firstDiffLine] ?? "<end of file>")}\n  web:  ${JSON.stringify(webLines[firstDiffLine] ?? "<end of file>")}`
          : "Lengths differ but no line-level diff found.";
        throw new Error(`reasoningCore/${file} has diverged between expo and web (module responsible: reasoningCore/${file}).\n${detail}`);
      }
      expect(expoSource).toBe(webSource);
    });
  }
});
