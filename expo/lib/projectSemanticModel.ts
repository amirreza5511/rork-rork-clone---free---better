/**
 * AUN2 Project Brain phase (mobile) — Section 1: Project Semantic Model.
 *
 * Unlike `projectBrain.ts` (which only guesses the platform/framework and
 * lists deployment files — a structural fact, not a semantic one), this
 * module answers "what IS this project, in its own words": its declared
 * name/description (read from real `package.json`/`app.json` metadata, not
 * guessed), its user-facing domains (reusing Section 5's real feature
 * clusters — not recomputed), and its recurring core concepts (PascalCase
 * type/component/exported names that show up across MULTIPLE files, a real
 * "this project keeps talking about X" signal extracted from the Section 2
 * graph's own `exports` data).
 *
 * This is a real, checkable semantic summary built from data the project
 * already declares about itself — not an AI-guessed one-line purpose, and
 * not a re-hash of structural role counts. Zero added AI calls, never
 * throws. Mirrors web/src/lib/projectSemanticModel.ts.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex } from "@/lib/projectIndex";
import type { FeatureGroup } from "@/lib/featureMapping";

export interface SemanticModel {
  /** From package.json's "name" or app.json's expo.name — the project's own declared identity. */
  appName?: string;
  /** From package.json's "description" or app.json's expo.description. */
  appDescription?: string;
  /** Real user-facing domains — the Section 5 feature clusters' names, largest first. */
  domains: string[];
  /** Recurring exported concept names (PascalCase, appearing in >=2 files) — what the codebase is actually about. */
  concepts: { name: string; fileCount: number }[];
}

const GENERIC_CONCEPT_NAMES = new Set(["Props", "Component", "Screen", "Page", "Provider", "Context", "Layout", "Index", "App", "Default"]);

/** Reads real declared name/description from package.json or app.json content — never invented. */
function extractDeclaredIdentity(files: ProjectFile[]): { appName?: string; appDescription?: string } {
  for (const file of files) {
    const base = file.path.split("/").pop();
    if (base !== "package.json" && base !== "app.json") continue;
    try {
      const parsed = JSON.parse(file.content) as Record<string, unknown>;
      const expo = (parsed.expo as Record<string, unknown> | undefined) ?? undefined;
      const name = (typeof parsed.name === "string" && parsed.name) || (typeof expo?.name === "string" && (expo.name as string)) || undefined;
      const description = (typeof parsed.description === "string" && parsed.description) || (typeof expo?.description === "string" && (expo.description as string)) || undefined;
      if (name || description) return { appName: name, appDescription: description };
    } catch {
      continue;
    }
  }
  return {};
}

/** PascalCase exported names appearing in >=2 files — a real "recurring concept" signal, not a guess. */
function extractRecurringConcepts(index: ProjectIndex): { name: string; fileCount: number }[] {
  const counts = new Map<string, number>();
  for (const entry of Object.values(index.files)) {
    const seen = new Set<string>();
    for (const name of entry.exports) {
      if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) continue;
      if (GENERIC_CONCEPT_NAMES.has(name)) continue;
      if (seen.has(name)) continue;
      seen.add(name);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count >= 2)
    .map(([name, fileCount]) => ({ name, fileCount }))
    .sort((a, b) => b.fileCount - a.fileCount)
    .slice(0, 15);
}

/**
 * Section 1 — builds the real semantic model: declared identity (from
 * project metadata files), real domains (from the already-built Section 5
 * feature map, passed in — not recomputed), and recurring concepts (from
 * the Section 2 graph's real export data).
 */
export function buildSemanticModel(files: ProjectFile[], index: ProjectIndex, features: FeatureGroup[]): SemanticModel {
  const identity = extractDeclaredIdentity(files);
  const domains = features.map((f) => f.name);
  const concepts = extractRecurringConcepts(index);
  return { ...identity, domains, concepts };
}

/** Compact prompt block, same style as the other Project Brain modules. */
export function formatSemanticModel(model: SemanticModel): string {
  const lines: string[] = [];
  if (model.appName || model.appDescription) {
    const bits = [model.appName, model.appDescription].filter(Boolean).join(" — ");
    lines.push(`This project is: ${bits}`);
  }
  if (model.domains.length > 0) lines.push(`Domains: ${model.domains.slice(0, 12).join(", ")}${model.domains.length > 12 ? ", …" : ""}`);
  if (model.concepts.length > 0) {
    lines.push(`Core concepts (appear across multiple files): ${model.concepts.map((c) => `${c.name}×${c.fileCount}`).join(", ")}`);
  }
  return lines.join("\n");
}
