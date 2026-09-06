/**
 * AUN1 Section 24 — World Model (external systems and services graph), web mirror.
 * Models the external systems a project depends on (frameworks, backend
 * platforms, payment/auth providers, hosting, version control, agent
 * protocols) so blast-radius reasoning is possible when an external
 * dependency changes. Built deterministically from package manifests and
 * known SDK import patterns — never guessed.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 24.
 */
import type { ProjectFile } from "../types";
import type { DependencyGraph } from "./dependencyGraph";
import { neighbors } from "./dependencyGraph";
import type { ProjectKnowledgeGraph } from "./knowledgeGraph";
import { findFeatureFor } from "./knowledgeGraph";

export type ExternalSystemKind =
  | "framework"
  | "backend_platform"
  | "payment_provider"
  | "hosting"
  | "version_control"
  | "agent_protocol"
  | "auth_provider"
  | "other_service";

export interface ExternalSystemNode {
  id: string;
  kind: ExternalSystemKind;
  name: string;
  usedByFeatureIds: string[];
  usedByFilePaths: string[];
  versionOrPlanNote: string | null;
  lastVerifiedAt: number;
  confidence: number;
}

export interface WorldModel {
  systems: Record<string, ExternalSystemNode>;
  version: number;
  updatedAt: number;
}

const WORLD_MODEL_VERSION = 1;

/** Known SDK/package name -> (id, kind, display name). Order matters: more specific patterns first. */
const KNOWN_SYSTEMS: Array<{ pattern: RegExp; id: string; kind: ExternalSystemKind; name: string }> = [
  { pattern: /^react(-dom)?$/, id: "react", kind: "framework", name: "React" },
  { pattern: /^vite$/, id: "vite", kind: "framework", name: "Vite" },
  { pattern: /^react-router-dom$/, id: "react-router", kind: "framework", name: "React Router" },
  { pattern: /^@supabase\//, id: "supabase", kind: "backend_platform", name: "Supabase" },
  { pattern: /^stripe$/, id: "stripe", kind: "payment_provider", name: "Stripe" },
  { pattern: /^wrangler$/, id: "cloudflare-workers", kind: "hosting", name: "Cloudflare Workers" },
  { pattern: /^@rork-ai\//, id: "rork-toolkit", kind: "agent_protocol", name: "Rork Toolkit" },
  { pattern: /^@tanstack\/react-query$/, id: "react-query", kind: "framework", name: "TanStack Query" },
];

function classifyDependency(name: string): { id: string; kind: ExternalSystemKind; name: string } | undefined {
  for (const entry of KNOWN_SYSTEMS) {
    if (entry.pattern.test(name)) return entry;
  }
  return undefined;
}

function parsePackageJsonDeps(content: string): string[] {
  try {
    const parsed = JSON.parse(content) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    return [...Object.keys(parsed.dependencies ?? {}), ...Object.keys(parsed.devDependencies ?? {})];
  } catch {
    return [];
  }
}

function importsSystem(content: string, pattern: RegExp): boolean {
  const importRe = /from\s+["']([^"']+)["']|require\(["']([^"']+)["']\)/g;
  let m: RegExpExecArray | null;
  while ((m = importRe.exec(content))) {
    const spec = m[1] || m[2];
    if (spec && pattern.test(spec)) return true;
  }
  return false;
}

/**
 * Deterministically builds the WorldModel from package manifests (dependency
 * names) plus known SDK import patterns in source files. Every detected
 * usage's `usedByFeatureIds`/`usedByFilePaths` are resolved through the
 * already-built DependencyGraph/KnowledgeGraph — no duplicated file scanning.
 */
export function buildWorldModel(files: ProjectFile[], depGraph: DependencyGraph, knowledgeGraph: ProjectKnowledgeGraph): WorldModel {
  const systems: Record<string, ExternalSystemNode> = {};
  const now = Date.now();

  const ensureSystem = (id: string, kind: ExternalSystemKind, name: string): ExternalSystemNode => {
    if (!systems[id]) {
      systems[id] = { id, kind, name, usedByFeatureIds: [], usedByFilePaths: [], versionOrPlanNote: null, lastVerifiedAt: now, confidence: 0.9 };
    }
    return systems[id];
  };

  const recordUsage = (system: ExternalSystemNode, filePath: string) => {
    if (!system.usedByFilePaths.includes(filePath)) system.usedByFilePaths.push(filePath);
    const feature = findFeatureFor(knowledgeGraph, filePath);
    if (feature && !system.usedByFeatureIds.includes(feature.featureId)) system.usedByFeatureIds.push(feature.featureId);
  };

  // Pass 1: package manifests declare dependencies (authoritative, version-aware).
  for (const file of files) {
    if (!/package\.json$/.test(file.path)) continue;
    for (const depName of parsePackageJsonDeps(file.content)) {
      const known = classifyDependency(depName);
      if (known) {
        const system = ensureSystem(known.id, known.kind, known.name);
        if (!system.usedByFilePaths.includes(file.path)) system.usedByFilePaths.push(file.path);
      } else {
        // Unrecognized dependency: recorded honestly as low-confidence "other_service", never silently ignored.
        const id = `other_${depName.replace(/[^a-zA-Z0-9]/g, "_")}`;
        if (!systems[id]) {
          systems[id] = { id, kind: "other_service", name: depName, usedByFeatureIds: [], usedByFilePaths: [file.path], versionOrPlanNote: null, lastVerifiedAt: now, confidence: 0.2 };
        }
      }
    }
  }

  // Pass 2: known SDK import usage in real source files -> resolve feature ownership via the graphs.
  for (const file of files) {
    if (/package\.json$/.test(file.path)) continue;
    for (const known of KNOWN_SYSTEMS) {
      if (importsSystem(file.content, known.pattern)) {
        const system = ensureSystem(known.id, known.kind, known.name);
        recordUsage(system, file.path);
      }
    }
  }

  // Pass 3: expand usedByFilePaths to depth-1 dependents via the DependencyGraph, so blast-radius includes callers too.
  for (const system of Object.values(systems)) {
    const expanded = new Set(system.usedByFilePaths);
    for (const path of system.usedByFilePaths) {
      for (const dep of neighbors(depGraph, path, 1)) expanded.add(dep);
    }
    system.usedByFilePaths = Array.from(expanded);
    for (const path of system.usedByFilePaths) {
      const feature = findFeatureFor(knowledgeGraph, path);
      if (feature && !system.usedByFeatureIds.includes(feature.featureId)) system.usedByFeatureIds.push(feature.featureId);
    }
  }

  return { systems, version: WORLD_MODEL_VERSION, updatedAt: now };
}

export interface ExternalChangeImpact {
  systemId: string;
  affectedFeatureIds: string[];
  affectedFilePaths: string[];
}

/** Every FeatureNode/file that would be affected if `systemId` changes, walking usedByFeatureIds/usedByFilePaths. */
export function impactOfExternalChange(model: WorldModel, systemId: string): ExternalChangeImpact {
  const system = model.systems[systemId];
  if (!system) return { systemId, affectedFeatureIds: [], affectedFilePaths: [] };
  return { systemId, affectedFeatureIds: [...system.usedByFeatureIds], affectedFilePaths: [...system.usedByFilePaths] };
}

/*
 * Production wiring (Section 24 closure pass): a persisted, per-project
 * WorldModel store (same localStorage pattern as knowledgeGraph.ts), so
 * buildWorldModel's real detected external systems survive across
 * requests/reloads and are actually queryable by impactOfExternalChange.
 */
const WORLD_MODEL_KEY_PREFIX = "aun.worldModel.v1.";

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

export function loadWorldModel(projectId: string): WorldModel | undefined {
  const raw = storageGet(WORLD_MODEL_KEY_PREFIX + projectId);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as WorldModel;
  } catch {
    return undefined;
  }
}

export function saveWorldModel(projectId: string, model: WorldModel): void {
  storageSet(WORLD_MODEL_KEY_PREFIX + projectId, JSON.stringify(model));
}
