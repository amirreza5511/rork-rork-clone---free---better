/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Sections 33 & 34 — Cloud Tool
 * Intelligence and Deployment Tool Intelligence.
 *
 * Honest scope note: full provider-specific intelligence (Vercel/Cloudflare/
 * Supabase/Railway/Fly.io config awareness, real deployment rollback/
 * verification) is Phase 8's dedicated, not-yet-started concern — this
 * module does NOT duplicate or preempt that. What it closes for THIS phase,
 * honestly: recognizing when a connected MCP tool call is cloud- or
 * deployment-SHAPED (by server/tool name), the same conservative
 * classify-and-tag pattern already used for Section 27 (`toolResearch.ts`),
 * so a cloud/deployment-related call carries an honest provenance note
 * through the real tool runtime instead of being indistinguishable from any
 * other generic MCP call.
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
