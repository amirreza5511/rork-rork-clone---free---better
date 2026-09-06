import { Activity, GitCommitVertical, History, RotateCcw, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";

import type { CheckpointStore } from "@/lib/checkpoints";
import type { DecisionTimeline } from "@/lib/decisionTimeline";
import { computeSuccessMetrics, formatDuration } from "@/lib/successMetrics";
import { cn } from "@/lib/utils";

const KIND_META: Record<string, { label: string; cls: string }> = {
  build: { label: "BUILD", cls: "bg-emerald-500/15 text-emerald-300" },
  rollback: { label: "ROLLBACK", cls: "bg-amber-500/15 text-amber-300" },
  reuse: { label: "REUSE", cls: "bg-sky-500/15 text-sky-300" },
  rejection: { label: "REJECTED", cls: "bg-rose-500/15 text-rose-300" },
  deploy: { label: "DEPLOY", cls: "bg-violet-500/15 text-violet-300" },
  bugfix: { label: "FIX", cls: "bg-orange-500/15 text-orange-300" },
  replace: { label: "REPLACE", cls: "bg-slate-500/15 text-slate-300" },
};

function timeLabel(ts: number): string {
  const d = new Date(ts);
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

interface TimelinePanelProps {
  timeline: DecisionTimeline | null;
  checkpointStore: CheckpointStore | null;
}

/**
 * Decision Timeline + Success Metrics — a real, glanceable scoreboard built
 * entirely from data AUN already records (checkpoints + logged decisions).
 * Additive sidebar panel, same compact style as Checkpoints/Memory.
 */
export function TimelinePanel({ timeline, checkpointStore }: TimelinePanelProps) {
  const [open, setOpen] = useState<boolean>(false);
  const entries = useMemo(() => (timeline ? [...timeline.entries].reverse() : []), [timeline]);
  const metrics = useMemo(() => {
    if (!checkpointStore || !timeline) return null;
    return computeSuccessMetrics(checkpointStore, timeline);
  }, [checkpointStore, timeline]);

  return (
    <div className="border-b border-border bg-card/40">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-card/80"
      >
        <History className={cn("h-3.5 w-3.5", entries.length > 0 ? "text-violet-400" : "text-muted-foreground")} />
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Timeline & Metrics</span>
        {entries.length > 0 && (
          <span className="rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-violet-300">
            {entries.length}
          </span>
        )}
        <span className="ml-auto text-[10px] text-muted-foreground">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="space-y-2 px-3 pb-3">
          {metrics && (
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-background/60 p-2">
              <div className="flex items-center gap-1">
                <Activity className="h-3 w-3 text-emerald-400" />
                <span className="text-[10px] text-muted-foreground">First-try success</span>
                <span className="ml-auto text-[11px] font-semibold">
                  {metrics.totalBuilds > 0 ? `${Math.round(metrics.firstTrySuccessRate * 100)}%` : "—"}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <GitCommitVertical className="h-3 w-3 text-sky-400" />
                <span className="text-[10px] text-muted-foreground">Builds</span>
                <span className="ml-auto text-[11px] font-semibold">{metrics.totalBuilds}</span>
              </div>
              <div className="flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-violet-400" />
                <span className="text-[10px] text-muted-foreground">Reused work</span>
                <span className="ml-auto text-[11px] font-semibold">{metrics.reuseCount}</span>
              </div>
              <div className="flex items-center gap-1">
                <RotateCcw className="h-3 w-3 text-amber-400" />
                <span className="text-[10px] text-muted-foreground">Rollbacks</span>
                <span className="ml-auto text-[11px] font-semibold">{metrics.rollbackCount}</span>
              </div>
              {metrics.avgBuildMs !== null && (
                <div className="col-span-2 flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground">Avg build time</span>
                  <span className="ml-auto text-[11px] font-semibold">{formatDuration(metrics.avgBuildMs)}</span>
                </div>
              )}
            </div>
          )}

          {entries.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-2 text-[11px] leading-relaxed text-muted-foreground">
              Empty — every build, rollback, or reused solution logs a "why" entry here as it happens.
            </p>
          ) : (
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {entries.map((e) => {
                const meta = KIND_META[e.kind] ?? { label: e.kind.toUpperCase(), cls: "bg-slate-500/15 text-slate-300" };
                return (
                  <div key={e.id} className="rounded-lg border border-border bg-background/60 px-2 py-1">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("shrink-0 rounded px-1 py-0.5 text-[8.5px] font-bold", meta.cls)}>{meta.label}</span>
                      <span className="min-w-0 flex-1 truncate text-[11px]" title={e.summary}>{e.summary}</span>
                      <span className="shrink-0 text-[9.5px] text-muted-foreground">{timeLabel(e.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[10px] text-muted-foreground" title={e.reason}>{e.reason}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
