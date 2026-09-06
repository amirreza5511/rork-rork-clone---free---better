/**
 * Phase 8, Sections 2/13/14 — Environment Intelligence, Environment Variable
 * Management, Secret Management.
 *
 * Real, bounded static analysis over the project's own source text — no live
 * environment introspection exists in this sandbox beyond what's already
 * exposed via `process.env`/`import.meta.env` at build time. This module
 * reasons about how env vars/secrets are DECLARED and USED in source, not a
 * live secrets-manager integration (that's out of scope for this environment).
 */
import type { ProjectFile } from "./buildProjects";

export interface EnvVarUsage {
  name: string;
  files: string[];
  isPublic: boolean; // EXPO_PUBLIC_ / VITE_ / RORK_PUBLIC_ prefixed
}

const ENV_VAR_RE = /\b(?:process\.env\.|import\.meta\.env\.)([A-Z0-9_]+)/g;

/** Section 2/13 — real scan of every env var referenced in source, and whether it's client-exposed. */
export function scanEnvVarUsage(files: ProjectFile[]): EnvVarUsage[] {
  const byName = new Map<string, Set<string>>();
  for (const f of files) {
    ENV_VAR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ENV_VAR_RE.exec(f.content)) !== null) {
      const name = m[1];
      if (!byName.has(name)) byName.set(name, new Set());
      byName.get(name)!.add(f.path);
    }
  }
  return Array.from(byName.entries()).map(([name, files]) => ({
    name,
    files: Array.from(files),
    isPublic: /^(EXPO_PUBLIC_|VITE_|RORK_PUBLIC_)/.test(name),
  }));
}

export interface SecretExposureFinding {
  path: string;
  detail: string;
}

const SECRET_SHAPE_RE = /(sk_live_|sk_test_|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;

/**
 * Section 14 — Secret Management: flags two real, checkable risks —
 * (a) a secret-SHAPED literal hardcoded directly in source (not read from
 * env at all), and (b) a NON-public env var (no EXPO_PUBLIC_/VITE_ prefix)
 * referenced from a file that looks client-bundled, which would leak a
 * server-only secret into the client bundle. Heuristic, never a live scan
 * of an actual secrets vault.
 */
export function detectSecretExposure(files: ProjectFile[]): SecretExposureFinding[] {
  const findings: SecretExposureFinding[] = [];
  const usage = scanEnvVarUsage(files);
  for (const f of files) {
    if (SECRET_SHAPE_RE.test(f.content)) {
      findings.push({ path: f.path, detail: "Contains a secret-shaped literal (API key/private key pattern) hardcoded directly in source instead of an environment variable." });
    }
  }
  for (const u of usage) {
    if (!u.isPublic) {
      const clientFiles = u.files.filter((p) => /\.(tsx|jsx)$/.test(p) || /\/(app|src\/pages|src\/components)\//.test(p));
      if (clientFiles.length > 0) {
        findings.push({ path: clientFiles[0], detail: `Non-public env var "${u.name}" is referenced from a client-rendered file — it will not be defined in the client bundle (or, if it were prefixed public, would leak). Move server-only secrets behind a backend call.` });
      }
    }
  }
  return findings.slice(0, 25);
}

export function formatEnvironmentReport(usage: EnvVarUsage[], secretFindings: SecretExposureFinding[]): string {
  if (usage.length === 0 && secretFindings.length === 0) return "";
  const lines: string[] = ["Environment & Secret Intelligence (static analysis, not a live secrets scan):"];
  for (const u of usage.slice(0, 10)) lines.push(`- ${u.name} (${u.isPublic ? "public/client-exposed" : "server-only"}) used in ${u.files.length} file(s)`);
  for (const s of secretFindings.slice(0, 10)) lines.push(`- RISK: ${s.path} — ${s.detail}`);
  return lines.join("\n");
}
