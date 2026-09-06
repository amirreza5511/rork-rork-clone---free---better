import type { LucideIcon } from "lucide-react";
import { Brain, Settings, Sparkles, Store } from "lucide-react";

import { TiltCard } from "@/components/deepmind/TiltCard";

interface ComingSoonConfig {
  icon: LucideIcon;
  title: string;
  phase: number;
  description: string;
  bullets: string[];
}

const CONFIGS: Record<string, ComingSoonConfig> = {
  mcp: {
    icon: Store,
    title: "MCP Store",
    phase: 4,
    description:
      "A live directory of free and paid MCP servers pulled from GitHub and public registries — one-click connect, tool listings, and guided local setup.",
    bullets: [
      "Browse hundreds of MCPs by category",
      "See stars, descriptions, and available tools",
      "One-click connect for remote servers",
      "Add any custom MCP by URL",
    ],
  },
  skills: {
    icon: Sparkles,
    title: "Skills",
    phase: 4,
    description:
      "Reusable instruction packs the AI follows every time it builds — write once, toggle per project. Ships with a starter library you can customize.",
    bullets: [
      "Create, edit, duplicate, toggle skills",
      "Starter set of built-in skills",
      "Per-project skill activation",
      "Auto-improved badge for AI-updated skills",
    ],
  },
  memory: {
    icon: Brain,
    title: "Memory",
    phase: 5,
    description:
      "Everything the AI learns about you across projects — style preferences, colors, patterns — as editable cards, plus the self-improvement Learning Log.",
    bullets: [
      "Editable preference cards",
      "Cross-project long-term memory",
      "Learning log with one-tap undo",
      "Self-improving skills over time",
    ],
  },
  settings: {
    icon: Settings,
    title: "Connections & Settings",
    phase: 3,
    description:
      "Link GitHub and Supabase, manage MCP servers, add paid API keys to the vault, and set up local AI on this machine with a guided wizard.",
    bullets: [
      "GitHub push with commit history",
      "Supabase database hookup",
      "Paid API vault (OpenAI, Claude, ElevenLabs…)",
      "Local AI setup wizard (Ollama / LM Studio)",
    ],
  },
};

export default function ComingSoonPage({ pageKey }: { pageKey: keyof typeof CONFIGS }) {
  const config = CONFIGS[pageKey];
  const Icon = config.icon;

  return (
    <div className="relative flex min-h-full items-center justify-center p-6">
      <div className="grid-horizon pointer-events-none absolute inset-0" />
      <TiltCard className="w-full max-w-lg rounded-3xl" intensity={4}>
        <div className="panel-glass animate-fade-up rounded-3xl border border-border p-8 text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
            <Icon className="h-6 w-6 text-primary" />
          </div>
          <div className="mb-2 inline-block rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent">
            Arrives in Phase {config.phase}
          </div>
          <h1 className="font-display mb-3 text-xl font-bold">{config.title}</h1>
          <p className="mb-6 text-sm leading-relaxed text-muted-foreground">{config.description}</p>
          <ul className="space-y-2 text-left">
            {config.bullets.map((bullet) => (
              <li key={bullet} className="flex items-center gap-2.5 text-[13px] text-foreground/80">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-r from-cyan-400 to-violet-500" />
                {bullet}
              </li>
            ))}
          </ul>
        </div>
      </TiltCard>
    </div>
  );
}
