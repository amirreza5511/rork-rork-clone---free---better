/**
 * Self-Improvement Engine (Phase 6) — AUN watches itself, plans improvements,
 * develops them in an isolated Candidate, and promotes NOTHING without
 * explicit user approval.
 *
 * Honesty rules baked in:
 *  - Evidence is recorded from REAL runtime events only (build failures,
 *    debugger outcomes, queue problems, provider failures, user corrections).
 *  - Two tracks: "config" candidates are genuinely promotable (they change the
 *    live Brain Config); "source" candidates are PROPOSALS ONLY — a browser
 *    cannot rebuild its own compiled code, so they are marked prepared, never
 *    claimed live.
 *  - Benchmarks are real measurements over recorded data — no measurement, no claim.
 *  - Hard limits: one active candidate, 3 repair attempts, no recursion
 *    (nothing in this module lets a candidate create a candidate).
 *  - Learning history blocks retrying an idea that already failed/was rejected
 *    unless the evidence for it grew substantially (conditions changed).
 */

import type { BrainConfig, BrainState, StableSnapshot } from "./brainConfig";
import { activeBrainConfig, adoptBrainState, BRAIN_BOUNDS, BRAIN_KEYS, diffConfigs, loadBrainState, loadSnapshots, restoreSnapshot, validateConfigPatch } from "./brainConfig";
import type { ProjectMemory } from "./projectMemory";
import { loadProjectMemory, projectMemoryBlock, relevantMemoryEntries } from "./projectMemory";

/* ------------------------------------------------------------------ */
/* Part 1 — Evidence observer                                           */
/* ------------------------------------------------------------------ */

export type EvidenceKind =
  | "build-failure"
  | "debug-failure"
  | "debug-worse"
  | "debug-success"
  | "queue-problem"
  | "provider-failure"
  | "routing-mistake"
  | "user-correction"
  | "slow-response"
  | "high-token-usage"
  | "large-file";

export interface EvidenceEvent {
  id: string;
  kind: EvidenceKind;
  /** One factual line — what actually happened. */
  detail: string;
  /** Optional area tag (provider name, file, engine) for grouping. */
  area?: string;
  /** Optional numeric measurement (ms, chars, confidence). */
  value?: number;
  at: number;
}

const EVIDENCE_KEY = "aun.evolution.evidence.v1";
const EVIDENCE_CAP = 400;

const memFallback = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memFallback.get(key) ?? null;
  } catch {
    return memFallback.get(key) ?? null;
  }
}

function writeRaw(key: string, value: string): void {
  memFallback.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // quota overflow must never crash the app
  }
}

let idCounter = 0;
function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function loadEvidence(): EvidenceEvent[] {
  const raw = readRaw(EVIDENCE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((e): e is EvidenceEvent => Boolean(e && typeof e === "object" && typeof (e as EvidenceEvent).kind === "string"))
      : [];
  } catch {
    return [];
  }
}

function saveEvidence(events: EvidenceEvent[]): void {
  writeRaw(EVIDENCE_KEY, JSON.stringify(events.slice(-EVIDENCE_CAP)));
}

/** Passive observer entry point — call sites record real events, nothing more. */
export function recordEvidence(kind: EvidenceKind, detail: string, opts?: { area?: string; value?: number }): EvidenceEvent {
  const event: EvidenceEvent = {
    id: makeId("ev"),
    kind,
    detail: detail.slice(0, 240),
    area: opts?.area,
    value: opts?.value,
    at: Date.now(),
  };
  saveEvidence([...loadEvidence(), event]);
  return event;
}

export function clearEvidence(): void {
  saveEvidence([]);
}

/* ------------------------------------------------------------------ */
/* Passive detectors — routing mistakes + oversized memory injection    */
/* ------------------------------------------------------------------ */

export type RouteAction = "build" | "chat";

export interface RouteRecord {
  action: RouteAction;
  text: string;
  at: number;
}

/** A re-send counts as a routing mistake only within this window. */
export const ROUTING_MISTAKE_WINDOW_MS = 3 * 60 * 1000;

function normalizeRouteText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Pure detector: the SAME request re-sent right after, but routed to the
 * OTHER lane (chat → build or build → chat), is a routing mistake — the
 * first decision forced the user to repeat themselves. Conservative on
 * purpose: same normalized text (or one containing the other), opposite
 * lanes, inside the time window, and long enough to not be a greeting.
 * Returns the one-line evidence detail, or null when this is not a mistake.
 */
export function detectRoutingMistake(prev: RouteRecord | null, next: RouteRecord): string | null {
  if (!prev) return null;
  if (prev.action === next.action) return null;
  if (next.at - prev.at > ROUTING_MISTAKE_WINDOW_MS || next.at < prev.at) return null;
  const a = normalizeRouteText(prev.text);
  const b = normalizeRouteText(next.text);
  if (a.length < 12 || b.length < 12) return null; // greetings/acks never count
  const same = a === b || a.includes(b) || b.includes(a);
  if (!same) return null;
  return `"${next.text.slice(0, 90)}" was routed to ${prev.action} first, then re-sent ${Math.round((next.at - prev.at) / 1000)}s later and routed to ${next.action}`;
}

/** Injected memory counts as heavy when it fills ≥90% of its ceiling. */
export const HIGH_TOKEN_USAGE_RATIO = 0.9;

/**
 * Pure detector: measured memory block size vs the live ceiling. Returns the
 * one-line evidence detail when the block is at ≥90% of the ceiling, else null.
 */
export function highTokenUsageDetail(blockChars: number, maxChars: number): string | null {
  if (maxChars <= 0 || blockChars < maxChars * HIGH_TOKEN_USAGE_RATIO) return null;
  return `memory injection used ${blockChars} of ${maxChars} chars (${Math.round((blockChars / maxChars) * 100)}% of ceiling)`;
}

/**
 * Drop-in replacement for relevantMemoryBlockFor at build call sites: same
 * retrieval (live Brain Config depth), plus the high-token-usage observer —
 * a real measurement recorded only when the block nears its ceiling.
 */
export function measuredMemoryBlockFor(projectId: string, prompt: string): string {
  const cfg = activeBrainConfig();
  const block = projectMemoryBlock(relevantMemoryEntries(loadProjectMemory(projectId), prompt, cfg.memoryMaxEntries, cfg.memoryMaxChars));
  const detail = highTokenUsageDetail(block.length, cfg.memoryMaxChars);
  if (detail) recordEvidence("high-token-usage", detail, { area: "memory-injection", value: block.length });
  return block;
}

/* ------------------------------------------------------------------ */
/* Weakness backlog                                                     */
/* ------------------------------------------------------------------ */

export type Severity = "low" | "medium" | "high";

export interface Weakness {
  /** Stable identity: kind + area. */
  id: string;
  kind: EvidenceKind;
  area?: string;
  count: number;
  firstAt: number;
  lastAt: number;
  severity: Severity;
  /** 0..1 — grows with repetition, capped. Honest: more evidence = more confidence. */
  confidence: number;
  impact: string;
  proposedFix: string;
}

const KIND_META: Record<EvidenceKind, { severity: Severity; impact: string; fix: string } | null> = {
  "build-failure": { severity: "high", impact: "Builds fail and waste time + tokens", fix: "Review build prompt contract / bundler handling" },
  "debug-failure": { severity: "medium", impact: "Auto-debug patches don't fix the error", fix: "Raise the debugger confidence gate so it patches only with stronger evidence" },
  "debug-worse": { severity: "high", impact: "Auto-debug patches made things WORSE", fix: "Raise the debugger confidence gate and/or lower max rounds" },
  "debug-success": null, // positive signal — kept for benchmarks, not a weakness
  "queue-problem": { severity: "medium", impact: "Queue recovery churns against an unreachable server", fix: "Slow down the recovery re-check interval" },
  "provider-failure": { severity: "medium", impact: "A provider repeatedly fails before fallback succeeds", fix: "Demote this provider in the fallback chain (source change)" },
  "routing-mistake": { severity: "medium", impact: "Chat/build routing picked the wrong lane", fix: "Tighten routing keyword rules (source change)" },
  "user-correction": { severity: "medium", impact: "You often have to correct a build right after it lands", fix: "Improve build prompt template / memory injection (source change)" },
  "slow-response": { severity: "low", impact: "Responses exceed the slow threshold", fix: "Reduce memory injection size to cut prompt weight" },
  "high-token-usage": { severity: "low", impact: "Prompts carry more context than needed", fix: "Reduce memory entries/characters injected per prompt" },
  "large-file": { severity: "low", impact: "Oversized generated files are hard to patch reliably", fix: "Ask the builder to split oversized files (source change)" },
};

const SEVERITY_RANK: Record<Severity, number> = { low: 0, medium: 1, high: 2 };

/** A kind+area becomes a weakness only after 3 occurrences — no single-event panic. */
export const WEAKNESS_MIN_COUNT = 3;

export function buildWeaknessBacklog(events: EvidenceEvent[]): Weakness[] {
  const groups = new Map<string, EvidenceEvent[]>();
  for (const e of events) {
    const meta = KIND_META[e.kind];
    if (!meta) continue;
    const key = `${e.kind}::${e.area ?? ""}`;
    const list = groups.get(key) ?? [];
    list.push(e);
    groups.set(key, list);
  }
  const backlog: Weakness[] = [];
  for (const [key, list] of groups) {
    if (list.length < WEAKNESS_MIN_COUNT) continue;
    const kind = list[0].kind;
    const meta = KIND_META[kind];
    if (!meta) continue;
    backlog.push({
      id: key,
      kind,
      area: list[0].area,
      count: list.length,
      firstAt: Math.min(...list.map((e) => e.at)),
      lastAt: Math.max(...list.map((e) => e.at)),
      severity: meta.severity,
      confidence: Math.min(1, list.length / 10),
      impact: meta.impact,
      proposedFix: meta.fix,
    });
  }
  return backlog.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.count - a.count);
}

/* ------------------------------------------------------------------ */
/* Part 2 — Improvement planner (proposes, never edits)                 */
/* ------------------------------------------------------------------ */

export type Track = "config" | "source";
export type Risk = "low" | "medium" | "high";

export interface ImprovementProposal {
  id: string;
  /** Stable idea identity for the learning history (dedupe across sessions). */
  signature: string;
  track: Track;
  title: string;
  objective: string;
  reason: string;
  expectedBenefit: string;
  risk: Risk;
  complexity: "low" | "medium" | "high";
  affectedAreas: string[];
  /** config track only — the exact knob changes. */
  configPatch?: Partial<BrainConfig>;
  /** source track only — the reviewed suggestion text (applied via Rork, never claimed live). */
  sourceSuggestion?: string;
  rollbackStrategy: string;
  /** Evidence count backing this proposal at planning time. */
  evidenceCount: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Deterministic planning rules — weakness → proposal. Pure function.
 * Proposals whose idea already failed/was rejected are skipped unless the
 * evidence grew by >50% since (conditions changed).
 */
export function planProposals(backlog: Weakness[], stable: BrainConfig, history: HistoryRecord[]): ImprovementProposal[] {
  const proposals: ImprovementProposal[] = [];

  const push = (p: Omit<ImprovementProposal, "id">) => {
    if (signatureBlocked(history, p.signature, p.evidenceCount)) return;
    // config proposals must actually change something and stay in bounds
    if (p.configPatch) {
      const errors = validateConfigPatch(p.configPatch);
      if (errors.length > 0) return;
      const changes = Object.entries(p.configPatch).filter(([k, v]) => stable[k as keyof BrainConfig] !== v);
      if (changes.length === 0) return;
    }
    proposals.push({ ...p, id: makeId("prop") });
  };

  for (const w of backlog) {
    if (w.kind === "debug-failure" || w.kind === "debug-worse") {
      const raised = round2(Math.min(BRAIN_BOUNDS.debugConfidenceThreshold.max, stable.debugConfidenceThreshold + 0.1));
      const patch: Partial<BrainConfig> = { debugConfidenceThreshold: raised };
      if (w.kind === "debug-worse" && stable.debugMaxRounds > BRAIN_BOUNDS.debugMaxRounds.min) {
        patch.debugMaxRounds = stable.debugMaxRounds - 1;
      }
      push({
        signature: `config:debug-gate:${w.kind}`,
        track: "config",
        title: "Make the auto-debugger more conservative",
        objective: `Raise the confidence gate ${stable.debugConfidenceThreshold} → ${raised}${patch.debugMaxRounds ? ` and lower max rounds ${stable.debugMaxRounds} → ${patch.debugMaxRounds}` : ""}`,
        reason: `${w.count}× ${w.kind === "debug-worse" ? "patches made errors worse" : "auto-debug patches failed to fix the error"}`,
        expectedBenefit: "Fewer risky auto-patches; low-evidence cases hand off to you instead of guessing",
        risk: "low",
        complexity: "low",
        affectedAreas: ["debugConfidenceThreshold", ...(patch.debugMaxRounds ? ["debugMaxRounds"] : [])],
        configPatch: patch,
        rollbackStrategy: "Restore the previous immutable Stable config snapshot (one click)",
        evidenceCount: w.count,
      });
    } else if (w.kind === "high-token-usage" || w.kind === "slow-response") {
      const chars = Math.max(BRAIN_BOUNDS.memoryMaxChars.min, Math.round(stable.memoryMaxChars * 0.75));
      const entries = Math.max(BRAIN_BOUNDS.memoryMaxEntries.min, stable.memoryMaxEntries - 4);
      push({
        signature: `config:memory-slim:${w.kind}`,
        track: "config",
        title: "Slim down memory injection",
        objective: `Reduce injected memory ${stable.memoryMaxChars} → ${chars} chars, ${stable.memoryMaxEntries} → ${entries} entries`,
        reason: `${w.count}× ${w.kind === "slow-response" ? "responses exceeded the slow threshold" : "prompts carried heavy context"}`,
        expectedBenefit: "Lighter prompts — faster responses and lower token usage",
        risk: "medium",
        complexity: "low",
        affectedAreas: ["memoryMaxChars", "memoryMaxEntries"],
        configPatch: { memoryMaxChars: chars, memoryMaxEntries: entries },
        rollbackStrategy: "Restore the previous immutable Stable config snapshot (one click)",
        evidenceCount: w.count,
      });
    } else if (w.kind === "queue-problem") {
      const ms = Math.min(BRAIN_BOUNDS.queueRecheckMs.max, stable.queueRecheckMs + 3000);
      push({
        signature: "config:queue-recheck",
        track: "config",
        title: "Slow down queue recovery re-checks",
        objective: `Raise the unreachable-server re-check interval ${stable.queueRecheckMs}ms → ${ms}ms`,
        reason: `${w.count}× queue recovery hit an unreachable server`,
        expectedBenefit: "Less network churn while the companion server is down; same honest verdicts",
        risk: "low",
        complexity: "low",
        affectedAreas: ["queueRecheckMs"],
        configPatch: { queueRecheckMs: ms },
        rollbackStrategy: "Restore the previous immutable Stable config snapshot (one click)",
        evidenceCount: w.count,
      });
    } else if (w.kind === "provider-failure") {
      push({
        signature: `source:provider-demote:${w.area ?? "unknown"}`,
        track: "source",
        title: `Demote failing provider${w.area ? ` "${w.area}"` : ""} in the fallback chain`,
        objective: "Reorder the provider chain so the repeatedly-failing provider is tried later",
        reason: `${w.count}× provider failures recorded${w.area ? ` for ${w.area}` : ""}`,
        expectedBenefit: "Fewer failed attempts before a working provider answers — faster builds",
        risk: "low",
        complexity: "low",
        affectedAreas: ["src/lib/providers.ts"],
        sourceSuggestion: `In the provider fallback chain, move ${w.area ?? "the failing provider"} below currently-working providers. Apply via Rork — this proposal is NOT live until you apply and confirm it.`,
        rollbackStrategy: "Revert the source change via Rork / version history",
        evidenceCount: w.count,
      });
    } else if (w.kind === "user-correction" || w.kind === "build-failure" || w.kind === "routing-mistake" || w.kind === "large-file") {
      const areaMap: Record<string, { title: string; files: string; suggestion: string }> = {
        "user-correction": {
          title: "Improve the build prompt template",
          files: "src/services/aiEngine.ts",
          suggestion: "Strengthen the build prompt contract with the correction patterns observed (what you had to fix right after builds).",
        },
        "build-failure": {
          title: "Review the build prompt contract / bundle handling",
          files: "src/services/aiEngine.ts, src/lib/bundle.ts",
          suggestion: "Audit the recorded failure details and tighten the output contract or bundler tolerance accordingly.",
        },
        "routing-mistake": {
          title: "Tighten chat/build routing rules",
          files: "src/lib/buildOutcome.ts",
          suggestion: "Add the misrouted phrasings from the evidence log to the routing keyword rules.",
        },
        "large-file": {
          title: "Ask the builder to split oversized files",
          files: "src/services/aiEngine.ts",
          suggestion: "Add a prompt rule: generated files over ~300 lines must be split into modules.",
        },
      };
      const m = areaMap[w.kind];
      push({
        signature: `source:${w.kind}`,
        track: "source",
        title: m.title,
        objective: m.suggestion,
        reason: `${w.count}× ${w.kind} events recorded`,
        expectedBenefit: "Fewer repeated failures of this class",
        risk: "medium",
        complexity: "medium",
        affectedAreas: m.files.split(", "),
        sourceSuggestion: `${m.suggestion} Apply via Rork — this proposal is NOT live until you apply and confirm it.`,
        rollbackStrategy: "Revert the source change via Rork / version history",
        evidenceCount: w.count,
      });
    }
  }
  return proposals;
}

/* ------------------------------------------------------------------ */
/* Protected areas — never touched without explicit approval            */
/* ------------------------------------------------------------------ */

const PROTECTED_PATTERNS = [/auth/i, /secret/i, /credential/i, /token/i, /billing/i, /payment/i, /security/i];

/** True when a proposal touches protected areas (auth/secrets/billing/security). */
export function touchesProtectedArea(proposal: Pick<ImprovementProposal, "affectedAreas" | "sourceSuggestion">): boolean {
  const hay = [...proposal.affectedAreas, proposal.sourceSuggestion ?? ""].join(" ");
  return PROTECTED_PATTERNS.some((p) => p.test(hay));
}

/* ------------------------------------------------------------------ */
/* Part 3 — Candidate lifecycle (isolated, hard-limited)                */
/* ------------------------------------------------------------------ */

export type CandidateStatus = "draft" | "testing" | "awaiting-approval" | "promoted" | "rejected" | "failed";

export interface Benchmark {
  metric: string;
  unit: string;
  stable: number;
  candidate: number;
  /** Which side won THIS metric, per the proposal's goal. Honest: measured, not asserted. */
  better: "candidate" | "stable" | "equal";
}

export interface CandidateCheck {
  name: string;
  pass: boolean;
  detail: string;
}

export interface Candidate {
  id: string;
  proposal: ImprovementProposal;
  status: CandidateStatus;
  /** Stable version this candidate branched from. */
  baseStableVersion: number;
  /** config track: the full resulting config (stable + patch). */
  config?: BrainConfig;
  checks: CandidateCheck[];
  benchmarks: Benchmark[];
  repairAttempts: number;
  logs: string[];
  createdAt: number;
  decidedAt?: number;
  decisionNote?: string;
}

export const MAX_REPAIR_ATTEMPTS = 3;

const CANDIDATE_KEY = "aun.evolution.candidate.v1";

export function loadCandidate(): Candidate | null {
  const raw = readRaw(CANDIDATE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Candidate | null;
    return parsed && typeof parsed === "object" && typeof parsed.id === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCandidate(candidate: Candidate | null): void {
  writeRaw(CANDIDATE_KEY, JSON.stringify(candidate));
}

export function candidateActive(candidate: Candidate | null): boolean {
  return Boolean(candidate && (candidate.status === "draft" || candidate.status === "testing" || candidate.status === "awaiting-approval"));
}

/**
 * Creates the ONE allowed candidate from a proposal. Refuses when another
 * candidate is active (1 cycle at a time) or the proposal touches protected
 * areas without the explicit flag.
 */
export function createCandidate(
  proposal: ImprovementProposal,
  stable: BrainConfig,
  stableVersion: number,
  existing: Candidate | null,
  opts?: { allowProtected?: boolean },
): { ok: true; candidate: Candidate } | { ok: false; error: string } {
  if (candidateActive(existing)) return { ok: false, error: "One self-improvement cycle at a time — decide the current candidate first." };
  if (touchesProtectedArea(proposal) && !opts?.allowProtected) {
    return { ok: false, error: "Proposal touches a protected area (auth/secrets/billing/security) — explicit approval required to even draft it." };
  }
  const candidate: Candidate = {
    id: makeId("cand"),
    proposal,
    status: "draft",
    baseStableVersion: stableVersion,
    config: proposal.track === "config" && proposal.configPatch ? { ...stable, ...proposal.configPatch } : undefined,
    checks: [],
    benchmarks: [],
    repairAttempts: 0,
    logs: [`${new Date().toISOString()} candidate drafted from Stable v${stableVersion}`],
    createdAt: Date.now(),
  };
  return { ok: true, candidate };
}

/** Static safety checks a candidate must pass before benchmarking. Pure. */
export function runCandidateChecks(candidate: Candidate, stable: BrainConfig): CandidateCheck[] {
  const checks: CandidateCheck[] = [];
  if (candidate.proposal.track === "config") {
    const patch = candidate.proposal.configPatch ?? {};
    const errors = validateConfigPatch(patch);
    checks.push({ name: "bounds", pass: errors.length === 0, detail: errors.length === 0 ? "all values inside safe bounds" : errors.join("; ") });
    const diffs = candidate.config ? diffConfigs(stable, candidate.config) : [];
    checks.push({ name: "actually-changes", pass: diffs.length > 0, detail: diffs.length > 0 ? diffs.map((d) => `${d.key}: ${d.from} → ${d.to}`).join(", ") : "patch is a no-op" });
    const unknown = Object.keys(patch).filter((k) => !BRAIN_KEYS.includes(k as keyof BrainConfig));
    checks.push({ name: "known-keys-only", pass: unknown.length === 0, detail: unknown.length === 0 ? "only known brain keys" : `unknown: ${unknown.join(", ")}` });
  } else {
    checks.push({ name: "proposal-complete", pass: Boolean(candidate.proposal.sourceSuggestion), detail: candidate.proposal.sourceSuggestion ? "suggestion text present" : "missing suggestion" });
    checks.push({
      name: "honesty-label",
      pass: (candidate.proposal.sourceSuggestion ?? "").includes("NOT live"),
      detail: "source proposals must state they are not live until applied via Rork",
    });
  }
  checks.push({
    name: "protected-areas",
    pass: !touchesProtectedArea(candidate.proposal),
    detail: touchesProtectedArea(candidate.proposal) ? "touches protected area — needs explicit approval" : "no protected areas touched",
  });
  return checks;
}

/* ------------------------------------------------------------------ */
/* Part 4 — Benchmarks (real measurements only)                         */
/* ------------------------------------------------------------------ */

export interface BenchmarkSamples {
  /** Real project memory to measure retrieval against (optional). */
  memory?: ProjectMemory;
  /** Real recent prompts to measure retrieval with. */
  prompts: string[];
  /** Confidences of past debug diagnoses (from evidence values). */
  debugConfidences: number[];
}

/** Pulls benchmark samples out of the recorded evidence log. Pure. */
export function samplesFromEvidence(events: EvidenceEvent[]): Pick<BenchmarkSamples, "debugConfidences"> {
  return {
    debugConfidences: events
      .filter((e) => (e.kind === "debug-success" || e.kind === "debug-failure" || e.kind === "debug-worse") && typeof e.value === "number")
      .map((e) => e.value as number),
  };
}

/**
 * Measures stable vs candidate config over REAL data. Every number here comes
 * from actually running the retrieval function / replaying recorded
 * confidences — no fabricated results. Returns [] when there is no data to
 * measure (no measurement, no claim).
 */
export function benchmarkConfigs(stable: BrainConfig, candidate: BrainConfig, samples: BenchmarkSamples): Benchmark[] {
  const out: Benchmark[] = [];

  if (samples.memory && samples.memory.entries.length > 0 && samples.prompts.length > 0) {
    let stableChars = 0;
    let candChars = 0;
    let stableEntries = 0;
    let candEntries = 0;
    for (const prompt of samples.prompts) {
      const s = relevantMemoryEntries(samples.memory, prompt, stable.memoryMaxEntries, stable.memoryMaxChars);
      const c = relevantMemoryEntries(samples.memory, prompt, candidate.memoryMaxEntries, candidate.memoryMaxChars);
      stableChars += s.reduce((n, e) => n + e.text.length, 0);
      candChars += c.reduce((n, e) => n + e.text.length, 0);
      stableEntries += s.length;
      candEntries += c.length;
    }
    const wantsSlimmer = candidate.memoryMaxChars < stable.memoryMaxChars || candidate.memoryMaxEntries < stable.memoryMaxEntries;
    out.push({
      metric: "memory injection size",
      unit: "chars",
      stable: stableChars,
      candidate: candChars,
      better: candChars === stableChars ? "equal" : (candChars < stableChars) === wantsSlimmer ? "candidate" : "stable",
    });
    out.push({
      metric: "memory entries injected",
      unit: "entries",
      stable: stableEntries,
      candidate: candEntries,
      better: candEntries === stableEntries ? "equal" : (candEntries < stableEntries) === wantsSlimmer ? "candidate" : "stable",
    });
  }

  if (samples.debugConfidences.length > 0 && candidate.debugConfidenceThreshold !== stable.debugConfidenceThreshold) {
    const rate = (threshold: number) => samples.debugConfidences.filter((c) => c >= threshold).length / samples.debugConfidences.length;
    const stableRate = round2(rate(stable.debugConfidenceThreshold) * 100);
    const candRate = round2(rate(candidate.debugConfidenceThreshold) * 100);
    // The proposal raises the gate to patch less on weak evidence → lower rate is the goal.
    const wantsFewer = candidate.debugConfidenceThreshold > stable.debugConfidenceThreshold;
    out.push({
      metric: "auto-patch rate over recorded diagnoses",
      unit: "%",
      stable: stableRate,
      candidate: candRate,
      better: candRate === stableRate ? "equal" : (candRate < stableRate) === wantsFewer ? "candidate" : "stable",
    });
  }

  if (candidate.queueRecheckMs !== stable.queueRecheckMs) {
    // Real arithmetic over a fixed observation window — checks per minute.
    const perMin = (ms: number) => round2(60_000 / ms);
    const wantsFewer = candidate.queueRecheckMs > stable.queueRecheckMs;
    const s = perMin(stable.queueRecheckMs);
    const c = perMin(candidate.queueRecheckMs);
    out.push({
      metric: "recovery checks per minute (unreachable server)",
      unit: "req/min",
      stable: s,
      candidate: c,
      better: c === s ? "equal" : (c < s) === wantsFewer ? "candidate" : "stable",
    });
  }

  return out;
}

/** Gate: all checks pass, ≥1 measured benchmark, candidate never loses a metric. */
export function readyForApproval(candidate: Candidate): { ready: boolean; reason: string } {
  const failed = candidate.checks.filter((c) => !c.pass);
  if (candidate.checks.length === 0) return { ready: false, reason: "checks not run yet" };
  if (failed.length > 0) return { ready: false, reason: `failed checks: ${failed.map((c) => c.name).join(", ")}` };
  if (candidate.proposal.track === "config") {
    if (candidate.benchmarks.length === 0) return { ready: false, reason: "no benchmark data yet — no measurement, no claim" };
    if (candidate.benchmarks.some((b) => b.better === "stable")) return { ready: false, reason: "candidate loses at least one benchmark" };
    if (!candidate.benchmarks.some((b) => b.better === "candidate")) return { ready: false, reason: "candidate wins no benchmark" };
  }
  return { ready: true, reason: "all checks pass, benchmarks equal or better" };
}

/** Human-readable approval report shown before any promotion. Pure. */
export function buildApprovalReport(candidate: Candidate, stable: BrainConfig): string {
  const p = candidate.proposal;
  const lines: string[] = [
    `CANDIDATE ${candidate.id} — ${p.title}`,
    `Track: ${p.track === "config" ? "Brain Config (really promotable, live)" : "Source proposal (applied via Rork — NOT live until you apply it)"}`,
    `Objective: ${p.objective}`,
    `Reason: ${p.reason}`,
    `Expected benefit: ${p.expectedBenefit}`,
    `Risk: ${p.risk} · Complexity: ${p.complexity}`,
    `Affected areas: ${p.affectedAreas.join(", ")}`,
    `Rollback: ${p.rollbackStrategy}`,
    "",
    "Checks:",
    ...candidate.checks.map((c) => `  ${c.pass ? "✓" : "✗"} ${c.name} — ${c.detail}`),
  ];
  if (candidate.config) {
    lines.push("", "Exact changes vs Stable:");
    for (const d of diffConfigs(stable, candidate.config)) lines.push(`  ${d.key}: ${d.from} → ${d.to}`);
  }
  if (candidate.benchmarks.length > 0) {
    lines.push("", "Benchmarks (measured, stable vs candidate):");
    for (const b of candidate.benchmarks) lines.push(`  ${b.metric}: ${b.stable}${b.unit} → ${b.candidate}${b.unit} (${b.better === "equal" ? "equal" : `${b.better} better`})`);
  } else if (p.track === "config") {
    lines.push("", "Benchmarks: none measured — cannot claim improvement.");
  }
  lines.push("", `Confidence: ${Math.round(Math.min(1, p.evidenceCount / 10) * 100)}% (from ${p.evidenceCount} recorded evidence events)`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Approval decisions                                                   */
/* ------------------------------------------------------------------ */

/**
 * Approve — full or selected keys only (config track). Returns the patch to
 * hand to brainConfig.promoteConfig; the candidate flips to promoted. The
 * caller performs the actual promotion (snapshot-first) and history record.
 */
export function approveCandidate(candidate: Candidate, selectedKeys?: (keyof BrainConfig)[]): { candidate: Candidate; patch: Partial<BrainConfig> | null } {
  let patch: Partial<BrainConfig> | null = null;
  if (candidate.proposal.track === "config" && candidate.proposal.configPatch) {
    patch = selectedKeys && selectedKeys.length > 0
      ? Object.fromEntries(Object.entries(candidate.proposal.configPatch).filter(([k]) => selectedKeys.includes(k as keyof BrainConfig)))
      : { ...candidate.proposal.configPatch };
  }
  return {
    candidate: {
      ...candidate,
      status: "promoted",
      decidedAt: Date.now(),
      decisionNote: selectedKeys && selectedKeys.length > 0 ? `approved selected: ${selectedKeys.join(", ")}` : "approved in full",
      logs: [...candidate.logs, `${new Date().toISOString()} approved by user`],
    },
    patch,
  };
}

/** Request revision — up to MAX_REPAIR_ATTEMPTS, then the candidate fails. */
export function requestRevision(candidate: Candidate, note: string): Candidate {
  const attempts = candidate.repairAttempts + 1;
  if (attempts > MAX_REPAIR_ATTEMPTS) {
    return {
      ...candidate,
      status: "failed",
      repairAttempts: attempts,
      decidedAt: Date.now(),
      decisionNote: `revision limit (${MAX_REPAIR_ATTEMPTS}) exceeded`,
      logs: [...candidate.logs, `${new Date().toISOString()} revision limit exceeded — candidate failed`],
    };
  }
  return {
    ...candidate,
    status: "draft",
    repairAttempts: attempts,
    checks: [],
    benchmarks: [],
    decisionNote: note,
    logs: [...candidate.logs, `${new Date().toISOString()} revision requested (${attempts}/${MAX_REPAIR_ATTEMPTS}): ${note}`],
  };
}

export function rejectCandidate(candidate: Candidate, reason: string): Candidate {
  return {
    ...candidate,
    status: "rejected",
    decidedAt: Date.now(),
    decisionNote: reason,
    logs: [...candidate.logs, `${new Date().toISOString()} rejected: ${reason}`],
  };
}

/* ------------------------------------------------------------------ */
/* Part 5 — Learning history                                            */
/* ------------------------------------------------------------------ */

export type HistoryOutcome = "promoted" | "rejected" | "failed" | "rolled-back" | "prepared-source" | "applied-source";

export interface HistoryRecord {
  id: string;
  at: number;
  signature: string;
  title: string;
  outcome: HistoryOutcome;
  /** Evidence count backing the idea when it was decided. */
  evidenceCount: number;
  stableVersionBefore?: number;
  stableVersionAfter?: number;
  note?: string;
}

const HISTORY_KEY = "aun.evolution.history.v1";
const HISTORY_CAP = 120;

export function loadHistory(): HistoryRecord[] {
  const raw = readRaw(HISTORY_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((r): r is HistoryRecord => Boolean(r && typeof r === "object" && typeof (r as HistoryRecord).signature === "string"))
      : [];
  } catch {
    return [];
  }
}

export function recordHistory(rec: Omit<HistoryRecord, "id" | "at">): HistoryRecord {
  const full: HistoryRecord = { ...rec, id: makeId("hist"), at: Date.now() };
  writeRaw(HISTORY_KEY, JSON.stringify([...loadHistory(), full].slice(-HISTORY_CAP)));
  return full;
}

/**
 * "The same failed idea is never retried unless conditions changed":
 * blocked when a failed/rejected record exists and the current evidence has
 * NOT grown by more than 50% since that decision. A confirmed-applied source
 * proposal is blocked by the same rule — re-suggested only if the problem
 * demonstrably persists (evidence keeps growing after the fix).
 */
export function signatureBlocked(history: HistoryRecord[], signature: string, currentEvidenceCount: number): boolean {
  const bad = history.filter((r) => r.signature === signature && (r.outcome === "rejected" || r.outcome === "failed" || r.outcome === "applied-source"));
  if (bad.length === 0) return false;
  const latest = bad.reduce((a, b) => (a.at > b.at ? a : b));
  return currentEvidenceCount <= latest.evidenceCount * 1.5;
}

/**
 * Ready-to-paste Rork instruction for an APPROVED source-track proposal.
 * Complete enough to apply without opening the panel again: objective,
 * evidence, expected benefit, affected areas, risk, exact change, rollback.
 * Pure — regression-tested.
 */
export function buildRorkInstruction(proposal: ImprovementProposal): string {
  return [
    `Please apply this reviewed self-improvement proposal to the AUN studio source code.`,
    ``,
    `Title: ${proposal.title}`,
    `Files to change: ${proposal.affectedAreas.join(", ")}`,
    `Exact change requested: ${proposal.objective}`,
    `Why (recorded evidence): ${proposal.reason} (${proposal.evidenceCount} evidence events)`,
    `Expected benefit: ${proposal.expectedBenefit}`,
    `Risk: ${proposal.risk} · Complexity: ${proposal.complexity}`,
    `Rollback: ${proposal.rollbackStrategy}`,
    ``,
    `Constraints: change ONLY the files listed above, keep existing tests green, and add a regression test for the new behavior.`,
    `Honesty note: this proposal is NOT live until the change is applied and confirmed.`,
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Part 6 — Modes + auto-rollback                                       */
/* ------------------------------------------------------------------ */

export type EvolutionMode = "off" | "manual" | "scheduled" | "autonomous";

export interface EvolutionSettings {
  mode: EvolutionMode;
  /** OFF by default — only the user may enable. Even then only config track auto-promotes. */
  autoPromote: boolean;
  lastAnalysisAt: number;
}

const SETTINGS_KEY = "aun.evolution.settings.v1";

export function loadEvolutionSettings(): EvolutionSettings {
  const raw = readRaw(SETTINGS_KEY);
  const def: EvolutionSettings = { mode: "manual", autoPromote: false, lastAnalysisAt: 0 };
  if (!raw) return def;
  try {
    const parsed = JSON.parse(raw) as Partial<EvolutionSettings>;
    return {
      mode: parsed.mode === "off" || parsed.mode === "scheduled" || parsed.mode === "autonomous" ? parsed.mode : "manual",
      autoPromote: parsed.autoPromote === true,
      lastAnalysisAt: typeof parsed.lastAnalysisAt === "number" ? parsed.lastAnalysisAt : 0,
    };
  } catch {
    return def;
  }
}

export function saveEvolutionSettings(settings: EvolutionSettings): void {
  writeRaw(SETTINGS_KEY, JSON.stringify(settings));
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Pure: should the observer trigger an automatic analysis pass now? */
export function shouldAutoAnalyze(settings: EvolutionSettings, now: number, eventsSinceLastAnalysis: number): boolean {
  if (settings.mode === "scheduled") return now - settings.lastAnalysisAt >= WEEK_MS;
  if (settings.mode === "autonomous") return eventsSinceLastAnalysis >= 10;
  return false;
}

/** Window after a promotion during which critical failures trigger auto-rollback. */
export const ROLLBACK_WINDOW_MS = 30 * 60 * 1000;

/**
 * Pure: given the history and fresh evidence, decide whether the LAST promotion
 * should be auto-rolled back (≥2 high-severity failures inside the window).
 * Returns the promotion record to roll back, or null.
 */
export function promotionToRollBack(history: HistoryRecord[], events: EvidenceEvent[], now: number): HistoryRecord | null {
  const promoted = history.filter((r) => r.outcome === "promoted");
  if (promoted.length === 0) return null;
  const last = promoted.reduce((a, b) => (a.at > b.at ? a : b));
  if (now - last.at > ROLLBACK_WINDOW_MS) return null;
  if (history.some((r) => r.outcome === "rolled-back" && r.signature === last.signature && r.at > last.at)) return null;
  const critical = events.filter((e) => (e.kind === "build-failure" || e.kind === "debug-worse") && e.at > last.at && e.at <= now);
  return critical.length >= 2 ? last : null;
}

/**
 * Storage-level executor: checks the auto-rollback rule and, when triggered,
 * restores the pre-promotion snapshot and records "rolled-back" in the
 * learning history. Returns a human summary, or null when nothing was done.
 */
export function performAutoRollbackIfNeeded(now: number = Date.now()): string | null {
  const history = loadHistory();
  const promo = promotionToRollBack(history, loadEvidence(), now);
  if (!promo) return null;
  const snap = loadSnapshots()
    .filter((s) => s.version === promo.stableVersionBefore)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!snap) return null;
  const restored = restoreSnapshot(snap.id);
  if (!restored.ok) return null;
  recordHistory({
    signature: promo.signature,
    title: promo.title,
    outcome: "rolled-back",
    evidenceCount: promo.evidenceCount,
    stableVersionBefore: promo.stableVersionAfter,
    stableVersionAfter: restored.state.version,
    note: "auto-rollback: ≥2 critical failures within 30min of promotion",
  });
  return `Auto-rollback: promotion "${promo.title}" reverted to Stable v${snap.version} after critical failures`;
}

/* ------------------------------------------------------------------ */
/* Companion v4 sync bundle — the whole evolution state as one document */
/* ------------------------------------------------------------------ */

export interface EvolutionBundle {
  evidence: EvidenceEvent[];
  history: HistoryRecord[];
  settings: EvolutionSettings;
  candidate: Candidate | null;
  brain: BrainState;
  snapshots: StableSnapshot[];
}

export function exportEvolutionBundle(): EvolutionBundle {
  return {
    evidence: loadEvidence(),
    history: loadHistory(),
    settings: loadEvolutionSettings(),
    candidate: loadCandidate(),
    brain: loadBrainState(),
    snapshots: loadSnapshots(),
  };
}

/** Adopts a NEWER synced copy of the evolution state (newer-wins is decided by the caller). */
export function adoptEvolutionBundle(bundle: EvolutionBundle): void {
  if (!bundle || typeof bundle !== "object") return;
  if (Array.isArray(bundle.evidence)) saveEvidence(bundle.evidence.filter((e) => Boolean(e && typeof e === "object" && typeof e.kind === "string")));
  if (Array.isArray(bundle.history)) writeRaw(HISTORY_KEY, JSON.stringify(bundle.history.slice(-HISTORY_CAP)));
  if (bundle.settings && typeof bundle.settings === "object") {
    saveEvolutionSettings({
      mode: bundle.settings.mode === "off" || bundle.settings.mode === "scheduled" || bundle.settings.mode === "autonomous" ? bundle.settings.mode : "manual",
      autoPromote: bundle.settings.autoPromote === true,
      lastAnalysisAt: typeof bundle.settings.lastAnalysisAt === "number" ? bundle.settings.lastAnalysisAt : 0,
    });
  }
  if (bundle.candidate === null || (bundle.candidate && typeof bundle.candidate === "object" && typeof bundle.candidate.id === "string")) {
    saveCandidate(bundle.candidate);
  }
  if (bundle.brain && typeof bundle.brain === "object") adoptBrainState(bundle.brain, bundle.snapshots ?? []);
}
