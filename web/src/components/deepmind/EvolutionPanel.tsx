import { Check, ClipboardCopy, Dna, FlaskConical, History, Loader2, RotateCcw, Search, Shield, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import type { BrainConfig } from "@/lib/brainConfig";
import {
  activeBrainConfig,
  BRAIN_KEY_LABELS,
  diffConfigs,
  loadBrainState,
  loadSnapshots,
  promoteConfig,
  restoreSnapshot,
} from "@/lib/brainConfig";
import type { Candidate, ImprovementProposal, Weakness } from "@/lib/selfImprove";
import {
  approveCandidate,
  benchmarkConfigs,
  buildApprovalReport,
  buildRorkInstruction,
  buildWeaknessBacklog,
  candidateActive,
  createCandidate,
  loadCandidate,
  loadEvidence,
  loadEvolutionSettings,
  loadHistory,
  MAX_REPAIR_ATTEMPTS,
  planProposals,
  readyForApproval,
  recordHistory,
  rejectCandidate,
  requestRevision,
  runCandidateChecks,
  samplesFromEvidence,
  saveCandidate,
  saveEvolutionSettings,
  shouldAutoAnalyze,
} from "@/lib/selfImprove";
import { loadProjectMemory } from "@/lib/projectMemory";
import { loadQueue } from "@/lib/promptQueue";
import { cn } from "@/lib/utils";

const STATUS_META: Record<Candidate["status"], { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-500/15 text-slate-300" },
  testing: { label: "Testing", cls: "bg-cyan-500/15 text-cyan-300" },
  "awaiting-approval": { label: "Needs approval", cls: "bg-amber-500/15 text-amber-300" },
  promoted: { label: "Promoted", cls: "bg-emerald-500/15 text-emerald-300" },
  rejected: { label: "Rejected", cls: "bg-zinc-500/15 text-zinc-400" },
  failed: { label: "Failed", cls: "bg-rose-500/15 text-rose-300" },
};

const SEV_CLS: Record<Weakness["severity"], string> = {
  high: "bg-rose-500/15 text-rose-300",
  medium: "bg-amber-500/15 text-amber-300",
  low: "bg-sky-500/15 text-sky-300",
};

interface EvolutionPanelProps {
  projectId: string;
  busy: boolean;
  /** Called after any evolution state change (lets the workspace push v4 sync). */
  onStateChanged?: () => void;
}

/**
 * Self-Improvement dashboard (Phase 6). Everything here is driven by the
 * selfImprove + brainConfig engines: real recorded evidence, real measured
 * benchmarks, explicit approval before any promotion.
 */
export function EvolutionPanel({ projectId, busy, onStateChanged }: EvolutionPanelProps) {
  const [open, setOpen] = useState<boolean>(false);
  const [tick, setTick] = useState<number>(0);
  const [proposals, setProposals] = useState<ImprovementProposal[]>([]);
  const [analyzed, setAnalyzed] = useState<boolean>(false);
  const [selectedKeys, setSelectedKeys] = useState<(keyof BrainConfig)[]>([]);
  const [showSnapshots, setShowSnapshots] = useState<boolean>(false);

  const refresh = useCallback(() => {
    setTick((t) => t + 1);
    onStateChanged?.();
  }, [onStateChanged]);

  const brain = useMemo(() => loadBrainState(), [tick]);
  const evidence = useMemo(() => loadEvidence(), [tick]);
  const backlog = useMemo(() => buildWeaknessBacklog(evidence), [evidence]);
  const candidate = useMemo(() => loadCandidate(), [tick]);
  const history = useMemo(() => loadHistory(), [tick]);
  const settings = useMemo(() => loadEvolutionSettings(), [tick]);
  const snapshots = useMemo(() => loadSnapshots(), [tick]);

  const analyze = useCallback(() => {
    const next = planProposals(buildWeaknessBacklog(loadEvidence()), activeBrainConfig(), loadHistory());
    setProposals(next);
    setAnalyzed(true);
    saveEvolutionSettings({ ...loadEvolutionSettings(), lastAnalysisAt: Date.now() });
    refresh();
  }, [refresh]);

  /** Scheduled / autonomous modes trigger analysis automatically — promotion still needs approval. */
  useEffect(() => {
    const s = loadEvolutionSettings();
    if (s.mode === "off" || s.mode === "manual") return;
    const eventsSince = loadEvidence().filter((e) => e.at > s.lastAnalysisAt).length;
    if (shouldAutoAnalyze(s, Date.now(), eventsSince)) analyze();
  }, [analyze, tick]);

  const draftCandidate = (proposal: ImprovementProposal) => {
    const res = createCandidate(proposal, activeBrainConfig(), loadBrainState().version, loadCandidate());
    if (!res.ok) {
      toast.error("error" in res ? res.error : "Could not draft the candidate");
      return;
    }
    saveCandidate(res.candidate);
    setProposals((prev) => prev.filter((p) => p.id !== proposal.id));
    refresh();
  };

  /** Runs static checks + real benchmarks; result decides awaiting-approval or failed. */
  const testCandidate = () => {
    const c = loadCandidate();
    if (!c || c.status !== "draft") return;
    const stable = activeBrainConfig();
    const checks = runCandidateChecks(c, stable);
    const queuePrompts = loadQueue(projectId)
      .items.map((i) => i.prompt)
      .slice(-10);
    const benchmarks =
      c.proposal.track === "config" && c.config
        ? benchmarkConfigs(stable, c.config, {
            memory: loadProjectMemory(projectId),
            prompts: queuePrompts.length > 0 ? queuePrompts : ["improve the app", "fix the layout", "add a feature"],
            ...samplesFromEvidence(loadEvidence()),
          })
        : [];
    let next: Candidate = {
      ...c,
      status: "testing",
      checks,
      benchmarks,
      logs: [...c.logs, `${new Date().toISOString()} checks: ${checks.filter((k) => k.pass).length}/${checks.length} passed, ${benchmarks.length} benchmark(s) measured`],
    };
    const gate = readyForApproval(next);
    next = gate.ready
      ? { ...next, status: "awaiting-approval", logs: [...next.logs, `${new Date().toISOString()} ready for approval — ${gate.reason}`] }
      : { ...next, status: "failed", decidedAt: Date.now(), decisionNote: gate.reason, logs: [...next.logs, `${new Date().toISOString()} failed gate — ${gate.reason}`] };
    if (next.status === "failed") {
      recordHistory({ signature: next.proposal.signature, title: next.proposal.title, outcome: "failed", evidenceCount: next.proposal.evidenceCount, note: gate.reason });
    }
    saveCandidate(next);
    // Auto-promotion — only if the user explicitly enabled it, config track only.
    if (next.status === "awaiting-approval" && loadEvolutionSettings().autoPromote && next.proposal.track === "config") {
      decide("approve", next);
      toast.info("Auto-promotion is ON — candidate promoted after passing the gate");
      return;
    }
    refresh();
  };

  const decide = (action: "approve" | "approve-selected" | "revise" | "reject", cand?: Candidate) => {
    const c = cand ?? loadCandidate();
    if (!c || c.status !== "awaiting-approval") return;
    const before = loadBrainState().version;
    if (action === "approve" || action === "approve-selected") {
      const keys = action === "approve-selected" ? selectedKeys : undefined;
      const { candidate: decided, patch } = approveCandidate(c, keys);
      if (c.proposal.track === "config" && patch && Object.keys(patch).length > 0) {
        const res = promoteConfig(patch, `Before "${c.proposal.title}"`);
        if (!res.ok) {
          toast.error(`Promotion rejected: ${"errors" in res ? res.errors.join("; ") : "invalid patch"}`);
          return;
        }
        recordHistory({
          signature: c.proposal.signature,
          title: c.proposal.title,
          outcome: "promoted",
          evidenceCount: c.proposal.evidenceCount,
          stableVersionBefore: before,
          stableVersionAfter: res.state.version,
          note: decided.decisionNote,
        });
        toast.success(`Promoted to Stable v${res.state.version} — previous config snapshotted`);
      } else {
        recordHistory({
          signature: c.proposal.signature,
          title: c.proposal.title,
          outcome: "prepared-source",
          evidenceCount: c.proposal.evidenceCount,
          note: "source proposal approved — apply via Rork; NOT live until applied",
        });
        toast.success("Source proposal approved — apply it via Rork (not live until then)");
      }
      saveCandidate(decided);
    } else if (action === "revise") {
      const note = window.prompt("What should the revision change?") ?? "";
      if (!note.trim()) return;
      const revised = requestRevision(c, note.trim());
      if (revised.status === "failed") {
        recordHistory({ signature: c.proposal.signature, title: c.proposal.title, outcome: "failed", evidenceCount: c.proposal.evidenceCount, note: revised.decisionNote });
        toast.error(`Revision limit (${MAX_REPAIR_ATTEMPTS}) exceeded — candidate failed`);
      }
      saveCandidate(revised);
    } else {
      const reason = window.prompt("Why reject? (recorded so the same idea isn't retried)") ?? "rejected by user";
      const rejected = rejectCandidate(c, reason);
      recordHistory({ signature: c.proposal.signature, title: c.proposal.title, outcome: "rejected", evidenceCount: c.proposal.evidenceCount, note: reason });
      saveCandidate(rejected);
    }
    setSelectedKeys([]);
    refresh();
  };

  const stable = brain.config;
  const active = candidateActive(candidate);
  const patchKeys = (candidate?.proposal.configPatch ? Object.keys(candidate.proposal.configPatch) : []) as (keyof BrainConfig)[];

  /** Approved source proposal — the paste-ready Rork instruction is the product. */
  const approvedSource = candidate && candidate.status === "promoted" && candidate.proposal.track === "source" ? candidate : null;
  const sourceApplied = Boolean(
    approvedSource &&
      history.some((h) => h.signature === approvedSource.proposal.signature && h.outcome === "applied-source" && h.at >= (approvedSource.decidedAt ?? 0)),
  );

  const copyInstruction = async () => {
    if (!approvedSource) return;
    try {
      await navigator.clipboard.writeText(buildRorkInstruction(approvedSource.proposal));
      toast.success("Instruction copied — paste it into Rork");
    } catch {
      toast.error("Copy failed — select the text manually");
    }
  };

  const markApplied = () => {
    const c = loadCandidate();
    if (!c || c.proposal.track !== "source" || c.status !== "promoted") return;
    recordHistory({
      signature: c.proposal.signature,
      title: c.proposal.title,
      outcome: "applied-source",
      evidenceCount: c.proposal.evidenceCount,
      note: "user confirmed the change was applied via Rork",
    });
    saveCandidate({ ...c, logs: [...c.logs, `${new Date().toISOString()} user confirmed the source change was applied via Rork`] });
    toast.success("Recorded as applied — this proposal won't be re-suggested unless its evidence keeps growing");
    refresh();
  };

  return (
    <div className="border-b border-border bg-card/40">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-card/80">
        <Dna className={cn("h-3.5 w-3.5", active ? "text-fuchsia-400" : "text-muted-foreground")} />
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Evolution</span>
        <span className="rounded-md bg-muted px-1.5 py-0.5 text-[9.5px] font-semibold text-muted-foreground">Stable v{brain.version}</span>
        {candidate && candidateActive(candidate) && (
          <span className={cn("rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold", STATUS_META[candidate.status].cls)}>{STATUS_META[candidate.status].label}</span>
        )}
        {settings.mode !== "manual" && (
          <span className="rounded-md bg-fuchsia-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase text-fuchsia-300">{settings.mode}</span>
        )}
        <span className="ml-auto text-[10px] text-muted-foreground">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="space-y-2 px-3 pb-3">
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] text-muted-foreground">
              {evidence.length} evidence event(s) · {backlog.length} weakness(es) · mode: {settings.mode}
              {settings.autoPromote ? " · auto-promote ON" : ""}
            </span>
            <button
              onClick={analyze}
              disabled={busy}
              className="ml-auto flex items-center gap-1 rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/10 px-2 py-1 text-[10.5px] font-semibold text-fuchsia-300 disabled:opacity-40"
            >
              <Search className="h-3 w-3" /> Analyze now
            </button>
          </div>

          {/* Weakness backlog */}
          {backlog.length > 0 && (
            <div className="space-y-1">
              {backlog.slice(0, 5).map((w) => (
                <div key={w.id} className="rounded-lg border border-border bg-background/60 px-2 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className={cn("rounded px-1 py-0.5 text-[8.5px] font-bold uppercase", SEV_CLS[w.severity])}>{w.severity}</span>
                    <span className="min-w-0 flex-1 truncate text-[10.5px]">{w.impact}</span>
                    <span className="shrink-0 font-mono text-[9.5px] text-muted-foreground">×{w.count} · {Math.round(w.confidence * 100)}%</span>
                  </div>
                  <p className="mt-0.5 text-[9.5px] text-muted-foreground">fix: {w.proposedFix}{w.area ? ` · area: ${w.area}` : ""}</p>
                </div>
              ))}
            </div>
          )}
          {analyzed && backlog.length === 0 && (
            <p className="rounded-lg border border-border bg-background/60 p-2 text-[10.5px] text-muted-foreground">
              No weaknesses yet — a pattern needs 3+ recorded events before it counts. Keep building; AUN watches honestly, it doesn't invent problems.
            </p>
          )}

          {/* Proposals */}
          {proposals.length > 0 && !active && (
            <div className="space-y-1">
              <p className="text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">Proposals</p>
              {proposals.slice(0, 3).map((p) => (
                <div key={p.id} className="rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 px-2 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className={cn("rounded px-1 py-0.5 text-[8.5px] font-bold uppercase", p.track === "config" ? "bg-emerald-500/15 text-emerald-300" : "bg-sky-500/15 text-sky-300")}>
                      {p.track === "config" ? "config · live" : "source · via Rork"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[10.5px] font-medium">{p.title}</span>
                    <button
                      onClick={() => draftCandidate(p)}
                      className="shrink-0 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300"
                    >
                      Draft candidate
                    </button>
                  </div>
                  <p className="mt-0.5 text-[9.5px] text-muted-foreground">{p.objective} · risk {p.risk} · {p.reason}</p>
                </div>
              ))}
            </div>
          )}

          {/* Active / decided candidate */}
          {candidate && (
            <div className={cn("rounded-lg border px-2 py-1.5", candidate.status === "awaiting-approval" ? "border-amber-500/40 bg-amber-500/5" : "border-border bg-background/60")}>
              <div className="flex items-center gap-1.5">
                <FlaskConical className="h-3 w-3 shrink-0 text-fuchsia-300" />
                <span className="min-w-0 flex-1 truncate text-[10.5px] font-medium" title={candidate.proposal.title}>{candidate.proposal.title}</span>
                <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold", STATUS_META[candidate.status].cls)}>{STATUS_META[candidate.status].label}</span>
              </div>
              <p className="mt-0.5 text-[9.5px] text-muted-foreground">
                from Stable v{candidate.baseStableVersion} · repairs {candidate.repairAttempts}/{MAX_REPAIR_ATTEMPTS} · 1 cycle at a time, no recursion
              </p>
              {candidate.status === "draft" && (
                <button
                  onClick={testCandidate}
                  disabled={busy}
                  className="mt-1 flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[10.5px] font-semibold text-cyan-300 disabled:opacity-40"
                >
                  {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <FlaskConical className="h-3 w-3" />} Run checks + benchmarks
                </button>
              )}
              {candidate.status === "awaiting-approval" && (
                <div className="mt-1 space-y-1.5">
                  <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md bg-background/70 p-1.5 font-mono text-[9px] leading-relaxed text-foreground/85">
                    {buildApprovalReport(candidate, stable)}
                  </pre>
                  {patchKeys.length > 1 && (
                    <div className="flex flex-wrap gap-1">
                      {patchKeys.map((k) => (
                        <label key={k} className="flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[9.5px] text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={selectedKeys.includes(k)}
                            onChange={(e) => setSelectedKeys((prev) => (e.target.checked ? [...prev, k] : prev.filter((x) => x !== k)))}
                          />
                          {BRAIN_KEY_LABELS[k]}
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => decide("approve")} className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-semibold text-emerald-300">
                      <Check className="h-3 w-3" /> Approve
                    </button>
                    {selectedKeys.length > 0 && (
                      <button onClick={() => decide("approve-selected")} className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-semibold text-emerald-300">
                        Approve selected ({selectedKeys.length})
                      </button>
                    )}
                    <button onClick={() => decide("revise")} className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10.5px] font-semibold text-amber-300">
                      Request revision
                    </button>
                    <button onClick={() => decide("reject")} className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[10.5px] font-semibold text-rose-300">
                      <X className="h-3 w-3" /> Reject
                    </button>
                  </div>
                </div>
              )}
              {(candidate.status === "failed" || candidate.status === "rejected" || candidate.status === "promoted") && (
                <p className="mt-1 text-[9.5px] text-muted-foreground">{candidate.decisionNote ?? ""}</p>
              )}
              {approvedSource && (
                <div className="mt-1.5 space-y-1.5 rounded-lg border border-sky-500/30 bg-sky-500/5 p-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9.5px] font-semibold uppercase tracking-wider text-sky-300">Ready-to-paste Rork instruction</span>
                    <span
                      className={cn(
                        "ml-auto rounded-md px-1.5 py-0.5 text-[9px] font-semibold",
                        sourceApplied ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300",
                      )}
                    >
                      {sourceApplied ? "✓ Applied — confirmed by you" : "NOT live — apply via Rork, then confirm"}
                    </span>
                  </div>
                  <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md bg-background/70 p-1.5 font-mono text-[9px] leading-relaxed text-foreground/85">
                    {buildRorkInstruction(approvedSource.proposal)}
                  </pre>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => void copyInstruction()}
                      className="flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[10.5px] font-semibold text-sky-300"
                    >
                      <ClipboardCopy className="h-3 w-3" /> Copy instruction
                    </button>
                    {!sourceApplied && (
                      <button
                        onClick={markApplied}
                        className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-semibold text-emerald-300"
                      >
                        <Check className="h-3 w-3" /> Mark applied (I ran it in Rork)
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* History + snapshots */}
          {history.length > 0 && (
            <div className="space-y-0.5">
              <p className="flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground"><History className="h-3 w-3" /> Learning history</p>
              {history.slice(-4).reverse().map((h) => (
                <p key={h.id} className="truncate font-mono text-[9.5px] text-muted-foreground" title={h.note}>
                  {h.outcome === "promoted" ? "✓" : h.outcome === "rolled-back" ? "⏪" : h.outcome === "prepared-source" ? "📄" : "✗"} {h.title} — {h.outcome}
                  {h.stableVersionAfter ? ` (v${h.stableVersionBefore} → v${h.stableVersionAfter})` : ""}
                </p>
              ))}
            </div>
          )}
          <button onClick={() => setShowSnapshots((s) => !s)} className="flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Shield className="h-3 w-3" /> Immutable stable snapshots ({snapshots.length}) {showSnapshots ? "▾" : "▸"}
          </button>
          {showSnapshots && snapshots.length > 0 && (
            <div className="max-h-32 space-y-0.5 overflow-y-auto">
              {snapshots.slice().reverse().map((s) => (
                <div key={s.id} className="flex items-center gap-1.5 rounded-md border border-border bg-background/60 px-2 py-1">
                  <span className="min-w-0 flex-1 truncate text-[9.5px]" title={diffConfigs(stable, s.config).map((d) => `${d.key}: ${d.to} → ${d.from}`).join(", ") || "identical to current"}>
                    v{s.version} · {s.label}
                  </span>
                  <button
                    onClick={() => {
                      const res = restoreSnapshot(s.id);
                      if (res.ok) {
                        toast.success(`Restored snapshot as Stable v${res.state.version}`);
                        refresh();
                      }
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-300"
                  >
                    <RotateCcw className="h-2.5 w-2.5" /> Restore
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="text-[9.5px] leading-relaxed text-muted-foreground/70">
            Config candidates are really promotable (they tune the live debugger gate, memory injection and queue pacing). Source proposals are prepared for Rork — never claimed live. Nothing touches Stable without your approval; every promotion snapshots the previous config immutably.
          </p>
        </div>
      )}
    </div>
  );
}
