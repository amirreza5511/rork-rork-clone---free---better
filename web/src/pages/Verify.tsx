import { CheckCircle2, ClipboardCopy, FlaskConical, Loader2, PlayCircle, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import { loadCheckpoints } from "@/lib/checkpoints";
import { loadProjectMemory } from "@/lib/projectMemory";
import { loadQueue } from "@/lib/promptQueue";
import { loadTaskGraph } from "@/lib/agentTasks";
import { loadBrainState } from "@/lib/brainConfig";
import { loadEvidence } from "@/lib/selfImprove";
import { loadServer, serverConfigured } from "@/lib/server";
import { pullState } from "@/lib/stateSync";
import type { StepResult } from "@/lib/verifyHarness";
import {
  buildHarnessReport,
  checkAgentIsolation,
  checkCheckpointPair,
  checkDebuggerEvidenceFirst,
  checkEvolutionStores,
  checkMemoryGating,
  checkReattach,
  checkRestartSurvival,
  checkRollback,
  checkSequentialQueue,
  checkServerState,
  HARNESS_STEPS,
} from "@/lib/verifyHarness";
import { cn } from "@/lib/utils";
import { useProjects } from "@/store/ProjectsContext";

interface HealthSnapshot {
  startedAt?: number;
  version?: number;
  at: number;
}

async function fetchHealth(): Promise<HealthSnapshot> {
  const cfg = loadServer();
  const res = await fetch(`${cfg.url.replace(/\/+$/, "")}/health`, {
    headers: { Authorization: `Bearer ${cfg.token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`health ${res.status}`);
  const data = (await res.json()) as { startedAt?: number; version?: number };
  return { startedAt: data.startedAt, version: data.version, at: Date.now() };
}

const STATUS_ICON: Record<string, { icon: typeof CheckCircle2; cls: string; label: string }> = {
  pass: { icon: CheckCircle2, cls: "text-emerald-400", label: "PASS" },
  fail: { icon: XCircle, cls: "text-rose-400", label: "FAIL" },
  "waiting-user": { icon: RefreshCw, cls: "text-amber-400", label: "WAITING FOR YOU" },
  pending: { icon: FlaskConical, cls: "text-muted-foreground", label: "NOT CHECKED" },
};

/**
 * Verification room (Phase 6, Part 7) — proves Phases 1–5 against the REAL
 * engines of one real project. Every verdict shows the exact runtime evidence
 * it rests on. Two steps need your hands; the harness guides + verifies them.
 */
export default function VerifyPage() {
  const { projects } = useProjects();
  const [projectId, setProjectId] = useState<string>(projects[0]?.id ?? "");
  const [results, setResults] = useState<Map<number, StepResult>>(new Map());
  const [running, setRunning] = useState<boolean>(false);
  const [healthBefore, setHealthBefore] = useState<HealthSnapshot | null>(null);

  const project = useMemo(() => projects.find((p) => p.id === projectId) ?? null, [projects, projectId]);

  const setResult = useCallback((id: number, r: StepResult) => {
    setResults((prev) => {
      const next = new Map(prev);
      next.set(id, { ...r, checkedAt: Date.now() });
      return next;
    });
  }, []);

  /** Steps 1–7 + 10 read the real local stores. Step 8 pulls live from the companion. */
  const runStep = useCallback(
    async (id: number) => {
      if (!project) return;
      const pid = project.id;
      if (id === 1) setResult(1, checkSequentialQueue(loadQueue(pid)));
      else if (id === 2) setResult(2, checkReattach(loadQueue(pid)));
      else if (id === 3) setResult(3, checkMemoryGating(loadProjectMemory(pid)));
      else if (id === 4) setResult(4, checkCheckpointPair(loadCheckpoints(pid)));
      else if (id === 5) setResult(5, checkRollback(loadCheckpoints(pid), loadProjectMemory(pid)));
      else if (id === 6) setResult(6, checkDebuggerEvidenceFirst(project.messages, loadEvidence()));
      else if (id === 7) setResult(7, checkAgentIsolation(loadTaskGraph(pid)));
      else if (id === 8) {
        if (!serverConfigured()) {
          setResult(8, { status: "fail", evidence: ["companion not configured — Settings → My Server"] });
          return;
        }
        const kinds = ["queue", "memory", "checkpoints", "tasks", "evolution"] as const;
        const pulls: { kind: string; present: boolean; updatedAt?: number }[] = [];
        for (const kind of kinds) {
          try {
            const env = await pullState<unknown>(pid, kind);
            pulls.push({ kind, present: env !== null, updatedAt: env?.updatedAt });
          } catch {
            pulls.push({ kind, present: false });
          }
        }
        setResult(8, checkServerState(pulls));
      } else if (id === 9) {
        if (!serverConfigured()) {
          setResult(9, { status: "fail", evidence: ["companion not configured — Settings → My Server"] });
          return;
        }
        try {
          const after = await fetchHealth();
          let statePresent = false;
          try {
            statePresent = (await pullState<unknown>(pid, "queue")) !== null;
          } catch {
            statePresent = false;
          }
          setResult(9, checkRestartSurvival(healthBefore, after, statePresent));
        } catch (err) {
          setResult(9, { status: "waiting-user", evidence: [`companion unreachable right now (${String(err).slice(0, 80)}) — is it restarting?`] });
        }
      } else if (id === 10) setResult(10, checkEvolutionStores(loadEvidence(), loadBrainState().version));
    },
    [project, healthBefore, setResult],
  );

  const runAllAuto = useCallback(async () => {
    if (!project || running) return;
    setRunning(true);
    for (const step of HARNESS_STEPS) {
      // step 9 needs the manual restart flow — skipped by "run all"
      if (step.id === 9) continue;
      await runStep(step.id);
    }
    setRunning(false);
    toast.success("Auto checks completed — every verdict lists its runtime evidence");
  }, [project, running, runStep]);

  const snapshotHealth = useCallback(async () => {
    try {
      const snap = await fetchHealth();
      setHealthBefore(snap);
      setResult(9, {
        status: "waiting-user",
        evidence: [
          `health snapshot taken (process startedAt: ${snap.startedAt ? new Date(snap.startedAt).toLocaleTimeString() : "not reported — companion v4 required"})`,
          "now restart the companion process on your server, then press Verify restart",
        ],
      });
    } catch (err) {
      toast.error(`Companion unreachable: ${String(err).slice(0, 80)}`);
    }
  }, [setResult]);

  const report = useMemo(() => buildHarnessReport(results), [results]);
  const counted = useMemo(() => {
    let pass = 0;
    let fail = 0;
    for (const r of results.values()) {
      if (r.status === "pass") pass++;
      else if (r.status === "fail") fail++;
    }
    return { pass, fail };
  }, [results]);

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400/20 to-cyan-500/20">
          <ShieldCheck className="h-5 w-5 text-emerald-300" />
        </div>
        <div className="flex-1">
          <h1 className="text-lg font-semibold">Verification room</h1>
          <p className="text-xs text-muted-foreground">
            Proves Phases 1–5 with runtime evidence from the real engines — honest PASS/FAIL, never pretended. Steps 2 and 9 need your hands; the harness verifies the aftermath.
          </p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            setResults(new Map());
          }}
          className="h-9 rounded-lg border border-border bg-background px-2.5 text-[13px]"
        >
          {projects.length === 0 && <option value="">no projects yet</option>}
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          onClick={() => void runAllAuto()}
          disabled={!project || running}
          className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-[12.5px] font-semibold text-emerald-300 disabled:opacity-40"
        >
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />} Run all auto checks
        </button>
        {results.size > 0 && (
          <span className="text-[12px] text-muted-foreground">
            {counted.pass} pass · {counted.fail} fail
          </span>
        )}
        <button
          onClick={() => {
            void navigator.clipboard.writeText(report).then(() => toast.success("Report copied"));
          }}
          disabled={results.size === 0}
          className="ml-auto flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12.5px] text-muted-foreground disabled:opacity-40"
        >
          <ClipboardCopy className="h-4 w-4" /> Copy report
        </button>
      </div>

      <div className="space-y-2">
        {HARNESS_STEPS.map((step) => {
          const r = results.get(step.id);
          const meta = STATUS_ICON[r?.status ?? "pending"];
          const Icon = meta.icon;
          return (
            <div key={step.id} className={cn("rounded-xl border p-3", r?.status === "pass" ? "border-emerald-500/30 bg-emerald-500/5" : r?.status === "fail" ? "border-rose-500/30 bg-rose-500/5" : "border-border bg-card/40")}>
              <div className="flex items-center gap-2">
                <Icon className={cn("h-4 w-4 shrink-0", meta.cls)} />
                <span className="text-[13px] font-medium">
                  {step.id}. {step.title}
                </span>
                <span className={cn("ml-1 rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase", r?.status === "pass" ? "bg-emerald-500/15 text-emerald-300" : r?.status === "fail" ? "bg-rose-500/15 text-rose-300" : r?.status === "waiting-user" ? "bg-amber-500/15 text-amber-300" : "bg-muted text-muted-foreground")}>
                  {meta.label}
                </span>
                <div className="ml-auto flex shrink-0 gap-1.5">
                  {step.id === 9 && (
                    <button onClick={() => void snapshotHealth()} className="rounded-lg border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground">
                      1. Snapshot health
                    </button>
                  )}
                  <button
                    onClick={() => void runStep(step.id)}
                    disabled={!project || running}
                    className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-300 disabled:opacity-40"
                  >
                    {step.id === 9 ? "2. Verify restart" : "Check"}
                  </button>
                </div>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{step.instruction}</p>
              {r && r.evidence.length > 0 && (
                <div className="mt-1.5 space-y-0.5 rounded-lg bg-background/70 p-2 font-mono text-[10px] leading-relaxed text-foreground/80">
                  {r.evidence.map((line, i) => (
                    <div key={i} className="break-words">
                      · {line}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
