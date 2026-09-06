/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 6-9 — GitHub Research,
 * API Research, SDK Research, Package Research. See expo/lib for the full
 * header — logic is byte-identical.
 */
import type { Citation } from "@/lib/citationEngine";

export interface GithubReference {
  url: string;
  owner: string;
  repo: string;
  kind: "repo" | "issue" | "pull" | "code" | "release";
  number?: number;
}

const GITHUB_RE = /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\/(issues|pull|releases|blob|tree)\/([^/\s?#]+))?(?:[/?#]|$)/i;

export function extractGithubReferences(citations: Citation[]): GithubReference[] {
  const out: GithubReference[] = [];
  for (const c of citations) {
    if (!c.domain.includes("github.com")) continue;
    const m = GITHUB_RE.exec(c.url);
    if (!m) continue;
    const [, owner, repo, sub, ident] = m;
    let kind: GithubReference["kind"] = "repo";
    let number: number | undefined;
    if (sub === "issues") kind = "issue";
    else if (sub === "pull") kind = "pull";
    else if (sub === "releases") kind = "release";
    else if (sub === "blob" || sub === "tree") kind = "code";
    if ((kind === "issue" || kind === "pull") && ident) {
      const n = Number.parseInt(ident, 10);
      if (Number.isFinite(n)) number = n;
    }
    out.push({ url: c.url, owner, repo: repo.replace(/\.git$/, ""), kind, number });
  }
  return out;
}

export function formatGithubReferences(refs: GithubReference[]): string {
  if (refs.length === 0) return "";
  return `GitHub sources: ${refs.map((r) => `${r.owner}/${r.repo}${r.number ? ` (${r.kind} #${r.number})` : ` (${r.kind})`}`).join(", ")}`;
}

export interface ApiBehaviorSignal {
  statusCode: number;
  context: string;
}

const STATUS_RE = /\b(?:status|code)\D{0,10}(\d{3})\b|\b(\d{3})\s+(?:OK|Created|Accepted|No Content|Bad Request|Unauthorized|Forbidden|Not Found|Conflict|Too Many Requests|Internal Server Error|Service Unavailable)\b/gi;

export function extractApiBehaviorSignals(text: string): ApiBehaviorSignal[] {
  const signals: ApiBehaviorSignal[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(STATUS_RE);
  while ((m = re.exec(text))) {
    const code = Number.parseInt(m[1] ?? m[2], 10);
    if (code >= 100 && code < 600) {
      signals.push({ statusCode: code, context: text.slice(Math.max(0, m.index - 30), m.index + 30).trim() });
    }
    if (signals.length >= 10) break;
  }
  return signals;
}

export function formatApiBehaviorSignals(signals: ApiBehaviorSignal[]): string {
  if (signals.length === 0) return "";
  const codes = [...new Set(signals.map((s) => s.statusCode))];
  return `API behavior found: HTTP status code(s) mentioned — ${codes.join(", ")}`;
}

const KNOWN_SDKS = ["expo", "react-native", "supabase", "firebase", "stripe", "aws-sdk", "openai", "revenuecat", "twilio", "sendgrid"];
const VERSION_RE = /\bv?(\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?)\b/i;

export interface SdkMention {
  name: string;
  version?: string;
}

export function extractSdkMentions(text: string): SdkMention[] {
  const lower = text.toLowerCase();
  const out: SdkMention[] = [];
  for (const sdk of KNOWN_SDKS) {
    const idx = lower.indexOf(sdk);
    if (idx === -1) continue;
    const window = text.slice(idx, idx + sdk.length + 20);
    const vm = VERSION_RE.exec(window);
    out.push({ name: sdk, version: vm?.[1] });
  }
  return out;
}

export function formatSdkMentions(mentions: SdkMention[]): string {
  if (mentions.length === 0) return "";
  return `SDKs referenced: ${mentions.map((m) => (m.version ? `${m.name}@${m.version}` : m.name)).join(", ")}`;
}

const RISK_SIGNALS = ["deprecated", "no longer maintained", "security vulnerability", "cve-", "unmaintained", "archived"];

export interface PackageResearchSignal {
  packageName: string;
  riskFlags: string[];
}

export function scanPackageResearchSignals(text: string, declaredPackageNames: string[]): PackageResearchSignal[] {
  const lower = text.toLowerCase();
  const out: PackageResearchSignal[] = [];
  for (const name of declaredPackageNames) {
    const idx = lower.indexOf(name.toLowerCase());
    if (idx === -1) continue;
    const window = lower.slice(Math.max(0, idx - 60), idx + name.length + 60);
    const flags = RISK_SIGNALS.filter((sig) => window.includes(sig));
    if (flags.length > 0) out.push({ packageName: name, riskFlags: flags });
  }
  return out;
}

export function formatPackageResearchSignals(signals: PackageResearchSignal[]): string {
  if (signals.length === 0) return "";
  return `Package risk signals found: ${signals.map((s) => `${s.packageName} (${s.riskFlags.join(", ")})`).join("; ")}`;
}
