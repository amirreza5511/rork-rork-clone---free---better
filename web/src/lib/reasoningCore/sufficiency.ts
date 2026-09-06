/**
 * AUN1 Phase 3 — Context Sufficiency and Re-check Loop (web mirror).
 * Turns "do I have enough context?" into an explicit, typed, evidence-checked
 * decision with a specific corrective action per gap, bounded to a maximum
 * of 2 passes (initial + 1 re-check) — never a silent guess, never an
 * unbounded loop.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) Phase 3 (section 4) and section 27's freshness feed.
 */
import type { ProjectFile } from "../types";
import type { ProjectIndex } from "../projectIndex";
import type { UnderstandingResult } from "./types";
import type { DependencyGraph } from "./dependencyGraph";
import { neighbors } from "./dependencyGraph";

export type MissingEvidenceKind =
  | "owner_file"
  | "direct_dependency"
  | "call_site"
  | "db_schema"
  | "api_contract"
  | "config_env"
  | "related_test"
  | "web_expo_parity"
  | "memory_conflict";

export interface MissingEvidence {
  kind: MissingEvidenceKind;
  detail: string;
}

export interface MemoryConflict {
  kind: "memory_vs_code";
  detail: string;
  resolution: "prefer_code";
}

export type SufficiencyAction =
  | { type: "proceed" }
  | { type: "semantic_reclassify" }
  | { type: "expand_dependency_graph"; targets: string[] }
  | { type: "retrieve_architecture_neighbors"; targets: string[] }
  | { type: "mark_memory_stale"; keys: string[] }
  | { type: "clarify"; question: string }
  | { type: "reduce_scope"; suggestedScope: string }
  | { type: "stop"; reason: string };

export interface SufficiencyResult {
  sufficient: boolean;
  missing: MissingEvidence[];
  conflicts: MemoryConflict[];
  action: SufficiencyAction;
  /** How many sufficiency passes have run so far for this request (1 or 2). */
  passCount: number;
}

export interface MemoryEntryLike {
  key: string;
  text: string;
  touchesAreas: string[];
}

export interface SufficiencyInput {
  understanding: UnderstandingResult;
  contextFiles: ProjectFile[];
  index: ProjectIndex | undefined;
  depGraph: DependencyGraph | undefined;
  memoryEntries: MemoryEntryLike[];
  /** Present only when a matching web/expo counterpart is structurally expected. */
  requireWebExpoParity: boolean;
  passCount: number;
}

const MAX_PASSES = 2;
const MAX_TARGETS_PER_PASS = 10;

function hasOwnerFile(area: string, contextFiles: ProjectFile[]): boolean {
  const lowerArea = area.toLowerCase();
  return contextFiles.some((f) => f.path.toLowerCase().includes(lowerArea));
}

function hasDirectDependency(area: string, contextFiles: ProjectFile[], depGraph: DependencyGraph | undefined): boolean {
  if (!depGraph) return false;
  const ownerPath = contextFiles.find((f) => f.path.toLowerCase().includes(area.toLowerCase()))?.path;
  if (!ownerPath) return false;
  const near = neighbors(depGraph, ownerPath, 1);
  return near.length > 0;
}

function hasDbSchemaEvidence(contextFiles: ProjectFile[]): boolean {
  return contextFiles.some((f) => /schema|migration/i.test(f.path));
}

function hasApiContractEvidence(contextFiles: ProjectFile[]): boolean {
  return contextFiles.some((f) => f.path.startsWith("functions/"));
}

function hasConfigEnvEvidence(contextFiles: ProjectFile[]): boolean {
  return contextFiles.some((f) => /\.env|app\.json|Config\.(ts|swift|kt)/i.test(f.path)) ||
    contextFiles.some((f) => f.content.includes("VITE_") || f.content.includes("EXPO_PUBLIC_"));
}

function hasRelatedTest(area: string, contextFiles: ProjectFile[]): boolean {
  return contextFiles.some((f) => /\.(test|spec)\./i.test(f.path) && f.path.toLowerCase().includes(area.toLowerCase()));
}

function hasWebExpoCounterpart(area: string, contextFiles: ProjectFile[]): boolean {
  const hasWeb = contextFiles.some((f) => f.path.startsWith("web/") && f.path.toLowerCase().includes(area.toLowerCase()));
  const hasExpo = contextFiles.some((f) => f.path.startsWith("expo/") && f.path.toLowerCase().includes(area.toLowerCase()));
  return hasWeb && hasExpo;
}

function detectMemoryConflicts(memoryEntries: MemoryEntryLike[], contextFiles: ProjectFile[]): MemoryConflict[] {
  const conflicts: MemoryConflict[] = [];
  for (const entry of memoryEntries) {
    for (const area of entry.touchesAreas) {
      const relevantFile = contextFiles.find((f) => f.path.toLowerCase().includes(area.toLowerCase()));
      if (!relevantFile) continue;
      const claimsAbsent = /doesn'?t exist|not present|missing|hasn'?t been (added|built)/i.test(entry.text);
      if (claimsAbsent && relevantFile.content.trim().length > 0) {
        conflicts.push({
          kind: "memory_vs_code",
          detail: `Memory entry "${entry.key}" claims "${area}" doesn't exist, but ${relevantFile.path} is present in current code — code wins.`,
          resolution: "prefer_code",
        });
      }
    }
  }
  return conflicts;
}

/**
 * Deterministic, evidence-checked sufficiency assessment. Never makes a
 * model call. Chooses exactly one corrective action per the plan's fixed
 * priority order: stop > clarify > mechanical gap-filling > reduce_scope > proceed.
 */
export function checkSufficiency(input: SufficiencyInput): SufficiencyResult {
  const { understanding, contextFiles, depGraph, memoryEntries, requireWebExpoParity, passCount } = input;
  const missing: MissingEvidence[] = [];

  for (const area of understanding.likelyProjectAreas) {
    if (!hasOwnerFile(area, contextFiles)) {
      missing.push({ kind: "owner_file", detail: `No file found matching project area "${area}" in current context.` });
      continue;
    }
    if (!hasDirectDependency(area, contextFiles, depGraph)) {
      missing.push({ kind: "direct_dependency", detail: `No direct dependency/dependent files loaded for "${area}".` });
    }
  }

  if (understanding.likelyProjectAreas.length > 0 && !hasDbSchemaEvidence(contextFiles) && /db|database|schema|table/i.test(understanding.normalizedRequest)) {
    missing.push({ kind: "db_schema", detail: "Request references data/schema but no schema/migration file is in context." });
  }
  if (understanding.likelyProjectAreas.length > 0 && !hasApiContractEvidence(contextFiles) && /api|endpoint|function/i.test(understanding.normalizedRequest)) {
    missing.push({ kind: "api_contract", detail: "Request references an API/endpoint but no functions/* file is in context." });
  }
  if (!hasConfigEnvEvidence(contextFiles) && /env|config|secret|key/i.test(understanding.normalizedRequest)) {
    missing.push({ kind: "config_env", detail: "Request references configuration/env values but none found in context." });
  }
  for (const area of understanding.likelyProjectAreas) {
    if (!hasRelatedTest(area, contextFiles)) {
      missing.push({ kind: "related_test", detail: `No related test file found for "${area}".` });
    }
  }
  if (requireWebExpoParity) {
    for (const area of understanding.likelyProjectAreas) {
      if (!hasWebExpoCounterpart(area, contextFiles)) {
        missing.push({ kind: "web_expo_parity", detail: `Request affects both platforms but only one counterpart of "${area}" is loaded.` });
      }
    }
  }

  const conflicts = detectMemoryConflicts(memoryEntries, contextFiles);

  // Fixed priority: stop > clarify > mechanical gap-filling > reduce_scope > proceed.
  let action: SufficiencyAction;

  const irreconcilable = conflicts.length > 0 && passCount >= MAX_PASSES;
  if (irreconcilable) {
    action = { type: "stop", reason: `Unresolved memory-vs-code conflicts persisted after ${passCount} passes: ${conflicts.map((c) => c.detail).join("; ")}` };
  } else if (understanding.requiresClarification) {
    action = { type: "clarify", question: understanding.clarificationQuestion ?? "Could you clarify what you'd like done?" };
  } else if (missing.length === 0 && conflicts.length === 0) {
    action = { type: "proceed" };
  } else if (passCount >= MAX_PASSES) {
    // Ran out of passes without resolving — escalate rather than loop again.
    if (conflicts.length > 0) {
      action = { type: "mark_memory_stale", keys: [] };
    } else {
      action = missing.length > 5
        ? { type: "reduce_scope", suggestedScope: `Focus on ${understanding.likelyProjectAreas.slice(0, 1).join(", ") || "the core area"} first; ${missing.length} evidence gaps remain.` }
        : { type: "clarify", question: `I'm missing some context (${missing.map((m) => m.kind).join(", ")}) — could you point me to the relevant files or confirm the scope?` };
    }
  } else if (conflicts.length > 0) {
    action = { type: "mark_memory_stale", keys: conflicts.map((_, i) => `conflict_${i}`) };
  } else {
    const depTargets = missing.filter((m) => m.kind === "owner_file" || m.kind === "direct_dependency").map((m) => m.detail).slice(0, MAX_TARGETS_PER_PASS);
    const archTargets = missing.filter((m) => m.kind === "db_schema" || m.kind === "api_contract" || m.kind === "web_expo_parity" || m.kind === "config_env" || m.kind === "related_test").map((m) => m.detail).slice(0, MAX_TARGETS_PER_PASS);
    if (depTargets.length > 0) {
      action = { type: "expand_dependency_graph", targets: depTargets };
    } else if (archTargets.length > 0) {
      action = { type: "retrieve_architecture_neighbors", targets: archTargets };
    } else {
      action = { type: "proceed" };
    }
  }

  return {
    sufficient: missing.length === 0 && conflicts.length === 0,
    missing,
    conflicts,
    action,
    passCount,
  };
}
