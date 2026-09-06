/**
 * AUN1 Phase 2/6 — Web <-> Expo parity contract test (web side).
 * Identical to expo/lib/reasoningCore/phase2Parity.test.ts.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 4 Phase 6 ("Parity contract") and section 20 (regression protection).
 */
import { describe, expect, test } from "bun:test";
import * as fs from "fs";
import * as path from "path";
import { runUnderstanding } from "./understanding";
import { assessConfidence } from "./confidence";
import { buildRequirementChecklist } from "./requirementChecklist";
import type { ConfidenceAssessment, UnderstandingResult } from "./types";

const PROJECT_ROOT = path.resolve(__dirname, "../../../../");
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

describe("Phase 2/6 parity (Web) — behavioral parity against the shared golden fixture", () => {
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
      expect(local.confidence).toEqual(entry.confidence);
      expect(local.checklistItemCounts).toEqual(entry.checklistItemCounts);
    });
  }

  test("decision coverage — every overallAction variant exercised by this platform appears in the golden fixture at least once", () => {
    const actionsSeen = new Set(Object.values(golden).map((e) => e.confidence.overallAction));
    expect(actionsSeen.has("clarify")).toBe(true);
    expect(actionsSeen.has("proceed")).toBe(true);
  });
});

describe("Phase 2/6 parity (Web) — source parity against the Expo counterpart", () => {
  const CORE_FILES = ["types.ts", "understanding.ts", "confidence.ts", "requirementChecklist.ts"];

  function normalize(source: string): string {
    return source
      .split("\n")
      .filter((line) => !/Run with: bun test (expo|web)\//.test(line))
      .filter((line) => !/Identical to (expo|web)\//.test(line))
      .filter((line) => !/\bbuildMemory\.ts\b/.test(line) && !/\bprojectMemory\.ts\b/.test(line))
      .filter((line) => !/relevance floor above which an entry counts as "relevant"/.test(line))
      .filter((line) => line.trim().length > 0 && line.trim() !== "*")
      .join("\n")
      .trim();
  }

  for (const file of CORE_FILES) {
    test(`${file} is source-identical to its Expo counterpart (only documented header/comment differences allowed)`, () => {
      const webPath = path.join(__dirname, file);
      const expoPath = path.join(PROJECT_ROOT, "expo/lib/reasoningCore", file);
      expect(fs.existsSync(expoPath)).toBe(true);
      const webSource = normalize(fs.readFileSync(webPath, "utf8"));
      const expoSource = normalize(fs.readFileSync(expoPath, "utf8"));
      if (webSource !== expoSource) {
        const webLines = webSource.split("\n");
        const expoLines = expoSource.split("\n");
        let firstDiffLine = -1;
        for (let i = 0; i < Math.max(expoLines.length, webLines.length); i++) {
          if (expoLines[i] !== webLines[i]) {
            firstDiffLine = i;
            break;
          }
        }
        const detail = firstDiffLine >= 0
          ? `First divergence at normalized line ${firstDiffLine + 1}:\n  web:  ${JSON.stringify(webLines[firstDiffLine] ?? "<end of file>")}\n  expo: ${JSON.stringify(expoLines[firstDiffLine] ?? "<end of file>")}`
          : "Lengths differ but no line-level diff found.";
        throw new Error(`reasoningCore/${file} has diverged between web and expo (module responsible: reasoningCore/${file}).\n${detail}`);
      }
      expect(webSource).toBe(expoSource);
    });
  }
});
