/**
 * Phase 1 (AUN Intelligence Upgrade) — Project Brain.
 *
 * A single, additive composition point over the structural understanding
 * AUN already builds per project: the Phase 7 file index (what each file
 * is, what it exports, what it depends on, what routes it defines) and the
 * Phase 24 architecture model (which structural role — frontend/backend/
 * database/auth/state/routing/external/deployment/testing/shared — each
 * file plays), plus a lightweight framework/platform guess and a one-line
 * deployment-shape summary.
 *
 * This does NOT replace `projectIndex.ts` or `architectureModel.ts` — it
 * wraps them so every caller (chat, build engine, task agents, reviewer)
 * reads the SAME derived understanding instead of each recomputing its own
 * architecture model ad hoc. Zero added AI calls, never throws, purely a
 * read-side composition of data that already exists.
 */
import type { ProjectFile } from "@/lib/types";
import type { ProjectIndex } from "@/lib/projectIndex";
import { buildArchitectureModel, detectBoundaryFlags, formatArchitectureModel, type ArchitectureModel } from "@/lib/architectureModel";

export type ProjectPlatform = "expo-react-native" | "web-vite" | "swift-ios" | "kotlin-android" | "cloudflare-worker" | "unknown";

const PLATFORM_LABEL: Record<ProjectPlatform, string> = {
  "expo-react-native": "Expo / React Native (mobile)",
  "web-vite": "Vite + React (web)",
  "swift-ios": "Swift / Xcode (iOS)",
  "kotlin-android": "Kotlin / Gradle (Android)",
  "cloudflare-worker": "Cloudflare Worker (backend)",
  unknown: "Unrecognized project shape",
};

export interface ProjectBrain {
  projectId: string;
  index: ProjectIndex;
  architecture: ArchitectureModel;
  platform: ProjectPlatform;
  /** Files that define the build/deploy shape (app.json, package.json, project.pbxproj, build.gradle.kts, etc.) */
  deploymentFiles: string[];
  updatedAt: number;
}

/** Best-effort platform guess from the file paths present — never throws, defaults to "unknown". */
function detectPlatform(index: ProjectIndex): ProjectPlatform {
  const paths = Object.keys(index.files);
  if (paths.some((p) => /(^|\/)app\.json$/.test(p)) && paths.some((p) => /(^|\/)(babel|metro)\.config\.js$/.test(p))) return "expo-react-native";
  if (paths.some((p) => /project\.pbxproj$/.test(p))) return "swift-ios";
  if (paths.some((p) => /build\.gradle\.kts$/.test(p))) return "kotlin-android";
  if (paths.some((p) => /vite\.config\.ts$/.test(p))) return "web-vite";
  if (paths.some((p) => /wrangler\.toml$/.test(p) || /(^|\/)functions\/index\.ts$/.test(p))) return "cloudflare-worker";
  return "unknown";
}

const DEPLOY_FILE_RE = /(^|\/)(app\.json|package\.json|tsconfig\.json|project\.pbxproj|build\.gradle\.kts|wrangler\.toml|vite\.config\.ts|metro\.config\.js|babel\.config\.js)$/;

/**
 * Composes a Project Brain from an already-loaded/refreshed index. Read-only
 * — never writes storage itself (index refresh/persistence stays owned by
 * `refreshProjectIndex` at the existing call sites, so there's exactly one
 * writer and no risk of two code paths racing to persist the index).
 */
export function getProjectBrain(projectId: string, index: ProjectIndex | undefined): ProjectBrain | undefined {
  if (!index) return undefined;
  const architecture = buildArchitectureModel(index);
  const platform = detectPlatform(index);
  const deploymentFiles = Object.keys(index.files).filter((p) => DEPLOY_FILE_RE.test(p));
  return { projectId, index, architecture, platform, deploymentFiles, updatedAt: index.updatedAt };
}

/** Compact prompt block: platform + architecture map + deployment shape, for injection into any agent's context. */
export function formatProjectBrain(brain: ProjectBrain): string {
  const lines: string[] = [`Platform: ${PLATFORM_LABEL[brain.platform]}`];
  const archBlock = formatArchitectureModel(brain.architecture);
  if (archBlock) lines.push(archBlock);
  if (brain.deploymentFiles.length > 0) lines.push(`Build/deploy config: ${brain.deploymentFiles.join(", ")}`);
  return lines.join("\n");
}

/** Re-exported so callers only need one import for "did this edit cross an unmentioned sensitive boundary". */
export { detectBoundaryFlags };
