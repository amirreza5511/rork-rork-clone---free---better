import { Activity, Coins, FileSearch, Puzzle, Shrink, Trash2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { PluginSettings, UsageRecord } from "@/lib/plugins";
import { clearUsage, loadPluginSettings, loadUsage, savePluginSettings, usageByModel, usageTotals } from "@/lib/plugins";
import { cn } from "@/lib/utils";

interface PluginCard {
  key: keyof PluginSettings;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}

const PLUGIN_CARDS: PluginCard[] = [
  {
    key: "contextCompressor",
    name: "Context Compressor",
    icon: Shrink,
    description:
      "Old conversation turns are auto-summarized into a compact digest — long projects stay fast and cheap without the AI forgetting early decisions.",
  },
  {
    key: "smartContext",
    name: "Smart Context Picker",
    icon: FileSearch,
    description:
      "On big projects, only the files relevant to your request are sent to the AI (the rest are listed as unchanged) — smaller prompts, faster builds.",
  },
  {
    key: "tokenMeter",
    name: "Token / Usage Meter",
    icon: Activity,
    description:
      "Records estimated tokens in/out for every build, per provider and model — with a rough cost estimate when you build with your own paid keys.",
  },
];

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export default function PluginsPage() {
  const [settings, setSettings] = useState<PluginSettings>(() => loadPluginSettings());
  const [usage, setUsage] = useState<UsageRecord[]>(() => loadUsage());

  const totals = useMemo(() => usageTotals(usage), [usage]);
  const recent = useMemo(() => [...usage].reverse().slice(0, 12), [usage]);
  const byModel = useMemo(() => usageByModel(usage), [usage]);

  const toggle = useCallback(
    (key: keyof PluginSettings) => {
      const next = { ...settings, [key]: !settings[key] };
      setSettings(next);
      savePluginSettings(next);
      toast.success(`${next[key] ? "Enabled" : "Disabled"}`);
    },
    [settings],
  );

  const resetStats = useCallback(() => {
    clearUsage();
    setUsage([]);
    toast.success("Usage stats cleared");
  }, []);

  return (
    <div className="relative mx-auto max-w-4xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-2.5">
        <Puzzle className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-bold">Plugins</h1>
      </div>
      <p className="mb-8 max-w-2xl text-sm text-muted-foreground">
        Built-in efficiency tools that run inside every build — toggle each on or off. Token counts are estimates
        (~4 characters per token).
      </p>

      {/* Toggles */}
      <section className="mb-10 grid gap-3 sm:grid-cols-3">
        {PLUGIN_CARDS.map((card, idx) => {
          const enabled = settings[card.key];
          return (
            <button
              key={card.key}
              onClick={() => toggle(card.key)}
              className={cn(
                "panel-glass animate-fade-up flex flex-col rounded-2xl border p-4 text-left transition-colors",
                enabled ? "border-primary/40" : "border-border opacity-70 hover:opacity-100",
              )}
              style={{ animationDelay: `${idx * 50}ms` }}
            >
              <div className="mb-2 flex items-center justify-between">
                <card.icon className={cn("h-5 w-5", enabled ? "text-primary" : "text-muted-foreground")} />
                <span
                  className={cn(
                    "relative h-5 w-9 rounded-full transition-colors",
                    enabled ? "bg-primary/70" : "bg-border",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 h-4 w-4 rounded-full bg-foreground transition-all",
                      enabled ? "left-[18px]" : "left-0.5",
                    )}
                  />
                </span>
              </div>
              <div className="mb-1 text-[13.5px] font-semibold">{card.name}</div>
              <p className="text-[11.5px] leading-relaxed text-muted-foreground">{card.description}</p>
            </button>
          );
        })}
      </section>

      {/* Stats */}
      <section className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            <Coins className="h-3.5 w-3.5 text-accent" /> Usage stats · all projects
          </h2>
          {usage.length > 0 && (
            <Button variant="outline" size="sm" onClick={resetStats} className="h-7 text-[11px]">
              <Trash2 className="mr-1.5 h-3 w-3" /> Reset
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Builds", value: String(totals.builds) },
            { label: "Tokens in", value: formatTokens(totals.tokensIn) },
            { label: "Tokens out", value: formatTokens(totals.tokensOut) },
            {
              label: "Est. cost (paid keys)",
              value: totals.estCostUsd > 0 ? `$${totals.estCostUsd.toFixed(2)}` : "$0 · free",
            },
          ].map((stat) => (
            <div key={stat.label} className="panel-glass rounded-2xl border border-border p-4">
              <div className="font-display text-xl font-bold text-primary">{stat.value}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">{stat.label}</div>
            </div>
          ))}
        </div>
        {totals.builds > 0 && (
          <div className="mt-3 rounded-2xl border border-border bg-card/50 p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>
                Free builds: <span className="font-semibold text-emerald-400">{totals.freeBuilds}</span>
              </span>
              <span>
                Paid-key builds: <span className="font-semibold text-amber-400">{totals.paidBuilds}</span>
              </span>
            </div>
            <div className="flex h-2 overflow-hidden rounded-full bg-border">
              <div
                className="bg-emerald-400/80 transition-all"
                style={{ width: `${(totals.freeBuilds / totals.builds) * 100}%` }}
              />
              <div
                className="bg-amber-400/80 transition-all"
                style={{ width: `${(totals.paidBuilds / totals.builds) * 100}%` }}
              />
            </div>
          </div>
        )}
        {totals.filesTrimmedBuilds > 0 && (
          <p className="mt-2 text-[11.5px] text-muted-foreground">
            Smart Context trimmed the prompt on {totals.filesTrimmedBuilds} build{totals.filesTrimmedBuilds === 1 ? "" : "s"}.
          </p>
        )}
      </section>

      {/* Per-model breakdown (CodeBurn-style) */}
      {byModel.length > 0 && (
        <section className="panel-glass mb-6 rounded-2xl border border-border p-4">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Per model · who ate your tokens
          </h2>
          <div className="space-y-1.5">
            {byModel.map((m) => (
              <div
                key={`${m.provider}-${m.model}`}
                className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/40 px-3 py-2 text-[11.5px]"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
                  {m.provider} · {m.model}
                </span>
                <span className="shrink-0 text-muted-foreground">{m.builds} build{m.builds === 1 ? "" : "s"}</span>
                <span className="shrink-0 font-mono text-primary/90">
                  {formatTokens(m.tokensIn)} in / {formatTokens(m.tokensOut)} out
                </span>
                <span className={cn("w-14 shrink-0 text-right font-mono", m.estCostUsd > 0 ? "text-amber-400" : "text-emerald-400")}>
                  {m.estCostUsd > 0 ? `~$${m.estCostUsd.toFixed(2)}` : "free"}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10.5px] text-muted-foreground/60">
            Cost is a rough estimate (generic $3/M in, $15/M out on paid keys) — check your provider dashboard for exact billing.
          </p>
        </section>
      )}

      {/* Recent builds */}
      <section className="panel-glass rounded-2xl border border-border p-4">
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Last builds
        </h2>
        {recent.length === 0 ? (
          <p className="py-6 text-center text-[12.5px] text-muted-foreground">
            No builds recorded yet — build something and come back.
          </p>
        ) : (
          <div className="space-y-1.5">
            {recent.map((r) => (
              <div
                key={r.ts}
                className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/40 px-3 py-2 text-[11.5px]"
              >
                <span className="w-32 shrink-0 text-muted-foreground">
                  {new Date(r.ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                </span>
                <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
                  {r.provider} · {r.model}
                </span>
                <span className="shrink-0 font-mono text-primary/90">
                  {formatTokens(r.tokensIn)} in / {formatTokens(r.tokensOut)} out
                </span>
                {r.filesSent < r.filesTotal && (
                  <span className="shrink-0 rounded-md border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400">
                    {r.filesSent}/{r.filesTotal} files
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="mt-6 text-center text-[11px] text-muted-foreground/60">
        Honest note: prompt caching happens automatically on providers that support it (like Anthropic) — there is no
        browser-side switch for it, so it is not shown as a toggle here.
      </p>
    </div>
  );
}
