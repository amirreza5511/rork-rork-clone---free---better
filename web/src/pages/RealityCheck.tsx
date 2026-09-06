import { AlertTriangle, CheckCircle2, Scale, ShieldCheck, XCircle } from "lucide-react";

interface RealityItem {
  title: string;
  detail: string;
}

const CAN_DO: RealityItem[] = [
  {
    title: "Web apps of every kind",
    detail:
      "Landing pages, dashboards, games, tools, forms, quizzes, shops — the same category that covers most of what people build with Rork. Multi-file HTML/CSS/JS with 22 whitelisted CDN libraries (charts, maps, 3D, animation, audio, PDF…).",
  },
  {
    title: "Self-testing and self-fixing builds",
    detail:
      "Every build runs in a sandboxed preview that reports runtime errors WITH stack traces and failed network calls, runs a smoke test, and the AI fixes its own mistakes for up to 3 rounds. A visible Errors badge lets you trigger a targeted fix with one click. White screens are detected and healed.",
  },
  {
    title: "Real long-term memory",
    detail:
      "Every chat message in every project is kept forever and searchable on the Memory page. Long conversations reach the AI as a rolling digest of the whole history, the AI maintains a per-project brief, and it auto-learns durable facts about you after every exchange — not just successful builds.",
  },
  {
    title: "Many free AI providers",
    detail:
      "Rork Cloud Claude with zero setup — honest note: it is billed to your Rork AI Cloud credits, not free money. Truly free-key providers: Gemini, Groq, Cerebras, Mistral, Cohere, NVIDIA NIM, OpenRouter — each with a Get-free-key link and model picker. Plus fully offline Ollama.",
  },
  {
    title: "Local AI — fully private",
    detail:
      "Connect Ollama and build completely offline. Your prompts never leave your machine. Rork does not offer this.",
  },
  {
    title: "Personal agents, service hub, MCP, skills, memory",
    detail:
      "Scheduled personal agents, Telegram/Discord/weather/crypto/translate tools, MCP servers, reusable skills, and long-term memory — more configurable than Rork.",
  },
  {
    title: "Your data stays yours",
    detail: "Everything is stored in your browser (localStorage) and your own GitHub/Supabase. No account, no subscription, no lock-in.",
  },
  {
    title: "GitHub power tools",
    detail: "Import any public repo or gist, push to branches with auto commit messages, publish to GitHub Pages, share as gists.",
  },
];

const WEAKER: RealityItem[] = [
  {
    title: "Model quality depends on YOUR key",
    detail:
      "Rork pays for Claude directly, so every user gets a top model. AUN uses whatever key you give it. Free models (OpenRouter free, NVIDIA NIM) are noticeably weaker and less reliable than Claude. Best free option: Google Gemini via a free AI Studio key. With a paid Anthropic key the gap mostly disappears — it's the same model.",
  },
  {
    title: "No native mobile apps",
    detail:
      "Rork builds real iOS/Android apps and ships them to the App Store. AUN builds web apps only — they run in any browser and can be installed as PWAs, but they are not native apps and cannot be submitted to app stores as-is.",
  },
  {
    title: "No cloud backend out of the box",
    detail:
      "Rork provisions servers, databases and CI for you. AUN runs in your browser; backend features (relay, hosting, Docker runs, background agents) arrive when you connect your own companion server or Supabase — both work today but need your setup.",
  },
  {
    title: "Node sandbox is newer tech with browser limits",
    detail:
      "WebContainers (real Node.js in the browser) now work in production too, via a service worker that enables the required security mode — but only in Chrome/Edge and recent Firefox, not iOS Safari, and heavy npm projects are slower than Rork's cloud machines.",
  },
  {
    title: "The tab must stay open (unless you have a server)",
    detail:
      "Scheduled agents only run while AUN is open in a browser tab. With the companion server connected, agents sync to it and keep running with the tab closed — without it, this limit stands.",
  },
];

const HONESTY_RULES: string[] = [
  "Free/Alpha models may log your prompts on the provider's side — assume anything sent to a free cloud model is not private. Only Ollama is truly private.",
  "Google tokens expire after about 1 hour and must be re-granted.",
  "Services and MCP servers blocked by browser CORS are labeled 'needs your server' — with the companion connected they are relayed through it; without it, AUN never fakes a working integration.",
  "Token/cost savings from optimization skills are estimates, never guaranteed numbers.",
  "If a feature can't work in a browser, AUN says so instead of shipping a broken button.",
];

export default function RealityCheckPage() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div className="mb-2 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20 text-primary">
          <Scale className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-wide">Reality Check</h1>
          <p className="text-sm text-muted-foreground">The honest, no-marketing comparison with Rork. This page never lies to you.</p>
        </div>
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            What AUN genuinely does well
          </h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {CAN_DO.map((item) => (
            <div key={item.title} className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-4">
              <div className="text-[14px] font-semibold text-emerald-300">{item.title}</div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-3 flex items-center gap-2">
          <XCircle className="h-4 w-4 text-rose-400" />
          <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Where Rork is stronger (the truth)
          </h2>
        </div>
        <div className="space-y-3">
          {WEAKER.map((item) => (
            <div key={item.title} className="rounded-2xl border border-rose-400/20 bg-rose-400/5 p-4">
              <div className="text-[14px] font-semibold text-rose-300">{item.title}</div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-3 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            The honesty contract
          </h2>
        </div>
        <div className="rounded-2xl border border-border bg-card/60 p-5">
          <ul className="space-y-2.5">
            {HONESTY_RULES.map((rule) => (
              <li key={rule} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted-foreground">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                {rule}
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-4 text-[12px] text-muted-foreground/70">
          This page is updated whenever a limitation is removed (e.g. once your own server unlocks background agents,
          CORS-blocked services and a Docker sandbox) — and whenever a new one is discovered.
        </p>
      </section>
    </div>
  );
}
