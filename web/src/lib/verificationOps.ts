/**
 * Phase 7, Sections 13/24/29/30 — Regression Detection, Incident Timeline,
 * Continuous Verification, Verification Metrics. Web mirror of
 * expo/lib/verificationOps.ts — identical logic, same honest bounded scope
 * stated there (Section 29's "continuous" is caller-triggered re-verification,
 * not a background scheduler; no such process exists in a browser tab either).
 */
import type { DomainVerdict } from "@/lib/verificationDomains";

export interface RegressionFinding {
  domain: string;
  detail: string;
}

export function detectRegressions(before: DomainVerdict[], after: DomainVerdict[]): RegressionFinding[] {
  const beforeMap = new Map(before.map((v) => [v.domain, v.status]));
  const findings: RegressionFinding[] = [];
  for (const v of after) {
    const priorStatus = beforeMap.get(v.domain);
    if (v.status === "failed" && priorStatus && priorStatus !== "failed") {
      findings.push({ domain: v.domain, detail: `${v.domain} regressed from "${priorStatus}" to "failed" — ${v.evidence[0] ?? "no detail"}` });
    }
  }
  return findings;
}

export function formatRegressionFindings(findings: RegressionFinding[]): string {
  if (findings.length === 0) return "";
  return `⚠️ Regression detected:\n${findings.map((f) => `- ${f.detail}`).join("\n")}`;
}

export interface IncidentEvent {
  at: number;
  label: string;
  status: DomainVerdict["status"];
}

export function buildIncidentTimeline(verdictsOverTime: { at: number; verdicts: DomainVerdict[] }[]): IncidentEvent[] {
  const events: IncidentEvent[] = [];
  for (const snapshot of verdictsOverTime) {
    for (const v of snapshot.verdicts) {
      if (v.status === "failed") {
        events.push({ at: snapshot.at, label: `${v.domain}: ${v.evidence[0] ?? "failed"}`, status: v.status });
      }
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

export function formatIncidentTimeline(events: IncidentEvent[]): string {
  if (events.length === 0) return "No incidents recorded.";
  return events.map((e) => `[${new Date(e.at).toISOString()}] ${e.label}`).join("\n");
}

export function shouldReverify(lastCheckedAt: number, nowMs: number, intervalMs = 5 * 60 * 1000): boolean {
  return nowMs - lastCheckedAt >= intervalMs;
}

export interface VerificationMetricEntry {
  domain: string;
  status: DomainVerdict["status"];
  at: number;
}

const entries: VerificationMetricEntry[] = [];
const MAX_ENTRIES = 500;

export function recordVerificationMetric(domain: string, status: DomainVerdict["status"]): void {
  entries.push({ domain, status, at: Date.now() });
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
}

export function summarizeVerificationMetrics(): Record<string, { count: number; passRate: number; failRate: number }> {
  const byDomain = new Map<string, VerificationMetricEntry[]>();
  for (const e of entries) {
    const list = byDomain.get(e.domain) ?? [];
    list.push(e);
    byDomain.set(e.domain, list);
  }
  const out: Record<string, { count: number; passRate: number; failRate: number }> = {};
  for (const [domain, list] of byDomain) {
    const passed = list.filter((e) => e.status === "passed").length;
    const failed = list.filter((e) => e.status === "failed").length;
    out[domain] = { count: list.length, passRate: list.length > 0 ? passed / list.length : 0, failRate: list.length > 0 ? failed / list.length : 0 };
  }
  return out;
}

export function clearVerificationMetrics(): void {
  entries.length = 0;
}

export function recordVerdicts(verdicts: DomainVerdict[]): void {
  for (const v of verdicts) recordVerificationMetric(v.domain, v.status);
}
