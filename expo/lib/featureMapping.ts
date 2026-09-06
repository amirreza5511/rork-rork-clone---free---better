/**
 * AUN2 Project Brain phase — Section 5: Feature Mapping.
 *
 * Groups files into user-facing "features" instead of only structural roles
 * (architectureModel.ts). Heuristic, built on the Phase 7 index: files are
 * clustered by their top-level route/screen segment (e.g. everything under
 * app/settings/ or referencing "settings" in purpose/exports is one feature),
 * with the architecture role attached per file so a feature's shape (has UI?
 * has backend? has state?) is visible at a glance. Zero added AI calls, never
 * throws. Mirrors web/src/lib/featureMapping.ts.
 */
import type { ProjectIndex, FileIndexEntry } from "@/lib/projectIndex";
import { classifyFileRole, type ArchitectureRole } from "@/lib/architectureModel";

export interface FeatureGroup {
  name: string;
  files: string[];
  roles: Partial<Record<ArchitectureRole, number>>;
}

const GENERIC_SEGMENTS = new Set(["app", "src", "lib", "components", "screens", "pages", "index", "_layout", "assets", "constants", "utils", "hooks"]);

/** Best-effort feature name for one file: first non-generic path segment, else its own basename. */
function guessFeatureName(path: string): string {
  const segments = path.split("/").filter(Boolean);
  for (const seg of segments) {
    const clean = seg.replace(/\.(tsx?|jsx?|css)$/, "").replace(/[\[\]]/g, "");
    if (clean && !GENERIC_SEGMENTS.has(clean.toLowerCase()) && clean.toLowerCase() !== "_layout") {
      return clean;
    }
  }
  const base = segments[segments.length - 1] ?? path;
  return base.replace(/\.(tsx?|jsx?|css)$/, "");
}

/**
 * Groups the project's files into feature clusters. Not a semantic
 * understanding of "what the feature does" — a structural grouping by
 * folder/name convention, which is the real, checkable signal the index
 * has available (no AI call to interpret intent).
 */
export function buildFeatureMap(index: ProjectIndex): FeatureGroup[] {
  const groups = new Map<string, FeatureGroup>();
  for (const entry of Object.values(index.files) as FileIndexEntry[]) {
    const name = guessFeatureName(entry.path);
    if (!groups.has(name)) groups.set(name, { name, files: [], roles: {} });
    const group = groups.get(name)!;
    group.files.push(entry.path);
    const role = classifyFileRole(entry.path, entry);
    group.roles[role] = (group.roles[role] ?? 0) + 1;
  }
  // Only report groups with >=2 files as real "features" — a single stray
  // file grouped alone is noise, not a feature worth naming.
  return Array.from(groups.values())
    .filter((g) => g.files.length >= 2)
    .sort((a, b) => b.files.length - a.files.length)
    .slice(0, 20);
}

/** Compact prompt block, same style as formatArchitectureModel. */
export function formatFeatureMap(groups: FeatureGroup[]): string {
  if (groups.length === 0) return "";
  return groups
    .map((g) => {
      const roleBits = Object.entries(g.roles)
        .map(([role, count]) => `${role}×${count}`)
        .join(", ");
      return `- "${g.name}" (${g.files.length} files: ${roleBits}): ${g.files.slice(0, 6).join(", ")}${g.files.length > 6 ? ", …" : ""}`;
    })
    .join("\n");
}
