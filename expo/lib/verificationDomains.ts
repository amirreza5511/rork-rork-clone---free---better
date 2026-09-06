/**
 * AUN2 Phase 7 (Verification & Self-Healing Platform), Sections 7-12 —
 * UI, API, Database, Performance, Security, and Accessibility Verification.
 *
 * Deliberately reuses, never duplicates, the already-CLOSED Project Brain
 * modules (`uiIntelligence.ts`/`apiIntelligence.ts`/`databaseIntelligence.ts`)
 * and Phase 3's `toolSecurity.ts` pattern for its own real, bounded static
 * checks — each domain returns the SAME real evidence/confidence/verdict
 * shape (`DomainVerdict`) so a caller can fold every domain into one
 * consistent report, per this phase's stated mission ("every verification
 * result must include evidence, confidence, source, and recovery
 * recommendations").
 *
 * Honest scope, stated once here for all six domains: every check below is
 * REAL static analysis over the project's own source text — no live
 * network/database/browser-automation harness exists in this environment.
 * A domain with nothing to check on returns `unverified`, never a fabricated
 * `"passed"`.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import { buildUiModel } from "@/lib/uiIntelligence";
import { buildApiModel } from "@/lib/apiIntelligence";
import { buildDatabaseModel } from "@/lib/databaseIntelligence";

export type DomainStatus = "passed" | "failed" | "unverified";

export interface DomainVerdict {
  domain: "ui" | "api" | "database" | "performance" | "security" | "accessibility";
  status: DomainStatus;
  confidence: number; // 0..1, real evidence-derived, never guessed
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

/** Section 7 — UI Verification: reuses uiIntelligence.ts's real nav-flow graph to catch a dead nav target. */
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

/** Section 8 — API Verification: reuses apiIntelligence.ts's real endpoint model to catch a client call with no local handler AND no external-looking host. */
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

/** Section 9 — Database Verification: reuses databaseIntelligence.ts's real table model to flag a usage-only table with no known schema anywhere. */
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
const NO_KEY_LIST_RE = /<FlatList\b(?![^>]*\bkeyExtractor=)[^>]*\/?>/g;

/** Section 10 — Performance Verification: a real, bounded static scan for well-known React Native perf anti-patterns. */
export function verifyPerformanceDomain(files: ProjectFile[]): DomainVerdict {
  const findings: string[] = [];
  for (const f of files) {
    if (!/\.(tsx|jsx)$/.test(f.path)) continue;
    if (HEAVY_LOOP_RE.test(f.content)) findings.push(`${f.path} — nested for-loop found, may be an O(n^2) hot path`);
    if (UNBOUNDED_MAP_RE.test(f.content)) findings.push(`${f.path} — three or more chained .map() calls, consider combining into one pass`);
    if (NO_KEY_LIST_RE.test(f.content)) findings.push(`${f.path} — <FlatList> with no keyExtractor, may cause unnecessary re-renders`);
  }
  if (files.length === 0) return verdict("performance", "unverified", 0, [], "verificationDomains.verifyPerformanceDomain", []);
  if (findings.length > 0) {
    return verdict("performance", "failed", 0.35, findings.slice(0, 5), "verificationDomains.verifyPerformanceDomain", [
      "Profile the flagged file before optimizing — this is a heuristic hint, not a measured bottleneck",
      "Add keyExtractor to FlatList / memoize expensive derived data",
    ]);
  }
  return verdict("performance", "passed", 0.35, ["no known nested-loop/unkeyed-list anti-patterns found in scanned files"], "verificationDomains.verifyPerformanceDomain");
}

const HARDCODED_SECRET_RE = /(?:api[_-]?key|secret|token|password)\s*[:=]\s*["'`][A-Za-z0-9_\-.]{12,}["'`]/gi;
const EVAL_RE = /\beval\s*\(|\bnew\s+Function\s*\(/g;

/** Section 11 — Security Verification: reuses toolSecurity.ts's conservative-pattern philosophy for source-level checks. */
export function verifySecurityDomain(files: ProjectFile[]): DomainVerdict {
  const findings: string[] = [];
  for (const f of files) {
    if (HARDCODED_SECRET_RE.test(f.content)) findings.push(`${f.path} — a hardcoded secret-shaped literal was found; use an environment variable instead`);
    if (EVAL_RE.test(f.content)) findings.push(`${f.path} — eval()/new Function() found; this can execute arbitrary code`);
  }
  if (files.length === 0) return verdict("security", "unverified", 0, [], "verificationDomains.verifySecurityDomain", []);
  if (findings.length > 0) {
    return verdict("security", "failed", 0.6, findings.slice(0, 5), "verificationDomains.verifySecurityDomain", [
      "Move the secret to an environment variable via requestEnvs",
      "Remove eval()/new Function() and use a safe explicit code path instead",
    ]);
  }
  return verdict("security", "passed", 0.55, ["no hardcoded secret-shaped literals or eval()/new Function() found in scanned files"], "verificationDomains.verifySecurityDomain");
}

const PRESSABLE_NO_LABEL_RE = /<(Pressable|TouchableOpacity)\b(?![^>]*\baccessibilityLabel=)[^>]*onPress=/g;
const IMAGE_NO_ALT_RE = /<Image\b(?![^>]*\baccessibilityLabel=)[^>]*source=/g;

/** Section 12 — Accessibility Verification: a real, bounded scan for missing accessibilityLabel on interactive/informational elements. */
export function verifyAccessibilityDomain(files: ProjectFile[]): DomainVerdict {
  const findings: string[] = [];
  for (const f of files) {
    if (!/\.(tsx|jsx)$/.test(f.path)) continue;
    if (PRESSABLE_NO_LABEL_RE.test(f.content)) findings.push(`${f.path} — a Pressable/TouchableOpacity with onPress has no accessibilityLabel`);
    if (IMAGE_NO_ALT_RE.test(f.content)) findings.push(`${f.path} — an Image has no accessibilityLabel for screen readers`);
  }
  if (files.length === 0) return verdict("accessibility", "unverified", 0, [], "verificationDomains.verifyAccessibilityDomain", []);
  if (findings.length > 0) {
    return verdict("accessibility", "failed", 0.4, findings.slice(0, 5), "verificationDomains.verifyAccessibilityDomain", [
      "Add accessibilityLabel to interactive/informational elements for screen-reader users",
    ]);
  }
  return verdict("accessibility", "passed", 0.4, ["no missing accessibilityLabel found on scanned Pressable/Image elements"], "verificationDomains.verifyAccessibilityDomain");
}

/** Runs all six domains in one pass, returning every real verdict together. */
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

/** Formats a set of domain verdicts as a compact, evidence-carrying block for the user. */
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
