/**
 * Phase 8, Sections 5-9 — Vercel/Cloudflare/Supabase/Railway/Fly.io Intelligence.
 *
 * Honest scope note: this is bounded, real static-analysis config-file
 * detection — recognizing that a project is SHAPED for a given provider by
 * its own real config files/dependencies — not a live API integration with
 * any of these providers (no such integration exists in this environment).
 * Same conservative "detect and tag" pattern already used across this
 * project (Phase 3's cloudDeploymentToolIntelligence.ts, toolResearch.ts).
 */
import type { ProjectFile } from "./buildProjects";

export type DeploymentProvider = "vercel" | "cloudflare" | "supabase" | "railway" | "fly.io";

export interface ProviderDetection {
  provider: DeploymentProvider;
  evidence: string[];
}

const PROVIDER_SIGNATURES: { provider: DeploymentProvider; filePatterns: RegExp[]; contentPatterns: RegExp[] }[] = [
  { provider: "vercel", filePatterns: [/(^|\/)vercel\.json$/], contentPatterns: [/"vercel"/, /VERCEL_/] },
  { provider: "cloudflare", filePatterns: [/(^|\/)wrangler\.(toml|json)$/], contentPatterns: [/wrangler/, /CLOUDFLARE_/] },
  { provider: "supabase", filePatterns: [/(^|\/)supabase\/config\.toml$/], contentPatterns: [/@supabase\/supabase-js/, /SUPABASE_/] },
  { provider: "railway", filePatterns: [/(^|\/)railway\.(json|toml)$/], contentPatterns: [/RAILWAY_/] },
  { provider: "fly.io", filePatterns: [/(^|\/)fly\.toml$/], contentPatterns: [/FLY_APP_NAME/] },
];

/**
 * Section 5-9 — real, bounded detection of which hosting providers this
 * project is actually configured for, from its own real files. A project
 * can be detected as targeting more than one provider (e.g. Supabase for
 * backend + Vercel for frontend hosting) — both are real, valid findings.
 */
export function detectDeploymentProviders(files: ProjectFile[]): ProviderDetection[] {
  const results: ProviderDetection[] = [];
  for (const sig of PROVIDER_SIGNATURES) {
    const evidence: string[] = [];
    for (const f of files) {
      if (sig.filePatterns.some((re) => re.test(f.path))) evidence.push(`config file: ${f.path}`);
      else if (sig.contentPatterns.some((re) => re.test(f.content))) evidence.push(`referenced in: ${f.path}`);
    }
    if (evidence.length > 0) results.push({ provider: sig.provider, evidence: evidence.slice(0, 5) });
  }
  return results;
}

export function formatProviderDetections(detections: ProviderDetection[]): string {
  if (detections.length === 0) return "";
  const lines = ["Deployment provider intelligence (static config detection, not a live API integration):"];
  for (const d of detections) lines.push(`- ${d.provider}: ${d.evidence.join("; ")}`);
  return lines.join("\n");
}
