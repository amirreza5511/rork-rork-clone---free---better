/**
 * AUN1 Section 15 — Living Project Knowledge Graph (ProjectBrain upgrade).
 * A queryable, feature-level graph built on top of Section 14's file-level
 * DependencyGraph and the existing architectureModel.ts role classification.
 * Zero added AI calls — this is a structural composition of data already
 * produced elsewhere, not new reasoning.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 15.
 */
import type { ProjectIndex } from "../projectIndex";
import { buildArchitectureModel, classifyFileRole } from "../architectureModel";
import type { DependencyGraph } from "./dependencyGraph";
import { neighbors } from "./dependencyGraph";

export interface FeatureNode {
  featureId: string;
  name: string;
  owner: string;
  /** Every file path grouped into this feature, regardless of role classification. */
  files: string[];
  dependencies: string[];
  publicApis: string[];
  dbTables: string[];
  relatedTests: string[];
  relatedUi: string[];
  webCounterpart: string | null;
  expoCounterpart: string | null;
  lastModified: number;
  confidence: number;
  stale: boolean;
}

export interface ProjectKnowledgeGraph {
  features: Record<string, FeatureNode>;
  version: number;
  lastFullBuildAt: number;
  lastIncrementalUpdateAt: number;
}

const KG_VERSION = 1;

function featureIdFor(owner: string): string {
  return `feature_${owner.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

/**
 * Builds a full ProjectKnowledgeGraph from an already-built ProjectIndex +
 * DependencyGraph: groups files by owner (Section 14's `owner`, the
 * feature/module directory), resolves each feature's dependencies through
 * the DependencyGraph (never re-derived independently), and classifies
 * db/test/ui membership via the existing architectureModel.ts heuristics.
 */
export function buildKnowledgeGraph(index: ProjectIndex, depGraph: DependencyGraph): ProjectKnowledgeGraph {
  buildArchitectureModel(index); // ensures index shape is valid; role lookups below use classifyFileRole directly
  const byOwner = new Map<string, string[]>();
  for (const node of Object.values(depGraph.nodes)) {
    (byOwner.get(node.owner) ?? byOwner.set(node.owner, []).get(node.owner)!).push(node.filePath);
  }

  const features: Record<string, FeatureNode> = {};
  for (const [owner, paths] of byOwner) {
    const featureId = featureIdFor(owner);
    const dependencySet = new Set<string>();
    const publicApis = new Set<string>();
    const dbTables = new Set<string>();
    const relatedTests: string[] = [];
    const relatedUi: string[] = [];
    let lastModified = 0;
    let hasParseError = false;

    for (const path of paths) {
      const depNode = depGraph.nodes[path];
      if (!depNode) continue;
      if (depNode.parseError) hasParseError = true;
      for (const dep of neighbors(depGraph, path, 1)) {
        if (!paths.includes(dep)) dependencySet.add(dep);
      }
      for (const exp of depNode.exports) publicApis.add(exp);
      for (const t of depNode.dbRelations) dbTables.add(t);
      const entry = index.files[path];
      const role = classifyFileRole(path, entry);
      if (role === "testing") relatedTests.push(path);
      if (role === "frontend") relatedUi.push(path);
      lastModified = Math.max(lastModified, entry?.updatedAt ?? 0);
    }

    const webCounterpart = paths.find((p) => p.startsWith("web/")) ?? null;
    const expoCounterpart = paths.find((p) => p.startsWith("expo/")) ?? null;

    features[featureId] = {
      featureId,
      name: owner,
      owner,
      files: paths,
      dependencies: Array.from(dependencySet).slice(0, 40),
      publicApis: Array.from(publicApis).slice(0, 40),
      dbTables: Array.from(dbTables).slice(0, 20),
      relatedTests,
      relatedUi,
      webCounterpart,
      expoCounterpart,
      lastModified,
      // Honest degradation: a feature whose data couldn't be fully resolved
      // (a parse error in one of its files) is scored low-confidence and
      // stale rather than guessed — never a fabricated high score.
      confidence: hasParseError ? 0.3 : paths.length > 0 ? 0.9 : 0.1,
      stale: hasParseError,
    };
  }

  return { features, version: KG_VERSION, lastFullBuildAt: Date.now(), lastIncrementalUpdateAt: Date.now() };
}

export function getFeature(graph: ProjectKnowledgeGraph, featureId: string): FeatureNode | undefined {
  return graph.features[featureId];
}

/** Finds the FeatureNode that owns a given file path, or undefined if none matches. */
export function findFeatureFor(graph: ProjectKnowledgeGraph, filePath: string): FeatureNode | undefined {
  for (const feature of Object.values(graph.features)) {
    if (feature.files.includes(filePath)) {
      return feature;
    }
  }
  // Fall back to owner-prefix match — every file belongs to exactly one owner directory.
  return Object.values(graph.features).find((f) => filePath.includes(`/${f.owner}/`) || filePath.startsWith(`${f.owner}/`));
}

export function listStaleFeatures(graph: ProjectKnowledgeGraph): FeatureNode[] {
  return Object.values(graph.features).filter((f) => f.stale);
}

/** Compact prompt block — same informational shape as the old formatProjectBrain/formatArchitectureModel text. */
export function formatKnowledgeGraph(graph: ProjectKnowledgeGraph, maxFeatures = 20): string {
  const entries = Object.values(graph.features).slice(0, maxFeatures);
  if (entries.length === 0) return "";
  return entries
    .map((f) => {
      const parts = [`${f.name} (${f.relatedUi.length + f.relatedTests.length} files)`];
      if (f.publicApis.length > 0) parts.push(`exports: ${f.publicApis.slice(0, 6).join(", ")}`);
      if (f.dbTables.length > 0) parts.push(`tables: ${f.dbTables.join(", ")}`);
      if (f.stale) parts.push("STALE — needs re-index");
      return `- ${parts.join(" | ")}`;
    })
    .join("\n");
}

/* Storage — one graph per project, same localStorage pattern as projectIndex.ts. */
const KEY_PREFIX = "aun.knowledgeGraph.v1.";

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(key, value);
  } catch {
    // cache only — safe to skip on storage failure
  }
}

export function loadKnowledgeGraph(projectId: string): ProjectKnowledgeGraph | undefined {
  const raw = storageGet(KEY_PREFIX + projectId);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as ProjectKnowledgeGraph;
  } catch {
    return undefined;
  }
}

export function saveKnowledgeGraph(projectId: string, graph: ProjectKnowledgeGraph): void {
  storageSet(KEY_PREFIX + projectId, JSON.stringify(graph));
}
