/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Sections 33 & 34 — Cloud Tool
 * Intelligence and Deployment Tool Intelligence. Web mirror of
 * expo/lib/cloudDeploymentToolIntelligence.ts — identical logic. See that
 * file's header for the full honest scope note.
 */

const CLOUD_SIGNATURES = ["vercel", "cloudflare", "supabase", "railway", "fly.io", "flyio", "aws", "netlify", "render"];
const DEPLOYMENT_SIGNATURES = ["deploy", "publish", "release", "rollout", "rollback", "build_status"];

export type CloudDeploymentClassification = "cloud" | "deployment" | "none";

/** Conservative substring match against a known signature list — false negatives are safe (falls through to "none"), false positives are the acceptable cost of not missing a real one. */
export function classifyCloudOrDeploymentCall(serverName: string, toolName: string): CloudDeploymentClassification {
  const haystack = `${serverName} ${toolName}`.toLowerCase();
  if (CLOUD_SIGNATURES.some((sig) => haystack.includes(sig))) return "cloud";
  if (DEPLOYMENT_SIGNATURES.some((sig) => haystack.includes(sig))) return "deployment";
  return "none";
}

export function formatCloudDeploymentNote(classification: CloudDeploymentClassification, serverName: string, toolName: string): string | null {
  if (classification === "none") return null;
  const label = classification === "cloud" ? "cloud/hosting-provider" : "deployment";
  return `[${label} tool call: ${serverName}.${toolName} — treat any environment/secret values it returns as sensitive]`;
}
