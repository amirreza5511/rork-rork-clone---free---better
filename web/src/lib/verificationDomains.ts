/**
 * AUN2 Phase 7 (Verification & Self-Healing Platform), Sections 7-12 —
 * UI, API, Database, Performance, Security, and Accessibility Verification.
 * Web mirror of expo/lib/verificationDomains.ts — identical logic, same
 * honest bounded-static-analysis scope stated there.
 */
import type { ProjectFile } from "@/lib/types";
import { buildUiModel } from "@/lib/uiIntelligence";
import { buildApiModel } from "@/lib/apiIntelligence";
import { buildDatabaseModel } from "@/lib/databaseIntelligence";

export type DomainStatus = "passed" | "failed" | "unverified";

export interface DomainVerdict {
  domain: "ui" | "api" | "database" | "performance" | "security" | "accessibility";
  status: DomainStatus;
  confidence: number;
  evidence: string[];
  source: string;
  recovery: string[];
}

function verdict(
  domain: DomainVerdict["domain"],
  status: DomainStatus,
  confidence: number,
  evidence: string[],
  source: string,
  recovery: string[] = [],
): DomainVerdict {
  return { domain, status, confidence, evidence, source, recovery };
}

export function verifyUiDomain(files: ProjectFile[]): DomainVerdict {
  const model = buildUiModel(files);
  if (model.components.length === 0) {
    return verdict("ui", "unverified", 0, [], "uiIntelligence.buildUiModel", []);
  }
  const paths = files.map((f) => f.path);
  const brokenEdges = model.navEdges.filter((e) => {
    const target = e.to.replace(/^\//, "").split("?")[0];
    if (!target) return false;
    return !paths.some((p) => p.includes(target) || p.includes(`${target}.tsx`) || p.includes(`${target}/index.tsx`));
  });
  if (brokenEdges.length > 0) {
    return verdict(
      "ui",
      "failed",
      0.7,
      brokenEdges.slice(0, 5).map((e) => `${e.from} navigates to "${e.to}" — no matching file found`),
      "uiIntelligence.buildUiModel",
      ["Add the missing screen/route", "Fix the navigation target string to match an existing file"],
    );
  }
  return verdict("ui", "passed", 0.6, [`${model.components.length} component(s), ${model.navEdges.length} nav edge(s), all resolve to real files`], "uiIntelligence.buildUiModel");
}

export function verifyApiDomain(files: ProjectFile[]): DomainVerdict {
  const model = buildApiModel(files);
  if (model.endpoints.length === 0) {
    return verdict("api", "unverified", 0, [], "apiIntelligence.buildApiModel", []);
  }
  const orphaned = model.endpoints.filter((e) => e.definedIn.length === 0 && e.calledFrom.length > 0 && e.path.startsWith("/"));
  if (orphaned.length > 0) {
    return verdict(
      "api",
      "failed",
      0.5,
      orphaned.slice(0, 5).map((e) => `${e.method} ${e.path} is called but has no local handler and is not an absolute external URL`),
      "apiIntelligence.buildApiModel",
      ["Confirm this endpoint is genuinely an external/backend API, or add the missing local route handler"],
    );
  }
  return verdict("api", "passed", 0.5, [`${model.endpoints.length} endpoint(s) reconciled — every relative call has a local handler or is a known external call`], "apiIntelligence.buildApiModel");
}

export function verifyDatabaseDomain(files: ProjectFile[]): DomainVerdict {
  const model = buildDatabaseModel(files);
  if (model.tables.length === 0) {
    return verdict("database", "unverified", 0, [], "databaseIntelligence.buildDatabaseModel", []);
  }
  const schemaless = model.tables.filter((t) => t.definedIn.length === 0 && t.usedIn.length > 0);
  if (schemaless.length > 0) {
    return verdict(
      "database",
      "failed",
      0.4,
      schemaless.slice(0, 5).map((t) => `table "${t.name}" is used in code but its schema is not found in this project's files`),
      "databaseIntelligence.buildDatabaseModel",
      ["Confirm the table genuinely exists in the external database (e.g. Supabase dashboard)", "Add the missing schema/migration file to this project"],
    );
  }
  return verdict("database", "passed", 0.5, [`${model.tables.length} table(s) referenced, every one has a schema found in this project`], "databaseIntelligence.buildDatabaseModel");
}

const HEAVY_LOOP_RE = /for\s*\([^)]*\)\s*\{[^}]*for\s*\([^)]*\)\s*\{/g;
const UNBOUNDED_MAP_RE = /\.map\s*\([^)]*\)\s*\.map\s*\([^)]*\)\s*\.map\s*\(/g;
const NO_KEY_LIST_RE = /\.map\s*\(\s*\([^)]*\)\s*=>\s*(?!.*\bkey=)[^;]{0,80}<[A-Z]/g;

export function verifyPerformanceDomain(files: ProjectFile[]): DomainVerdict {
  const findings: string[] = [];
  for (const f of files) {
    if (!/\.(tsx|jsx|ts)$/.test(f.path)) continue;
    if (HEAVY_LOOP_RE.test(f.content)) findings.push(`${f.path} — nested for-loop found, may be an O(n^2) hot path`);
    if (UNBOUNDED_MAP_RE.test(f.content)) findings.push(`${f.path} — three or more chained .map() calls, consider combining into one pass`);
  }
  if (files.length === 0) return verdict("performance", "unverified", 0, [], "verificationDomains.verifyPerformanceDomain", []);
  if (findings.length > 0) {
    return verdict("performance", "failed", 0.35, findings.slice(0, 5), "verificationDomains.verifyPerformanceDomain", [
      "Profile the flagged file before optimizing — this is a heuristic hint, not a measured bottleneck",
      "Memoize expensive derived data / avoid chained maps on large lists",
    ]);
  }
  return verdict("performance", "passed", 0.35, ["no known nested-loop/chained-map anti-patterns found in scanned files"], "verificationDomains.verifyPerformanceDomain");
}

const HARDCODED_SECRET_RE = /(?:api[_-]?key|secret|token|password)\s*[:=]\s*["'`][A-Za-z0-9_\-.]{12,}["'`]/gi;
const EVAL_RE = /\beval\s*\(|\bnew\s+Function\s*\(/g;

export function verifySecurityDomain(files: ProjectFile[]): DomainVerdict {
  const findings: string[] = [];
  for (const f of files) {
    if (HARDCODED_SECRET_RE.test(f.content)) findings.push(`${f.path} — a hardcoded secret-shaped literal was found; use an environment variable instead`);
    if (EVAL_RE.test(f.content)) findings.push(`${f.path} — eval()/new Function() found; this can execute arbitrary code`);
  }
  if (files.length === 0) return verdict("security", "unverified", 0, [], "verificationDomains.verifySecurityDomain", []);
  if (findings.length > 0) {
    return verdict("security", "failed", 0.6, findings.slice(0, 5), "verificationDomains.verifySecurityDomain", [
      "Move the secret to an environment variable (VITE_ prefix for client code)",
      "Remove eval()/new Function() and use a safe explicit code path instead",
    ]);
  }
  return verdict("security", "passed", 0.55, ["no hardcoded secret-shaped literals or eval()/new Function() found in scanned files"], "verificationDomains.verifySecurityDomain");
}

const BUTTON_NO_LABEL_RE = /<button\b(?![^>]*\baria-label=)(?![^>]*>[^<]*[A-Za-z])[^>]*>/g;
const IMG_NO_ALT_RE = /<img\b(?![^>]*\balt=)[^>]*\/?>/g;

export function verifyAccessibilityDomain(files: ProjectFile[]): DomainVerdict {
  const findings: string[] = [];
  for (const f of files) {
    if (!/\.(tsx|jsx)$/.test(f.path)) continue;
    if (BUTTON_NO_LABEL_RE.test(f.content)) findings.push(`${f.path} — a <button> with no text content has no aria-label`);
    if (IMG_NO_ALT_RE.test(f.content)) findings.push(`${f.path} — an <img> has no alt attribute for screen readers`);
  }
  if (files.length === 0) return verdict("accessibility", "unverified", 0, [], "verificationDomains.verifyAccessibilityDomain", []);
  if (findings.length > 0) {
    return verdict("accessibility", "failed", 0.4, findings.slice(0, 5), "verificationDomains.verifyAccessibilityDomain", [
      "Add aria-label to icon-only buttons and alt text to images for screen-reader users",
    ]);
  }
  return verdict("accessibility", "passed", 0.4, ["no missing alt/aria-label found on scanned button/img elements"], "verificationDomains.verifyAccessibilityDomain");
}

export function verifyAllDomains(files: ProjectFile[]): DomainVerdict[] {
  return [
    verifyUiDomain(files),
    verifyApiDomain(files),
    verifyDatabaseDomain(files),
    verifyPerformanceDomain(files),
    verifySecurityDomain(files),
    verifyAccessibilityDomain(files),
  ];
}

export function formatDomainVerdicts(verdicts: DomainVerdict[]): string {
  const withIssues = verdicts.filter((v) => v.status === "failed");
  if (withIssues.length === 0) {
    const checked = verdicts.filter((v) => v.status !== "unverified");
    if (checked.length === 0) return "";
    return `Domain checks: ${checked.map((v) => `${v.domain} ✅`).join(", ")}`;
  }
  const lines = withIssues.map((v) => {
    const ev = v.evidence.slice(0, 2).join("; ");
    const rec = v.recovery.length > 0 ? ` (try: ${v.recovery[0]})` : "";
    return `- [${v.domain}] confidence ${Math.round(v.confidence * 100)}% — ${ev}${rec}`;
  });
  return `Domain checks found ${withIssues.length} issue area(s):\n${lines.join("\n")}`;
}
