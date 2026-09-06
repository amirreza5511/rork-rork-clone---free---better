/**
 * AUN1 Section 25 — Root Cause Engine (symptom vs proximate cause vs root cause).
 * Deterministic-first: walks the actual DependencyGraph (Section 14) edges
 * (imports/calledBy) to find a real, evidence-backed originating file when one
 * of the failing file's dependencies was recently changed. This is the same
 * kind of structural signal Section 14 already uses for ripple-effect
 * warnings — never a keyword guess.
 *
 * The plan's model-call fallback for genuinely qualitative/logic-only
 * failures (no structural signal available) is an explicitly documented gap
 * in this pass — same documented-gap pattern already used by critic.ts for
 * its qualitative rubrics (dependency_order, api_compatibility, etc.). When
 * the deterministic walk can't resolve a clear root, this module honestly
 * reports "root cause undetermined" rather than fabricating one.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 25.
 */
import { getNode, type DependencyGraph } from "./dependencyGraph";
import type { RootCauseAnalysis, RootCauseChainLink, RootCauseTrigger } from "./types";

export interface RootCauseInput {
  triggeredBy: RootCauseTrigger;
  /** The raw error text / critic finding detail / stack trace line. */
  errorText: string;
  /** The file the failure was reported against, if known. */
  filePath: string | null;
  /** Files touched/changed during this same execution, before the failure occurred. */
  recentlyChangedFiles: string[];
  graph: DependencyGraph | null;
}

let idCounter = 0;
function makeId(): string {
  idCounter += 1;
  return `rc_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

/**
 * Deterministic-first root cause walk. Resolves a symptom -> proximate_cause
 * -> root_cause chain purely from DependencyGraph structural relationships
 * whenever the failing file imports (or is called by) a recently-changed
 * file — a real, evidence-backed signal. Returns 0 model calls always (this
 * pass implements only the deterministic half; see file header).
 */
export function analyzeRootCause(input: RootCauseInput): RootCauseAnalysis {
  const { triggeredBy, errorText, filePath, recentlyChangedFiles, graph } = input;

  const symptom: RootCauseChainLink = {
    level: "symptom",
    description: errorText,
    evidence: [errorText],
    filePath,
  };

  if (filePath && graph) {
    const node = getNode(graph, filePath);
    if (node) {
      // Strongest signal: a file this one directly imports was recently changed.
      const changedImport = node.imports.find((p) => recentlyChangedFiles.includes(p));
      if (changedImport) {
        const proximate: RootCauseChainLink = {
          level: "proximate_cause",
          description: `${filePath} depends on ${changedImport}, which was recently modified`,
          evidence: [`${filePath} imports ${changedImport}`, `${changedImport} is in the recently-changed file set`],
          filePath: changedImport,
        };
        // Walk one more hop: did the changed dependency itself import an even
        // earlier recently-changed file? If so, that's the true origin.
        const changedNode = getNode(graph, changedImport);
        const earlierChangedImport = changedNode?.imports.find(
          (p) => p !== filePath && recentlyChangedFiles.includes(p),
        );
        const root: RootCauseChainLink = earlierChangedImport
          ? {
              level: "root_cause",
              description: `${earlierChangedImport} is the earliest recently-modified file in this dependency chain`,
              evidence: [`${changedImport} imports ${earlierChangedImport}`, `${earlierChangedImport} is in the recently-changed file set`],
              filePath: earlierChangedImport,
            }
          : {
              level: "root_cause",
              description: `${changedImport} was the originating change that broke ${filePath}`,
              evidence: [`${changedImport} is the most upstream recently-changed dependency found for ${filePath}`],
              filePath: changedImport,
            };
        return {
          id: makeId(),
          triggeredBy,
          chain: [symptom, proximate, root],
          confidence: 0.85,
          recommendedFixLevel: "root_fix",
        };
      }

      // Weaker but still structural: something that calls into filePath was
      // recently changed (may have changed how/what it passes to filePath).
      const changedCaller = node.calledBy.find((p) => recentlyChangedFiles.includes(p));
      if (changedCaller) {
        const proximate: RootCauseChainLink = {
          level: "proximate_cause",
          description: `${changedCaller} was recently modified and calls into ${filePath}`,
          evidence: [`${filePath} is called by ${changedCaller}`, `${changedCaller} is in the recently-changed file set`],
          filePath: changedCaller,
        };
        return {
          id: makeId(),
          triggeredBy,
          chain: [
            symptom,
            proximate,
            {
              level: "root_cause",
              description: `${changedCaller} is the originating change`,
              evidence: [`${changedCaller} is the only recently-changed caller found for ${filePath}`],
              filePath: changedCaller,
            },
          ],
          confidence: 0.65,
          recommendedFixLevel: "root_fix",
        };
      }
    }
  }

  // No structural signal available — the model-call fallback for genuinely
  // qualitative/logic-only failures is a documented gap in this pass (see
  // file header). Honestly report "undetermined", never fabricate a root
  // cause without evidence.
  return {
    id: makeId(),
    triggeredBy,
    chain: [
      symptom,
      {
        level: "proximate_cause",
        description: "no direct structural dependency signal found in the dependency graph for this failure",
        evidence: filePath
          ? [`${filePath} has no recently-changed import or caller in its dependency graph node`]
          : ["no filePath was available to look up in the dependency graph"],
        filePath,
      },
      {
        level: "root_cause",
        description: "root cause undetermined from available evidence",
        evidence: [],
        filePath: null,
      },
    ],
    confidence: 0,
    recommendedFixLevel: "symptom_patch",
  };
}

/** Renders a chain as one short, plain-language line for the compact view. */
export function summarizeRootCause(analysis: RootCauseAnalysis): string {
  const root = analysis.chain.find((l) => l.level === "root_cause");
  if (root && analysis.confidence > 0 && root.filePath) {
    return `Root cause: ${root.description}`;
  }
  return "Investigating the underlying cause — no clear root cause determined yet from available evidence.";
}
