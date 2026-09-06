import {
  CalendarDays,
  Check,
  Cpu,
  Database,
  Dna,
  ExternalLink,
  Github,
  KeyRound,
  Loader2,
  Mail,
  Server,
  Unplug,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { Connections } from "@/lib/connections";
import { loadConnections, saveConnections } from "@/lib/connections";
import type { ProviderSettings, ProviderSelection } from "@/lib/providers";
import { FREE_KEY_PROVIDERS, availableProviders, loadProviderSettings, saveProviderSettings, testLocalAi } from "@/lib/providers";
import type { GoogleSettings } from "@/lib/google";
import { connectGoogle, disconnectGoogle, googleConnected, loadGoogle, saveGoogle } from "@/lib/google";
import { cn } from "@/lib/utils";
import { validateToken } from "@/services/github";
import type { ServerConfig, ServerHealth } from "@/lib/server";
import { INSTALL_COMMAND, loadServer, pingServer, saveServer, updateCompanionRemotely } from "@/lib/server";
import type { EvolutionMode, EvolutionSettings } from "@/lib/selfImprove";
import { loadEvolutionSettings, saveEvolutionSettings } from "@/lib/selfImprove";

export default function SettingsPage() {
  const [conns, setConns] = useState<Connections>(() => loadConnections());
  const [githubInput, setGithubInput] = useState<string>("");
  const [supaUrl, setSupaUrl] = useState<string>(conns.supabaseUrl);
  const [supaKey, setSupaKey] = useState<string>(conns.supabaseAnonKey);
  const [checking, setChecking] = useState<boolean>(false);

  const [providers, setProviders] = useState<ProviderSettings>(() => loadProviderSettings());
  const [evo, setEvo] = useState<EvolutionSettings>(() => loadEvolutionSettings());
  const [testingLocal, setTestingLocal] = useState<boolean>(false);
  const [localModels, setLocalModels] = useState<string[]>([]);
  const [online, setOnline] = useState<boolean>(typeof navigator === "undefined" ? true : navigator.onLine);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  const persist = useCallback((next: Connections) => {
    setConns(next);
    saveConnections(next);
  }, []);

  const persistProviders = useCallback((next: ProviderSettings) => {
    setProviders(next);
    saveProviderSettings(next);
  }, []);

  const setVault = useCallback(
    (patch: Partial<ProviderSettings["vault"]>) => {
      persistProviders({ ...providers, vault: { ...providers.vault, ...patch } });
    },
    [providers, persistProviders],
  );

  const connectGithub = useCallback(async () => {
    const token = githubInput.trim();
    if (!token) return;
    setChecking(true);
    try {
      const { login } = await validateToken(token);
      persist({ ...conns, githubToken: token, githubUser: login });
      setGithubInput("");
      toast.success(`GitHub connected as @${login}`);
    } catch {
      toast.error("Token rejected — check it has the 'repo' scope");
    } finally {
      setChecking(false);
    }
  }, [githubInput, conns, persist]);

  const disconnectGithub = useCallback(() => {
    persist({ ...conns, githubToken: "", githubUser: "" });
    toast.success("GitHub disconnected");
  }, [conns, persist]);

  const saveSupabase = useCallback(() => {
    const url = supaUrl.trim().replace(/\/+$/, "");
    const key = supaKey.trim();
    if (url && !/^https:\/\/.+\.supabase\.co$/.test(url)) {
      toast.error("URL should look like https://xxxx.supabase.co");
      return;
    }
    persist({ ...conns, supabaseUrl: url, supabaseAnonKey: key });
    toast.success(url ? "Supabase connected" : "Supabase disconnected");
  }, [supaUrl, supaKey, conns, persist]);

  const runLocalTest = useCallback(async () => {
    setTestingLocal(true);
    setLocalModels([]);
    const result = await testLocalAi(providers.localAi.baseUrl);
    setTestingLocal(false);
    if (result.ok) {
      setLocalModels(result.models);
      if (result.models.length > 0 && !providers.localAi.model) {
        persistProviders({ ...providers, localAi: { ...providers.localAi, model: result.models[0] } });
      }
      toast.success(`Connected — ${result.models.length} model(s) found`);
    } else {
      toast.error(result.error ?? "Connection failed");
    }
  }, [providers, persistProviders]);

  const [server, setServer] = useState<ServerConfig>(() => loadServer());
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [serverTesting, setServerTesting] = useState<boolean>(false);
  const [serverUpdating, setServerUpdating] = useState<boolean>(false);

  const updateServer = useCallback(async () => {
    saveServer(server);
    setServerUpdating(true);
    const result = await updateCompanionRemotely();
    setServerUpdating(false);
    if (result.ok) {
      toast.success(result.message);
      setServerHealth(await pingServer());
    } else {
      toast.error(result.message, { duration: 9000 });
    }
  }, [server]);

  const testServer = useCallback(async () => {
    saveServer(server);
    setServerTesting(true);
    const health = await pingServer();
    setServerHealth(health);
    setServerTesting(false);
    if (health.ok) toast.success(`Server connected — docker ${health.docker ? "✓" : "✗"}, yt-dlp ${health.ytdlp ? "✓" : "✗"}`);
    else toast.error(health.error ?? "Server unreachable");
  }, [server]);

  const [google, setGoogle] = useState<GoogleSettings>(() => loadGoogle());
  const [googleBusy, setGoogleBusy] = useState<boolean>(false);
  const googleActive = googleConnected();

  const handleGoogleConnect = useCallback(async () => {
    setGoogleBusy(true);
    try {
      const email = await connectGoogle(google.clientId);
      setGoogle(loadGoogle());
      toast.success(`Google connected${email ? ` as ${email}` : ""} — the AI can now use Gmail & Calendar`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setGoogleBusy(false);
    }
  }, [google.clientId]);

  const handleGoogleDisconnect = useCallback(() => {
    disconnectGoogle();
    setGoogle(loadGoogle());
    toast.success("Google disconnected");
  }, []);

  const providerList = availableProviders(providers);
  const inputClass =
    "w-full rounded-xl border border-input bg-card px-3 py-2 font-mono text-[13px] outline-none focus:border-primary/50";

  return (
    <div className="relative mx-auto max-w-3xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-3">
        <h1 className="font-display text-2xl font-bold">Connections</h1>
        <span
          className={cn(
            "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
            online
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border-amber-500/30 bg-amber-500/10 text-amber-400",
          )}
        >
          {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          {online ? "Online" : "Offline — builds use Local AI"}
        </span>
      </div>
      <p className="mb-8 text-sm text-muted-foreground">
        Link services once — every project can use them. All keys are stored only on this device.
      </p>

      {/* AI provider picker */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-6">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
            <Cpu className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold">Build engine</h2>
            <p className="text-xs text-muted-foreground">Which AI builds your apps — Rork Cloud works with zero setup but spends Rork credits; free-key providers cost nothing</p>
          </div>
        </div>
        <div className="space-y-1.5">
          {providerList.map((p) => (
            <button
              key={p.id}
              disabled={!p.ready}
              onClick={() => {
                persistProviders({ ...providers, selection: p.id as ProviderSelection });
                toast.success(`Build engine: ${p.label}`);
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition-colors",
                providers.selection === p.id
                  ? "border-primary/50 bg-primary/10 text-foreground"
                  : "border-border text-muted-foreground hover:border-primary/25",
                !p.ready && "cursor-not-allowed opacity-45",
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  providers.selection === p.id ? "bg-primary shadow-[0_0_8px_hsl(187_100%_55%/0.8)]" : "bg-border",
                )}
              />
              <span className="flex-1">{p.label}</span>
              {p.paid && (
                <span className="rounded-md border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-400">
                  Paid
                </span>
              )}
              {!p.ready && <span className="text-[10px] uppercase tracking-wider">needs setup below</span>}
            </button>
          ))}
        </div>
      </section>

      {/* Self-Improvement (Phase 6) */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-6" style={{ animationDelay: "40ms" }}>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-400/20 to-violet-500/20">
            <Dna className="h-5 w-5 text-fuchsia-300" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold">Self-Improvement</h2>
            <p className="text-xs text-muted-foreground">How AUN analyzes its own weaknesses — promotion to Stable ALWAYS needs your approval unless you explicitly enable auto-promotion</p>
          </div>
        </div>
        <div className="space-y-1.5">
          {(
            [
              { id: "off", label: "OFF — no observation, no analysis" },
              { id: "manual", label: "Manual (default) — observe passively; you press Analyze in the Evolution panel" },
              { id: "scheduled", label: "Scheduled — analyze automatically once a week" },
              { id: "autonomous", label: "Autonomous — analyze after every 10 new evidence events" },
            ] as { id: EvolutionMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => {
                const next = { ...evo, mode: m.id };
                setEvo(next);
                saveEvolutionSettings(next);
                toast.success(`Self-improvement mode: ${m.id}`);
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition-colors",
                evo.mode === m.id ? "border-fuchsia-400/50 bg-fuchsia-400/10 text-foreground" : "border-border text-muted-foreground hover:border-fuchsia-400/25",
              )}
            >
              <span className={cn("h-2 w-2 rounded-full", evo.mode === m.id ? "bg-fuchsia-400 shadow-[0_0_8px_hsl(292_84%_61%/0.8)]" : "bg-border")} />
              <span className="flex-1">{m.label}</span>
            </button>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2.5 rounded-xl border border-border px-3.5 py-2.5 text-[13px]">
          <input
            type="checkbox"
            checked={evo.autoPromote}
            onChange={(e) => {
              const next = { ...evo, autoPromote: e.target.checked };
              setEvo(next);
              saveEvolutionSettings(next);
              toast[e.target.checked ? "warning" : "success"](e.target.checked ? "Auto-promotion ON — passing config candidates promote without asking" : "Auto-promotion OFF — every promotion asks you first");
            }}
          />
          <span className="flex-1">
            Auto-promote passing <b>config</b> candidates (OFF by default — source proposals ALWAYS need manual approval)
          </span>
        </label>
      </section>

      {/* Local AI */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-6" style={{ animationDelay: "60ms" }}>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
            <Cpu className="h-5 w-5 text-accent" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold">Local AI — Ollama / LM Studio</h2>
            <p className="text-xs text-muted-foreground">
              Free open-source models on this machine — keeps building even with zero internet
            </p>
          </div>
          {providers.localAi.model && (
            <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
              <Check className="h-3 w-3" /> {providers.localAi.model}
            </span>
          )}
        </div>

        <ol className="mb-4 space-y-1.5 text-[13px] text-muted-foreground">
          <li>
            1. Install{" "}
            <a href="https://ollama.com/download" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              Ollama <ExternalLink className="h-3 w-3" />
            </a>{" "}
            (or{" "}
            <a href="https://lmstudio.ai" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              LM Studio <ExternalLink className="h-3 w-3" />
            </a>
            )
          </li>
          <li>
            2. Ollama: run these two commands in a terminal, then keep it open:
            <code className="mt-1 block rounded-lg bg-card px-3 py-2 font-mono text-[12px] text-foreground">
              ollama pull qwen2.5-coder:7b
              <br />
              OLLAMA_ORIGINS=&quot;*&quot; ollama serve
            </code>
            <span className="text-[11.5px]">
              (Windows PowerShell: <code className="font-mono">$env:OLLAMA_ORIGINS=&quot;*&quot;; ollama serve</code> — the ORIGINS part lets this
              browser page talk to it)
            </span>
          </li>
          <li>3. LM Studio: load a model, open the Developer tab, start the server (default port 1234) and enable CORS</li>
          <li>4. Hit "Test connection" — models found on the server appear below</li>
        </ol>

        <div className="mb-2 flex gap-2">
          <input
            value={providers.localAi.baseUrl}
            onChange={(e) => persistProviders({ ...providers, localAi: { ...providers.localAi, baseUrl: e.target.value } })}
            placeholder="http://localhost:11434"
            className={cn(inputClass, "flex-1")}
          />
          <Button onClick={() => void runLocalTest()} disabled={testingLocal}>
            {testingLocal ? <Loader2 className="h-4 w-4 animate-spin" /> : "Test connection"}
          </Button>
        </div>
        {localModels.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {localModels.map((m) => (
              <button
                key={m}
                onClick={() => {
                  persistProviders({ ...providers, localAi: { ...providers.localAi, model: m } });
                  toast.success(`Local model: ${m}`);
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors",
                  providers.localAi.model === m
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:border-primary/25",
                )}
              >
                {m}
              </button>
            ))}
          </div>
        )}
        <p className="mt-3 text-[11.5px] text-muted-foreground/70">
          Honest note: local models are weaker than the Rork Cloud AI — great for offline, simpler apps. Tool calling
          (web search, MCP) is cloud-only.
        </p>
      </section>

      {/* My Server (Hetzner companion) */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-6" style={{ animationDelay: "100ms" }}>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
            <Server className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold">My Server (companion)</h2>
            <p className="text-xs text-muted-foreground">
              Your own server (e.g. Hetzner) unlocks: CORS relay, background agents, publish to your domain, Docker sandbox, yt-dlp
            </p>
          </div>
          <span
            className={cn(
              "h-2.5 w-2.5 rounded-full",
              serverHealth?.ok ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" : "bg-border",
            )}
          />
        </div>
        <div className="flex gap-2">
          <input
            value={server.url}
            onChange={(e) => setServer({ ...server, url: e.target.value.trim() })}
            placeholder="https://your-server.example.com:8787"
            className={cn(inputClass, "flex-[2]")}
          />
          <input
            type="password"
            value={server.token}
            onChange={(e) => setServer({ ...server, token: e.target.value.trim() })}
            placeholder="AUN_TOKEN secret"
            className={cn(inputClass, "flex-1")}
          />
          <Button onClick={() => void testServer()} disabled={serverTesting || !server.url || !server.token} className="shrink-0">
            {serverTesting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Test & Save"}
          </Button>
        </div>
        {serverHealth && !serverHealth.ok && (
          <p className="mt-2 text-[11.5px] text-rose-400">{serverHealth.error}</p>
        )}
        {serverHealth?.ok && (
          <p className="mt-2 text-[11.5px] text-emerald-400">
            Connected · v{serverHealth.version ?? "3"} · Docker sandbox {serverHealth.docker ? "available" : "not installed (apt install docker.io)"} · yt-dlp{" "}
            {serverHealth.ytdlp ? "available" : "not installed (pip install yt-dlp)"} · {serverHealth.agents} agent(s) synced
          </p>
        )}
        <div className="mt-3 flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void updateServer()}
            disabled={serverUpdating || !server.url || !server.token}
            className="h-8 text-[12px]"
          >
            {serverUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update companion remotely"}
          </Button>
          <span className="text-[10.5px] leading-relaxed text-muted-foreground/70">
            Pushes this deployment's companion to your server via its /update endpoint (v6+), then verifies the restart. Honest note: a
            v3–v5 companion has no /update endpoint — the first v6 install must be manual; every update after that is one click here.
          </span>
        </div>
        <div className="mt-3 rounded-xl border border-border bg-background/50 p-3">
          <div className="mb-1 text-[11px] font-semibold text-muted-foreground">Install on your server (Node 18+):</div>
          <div className="flex items-start gap-2">
            <code className="min-w-0 flex-1 break-all font-mono text-[10.5px] leading-relaxed text-primary/90">{INSTALL_COMMAND}</code>
            <Button
              variant="outline"
              size="sm"
              className="h-6 shrink-0 text-[10px]"
              onClick={() => {
                void navigator.clipboard.writeText(INSTALL_COMMAND);
                toast.success("Install command copied");
              }}
            >
              Copy
            </Button>
          </div>
          <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground/70">
            The companion file also lives in this project at <span className="font-mono">companion/aun-companion.mjs</span> — push the project
            to GitHub and point the curl URL at your repo's raw file. Honest note: if AUN runs on HTTPS, the companion must be behind HTTPS too
            (Caddy makes this a 2-line config).
          </p>
        </div>
      </section>

      {/* Paid API vault */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-6" style={{ animationDelay: "120ms" }}>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
            <KeyRound className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold">Paid API vault (optional)</h2>
            <p className="text-xs text-muted-foreground">
              Your own keys — build with your provider, and generated apps can use these services too
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-[12px] font-semibold">OpenAI</label>
            <div className="flex gap-2">
              <input
                type="password"
                value={providers.vault.openaiKey}
                onChange={(e) => setVault({ openaiKey: e.target.value.trim() })}
                placeholder="sk-…"
                className={cn(inputClass, "flex-[2]")}
              />
              <input
                value={providers.vault.openaiModel}
                onChange={(e) => setVault({ openaiModel: e.target.value.trim() })}
                placeholder="gpt-4o"
                className={cn(inputClass, "flex-1")}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold">Anthropic (Claude)</label>
            <div className="flex gap-2">
              <input
                type="password"
                value={providers.vault.anthropicKey}
                onChange={(e) => setVault({ anthropicKey: e.target.value.trim() })}
                placeholder="sk-ant-…"
                className={cn(inputClass, "flex-[2]")}
              />
              <input
                value={providers.vault.anthropicModel}
                onChange={(e) => setVault({ anthropicModel: e.target.value.trim() })}
                placeholder="claude-sonnet-4-20250514"
                className={cn(inputClass, "flex-1")}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold">
              Google Gemini — free API key from{" "}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                aistudio.google.com <ExternalLink className="h-3 w-3" />
              </a>
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={providers.vault.geminiKey}
                onChange={(e) => setVault({ geminiKey: e.target.value.trim() })}
                placeholder="AIza…"
                className={cn(inputClass, "flex-[2]")}
              />
              <input
                value={providers.vault.geminiModel}
                onChange={(e) => setVault({ geminiModel: e.target.value.trim() })}
                placeholder="gemini-2.5-flash"
                className={cn(inputClass, "flex-1")}
              />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground/70">
              Google AI Studio has a real free tier (no card needed). Good picks: gemini-2.5-flash (fast, generous free
              quota), gemini-2.5-pro (smarter, smaller quota).
            </p>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold">
              NVIDIA NIM — free API key from{" "}
              <a
                href="https://build.nvidia.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                build.nvidia.com <ExternalLink className="h-3 w-3" />
              </a>
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={providers.vault.nvidiaKey}
                onChange={(e) => setVault({ nvidiaKey: e.target.value.trim() })}
                placeholder="nvapi-…"
                className={cn(inputClass, "flex-[2]")}
              />
              <input
                value={providers.vault.nvidiaModel}
                onChange={(e) => setVault({ nvidiaModel: e.target.value.trim() })}
                placeholder="moonshotai/kimi-k2-instruct"
                className={cn(inputClass, "flex-1")}
              />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground/70">
              Sign up free at build.nvidia.com → pick a model → Get API Key. Strong free coding models: moonshotai/kimi-k2-instruct,
              qwen/qwen2.5-coder-32b-instruct, deepseek-ai/deepseek-r1.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold">
              OpenRouter — free key from{" "}
              <a
                href="https://openrouter.ai/keys"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                openrouter.ai/keys <ExternalLink className="h-3 w-3" />
              </a>
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={providers.vault.openrouterKey}
                onChange={(e) => setVault({ openrouterKey: e.target.value.trim() })}
                placeholder="sk-or-…"
                className={cn(inputClass, "flex-[2]")}
              />
              <input
                value={providers.vault.openrouterModel}
                onChange={(e) => setVault({ openrouterModel: e.target.value.trim() })}
                placeholder="openrouter/free"
                className={cn(inputClass, "flex-1")}
              />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground/70">
              Free picks: openrouter/free (auto-routes across all free models), openrouter/aurora-alpha, openrouter/owl-alpha.
              Honest note: free/Alpha models log your prompts and can be slow at peak times — fine for experiments, not for private data.
            </p>
          </div>
          {FREE_KEY_PROVIDERS.map((fp) => (
            <div key={fp.id}>
              <label className="mb-1 flex items-center gap-2 text-[12px] font-semibold">
                {fp.name}
                <a
                  href={fp.keyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary hover:bg-primary/20"
                >
                  Get free key <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={providers.vault[fp.keyField]}
                  onChange={(e) => setVault({ [fp.keyField]: e.target.value.trim() })}
                  placeholder={fp.placeholder}
                  className={cn(inputClass, "flex-[2]")}
                />
                <input
                  value={providers.vault[fp.modelField]}
                  onChange={(e) => setVault({ [fp.modelField]: e.target.value.trim() })}
                  placeholder={fp.models[0]}
                  className={cn(inputClass, "flex-1")}
                />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {fp.models.map((m) => (
                  <button
                    key={m}
                    onClick={() => {
                      setVault({ [fp.modelField]: m });
                      toast.success(`${fp.name} model: ${m}`);
                    }}
                    className={cn(
                      "rounded-lg border px-2 py-0.5 font-mono text-[10.5px] transition-colors",
                      providers.vault[fp.modelField] === m
                        ? "border-primary/50 bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/25",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground/70">{fp.note}</p>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[12px] font-semibold">ElevenLabs (voice, for generated apps)</label>
              <input
                type="password"
                value={providers.vault.elevenlabsKey}
                onChange={(e) => setVault({ elevenlabsKey: e.target.value.trim() })}
                placeholder="API key"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-semibold">Suno (music, for generated apps)</label>
              <input
                type="password"
                value={providers.vault.sunoKey}
                onChange={(e) => setVault({ sunoKey: e.target.value.trim() })}
                placeholder="API key"
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold">Custom provider (any OpenAI-compatible API)</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={providers.vault.customName}
                onChange={(e) => setVault({ customName: e.target.value })}
                placeholder="Name (e.g. Groq)"
                className={inputClass}
              />
              <input
                value={providers.vault.customBaseUrl}
                onChange={(e) => setVault({ customBaseUrl: e.target.value.trim() })}
                placeholder="Base URL …/v1"
                className={inputClass}
              />
              <input
                type="password"
                value={providers.vault.customKey}
                onChange={(e) => setVault({ customKey: e.target.value.trim() })}
                placeholder="API key (optional)"
                className={inputClass}
              />
              <input
                value={providers.vault.customModel}
                onChange={(e) => setVault({ customModel: e.target.value.trim() })}
                placeholder="Model id"
                className={inputClass}
              />
            </div>
          </div>
          <p className="text-[11.5px] text-muted-foreground/70">
            Keys save automatically as you type. Honest note: OpenAI and Anthropic allow direct browser calls; some other
            providers block them (CORS) — the custom option works only with providers that allow it.
          </p>
        </div>
      </section>

      {/* GitHub */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-6" style={{ animationDelay: "180ms" }}>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
            <Github className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold">GitHub</h2>
            <p className="text-xs text-muted-foreground">Push your app code to your own repos + publish live web links</p>
          </div>
          {conns.githubUser && (
            <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
              <Check className="h-3 w-3" /> @{conns.githubUser}
            </span>
          )}
        </div>

        {conns.githubUser ? (
          <Button variant="outline" size="sm" onClick={disconnectGithub}>
            <Unplug className="mr-2 h-3.5 w-3.5" /> Disconnect
          </Button>
        ) : (
          <>
            <ol className="mb-4 space-y-1.5 text-[13px] text-muted-foreground">
              <li>
                1. Open{" "}
                <a
                  href="https://github.com/settings/tokens/new?scopes=repo&description=AUN%20Deep%20Mind"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                >
                  github.com/settings/tokens/new <ExternalLink className="h-3 w-3" />
                </a>{" "}
                (free account works)
              </li>
              <li>2. Keep the pre-selected <span className="font-mono text-foreground">repo</span> scope, click "Generate token"</li>
              <li>3. Paste the token below</li>
            </ol>
            <div className="flex gap-2">
              <input
                type="password"
                value={githubInput}
                onChange={(e) => setGithubInput(e.target.value)}
                placeholder="ghp_… or github_pat_…"
                className={cn(inputClass, "flex-1")}
              />
              <Button onClick={() => void connectGithub()} disabled={!githubInput.trim() || checking}>
                {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Connect"}
              </Button>
            </div>
          </>
        )}
      </section>

      {/* Google services (Gmail + Calendar) */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-6" style={{ animationDelay: "210ms" }}>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-400/20 to-amber-400/20">
            <Mail className="h-5 w-5 text-rose-300" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold">Google — Gmail & Calendar</h2>
            <p className="text-[12px] text-muted-foreground">
              Connect your Google account so the AI can read/send Gmail and manage Calendar events when you ask.
            </p>
          </div>
          {googleActive && (
            <span className="flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
              <Check className="h-3 w-3" /> {google.email || "connected"}
            </span>
          )}
        </div>
        <ol className="mb-3 list-decimal space-y-1 pl-5 text-[12px] leading-relaxed text-muted-foreground">
          <li>
            Go to{" "}
            <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              console.cloud.google.com/apis/credentials <ExternalLink className="h-3 w-3" />
            </a>{" "}
            (free, no billing) → Create OAuth Client ID → type “Web application”.
          </li>
          <li>
            Add this site's address (<span className="font-mono text-foreground/80">{window.location.origin}</span>) under “Authorized JavaScript origins”.
          </li>
          <li>Enable the Gmail API and Google Calendar API in the same project, then paste the Client ID below and hit Connect.</li>
        </ol>
        <div className="flex gap-2">
          <input
            value={google.clientId}
            onChange={(e) => {
              const next = { ...google, clientId: e.target.value.trim() };
              setGoogle(next);
              saveGoogle(next);
            }}
            placeholder="xxxxxxxx.apps.googleusercontent.com"
            className={cn(inputClass, "flex-1")}
          />
          {googleActive ? (
            <Button variant="outline" size="sm" onClick={handleGoogleDisconnect} className="h-auto">
              <Unplug className="mr-1.5 h-3.5 w-3.5" /> Disconnect
            </Button>
          ) : (
            <Button size="sm" onClick={() => void handleGoogleConnect()} disabled={googleBusy || !google.clientId} className="h-auto">
              {googleBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <CalendarDays className="mr-1.5 h-3.5 w-3.5" />}
              Connect
            </Button>
          )}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground/70">
          Honest notes: the token lives only in this browser and expires after ~1 hour (one-click reconnect). The AI only touches Gmail/Calendar when you explicitly ask (e.g. “what's on my calendar this week?”, “send an email to …”). Generated apps can also use no-login tricks — mailto: links, “Add to Google Calendar” buttons, and .ics files — without any of this setup.
        </p>
      </section>

      {/* Supabase */}
      <section className="panel-glass animate-fade-up rounded-2xl border border-border p-6" style={{ animationDelay: "240ms" }}>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
            <Database className="h-5 w-5 text-accent" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold">Supabase</h2>
            <p className="text-xs text-muted-foreground">
              Give generated apps a real cloud database — data survives across devices
            </p>
          </div>
          {conns.supabaseUrl && (
            <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
              <Check className="h-3 w-3" /> Connected
            </span>
          )}
        </div>

        <ol className="mb-4 space-y-1.5 text-[13px] text-muted-foreground">
          <li>
            1. Create a free project at{" "}
            <a href="https://supabase.com" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              supabase.com <ExternalLink className="h-3 w-3" />
            </a>
          </li>
          <li>2. In your project: Settings → API → copy the <span className="text-foreground">URL</span> and <span className="text-foreground">anon public key</span></li>
          <li>3. When the AI builds a database app, it tells you exactly what table to create</li>
        </ol>
        <div className="space-y-2">
          <input
            value={supaUrl}
            onChange={(e) => setSupaUrl(e.target.value)}
            placeholder="https://xxxx.supabase.co"
            className={inputClass}
          />
          <input
            type="password"
            value={supaKey}
            onChange={(e) => setSupaKey(e.target.value)}
            placeholder="anon public key (eyJ…)"
            className={inputClass}
          />
          <Button onClick={saveSupabase} size="sm">
            Save
          </Button>
        </div>
      </section>

      <p className="mt-8 text-center text-[11px] text-muted-foreground/60">
        Rork Cloud AI works with zero setup (billed to your Rork credits) · Free-key providers are truly free · Everything here is optional
      </p>
    </div>
  );
}
