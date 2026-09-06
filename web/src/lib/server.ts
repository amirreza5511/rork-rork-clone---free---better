/**
 * "My Server" companion connection (build-order #4).
 *
 * Talks to the single-file Node companion (companion/aun-companion.mjs) the
 * user installs on their own server (e.g. Hetzner). When connected it unlocks:
 * CORS relay, publish-to-own-domain, Docker sandbox runs, yt-dlp downloads and
 * background agents that keep running with the browser closed.
 */

const STORAGE_KEY = "aun.server.v1";

export interface ServerConfig {
  url: string;
  token: string;
}

export interface ServerHealth {
  ok: boolean;
  docker: boolean;
  ytdlp: boolean;
  agents: number;
  /** Companion protocol version (v4+ reports it; older servers omit it). */
  version?: number;
  /** Process start time — proves a restart happened (v4+). */
  startedAt?: number;
  /** True when the running companion has the /update endpoint (v6+). */
  selfUpdate?: boolean;
  error?: string;
}

export function loadServer(): ServerConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { url: "", token: "", ...(JSON.parse(raw) as Partial<ServerConfig>) } : { url: "", token: "" };
  } catch {
    return { url: "", token: "" };
  }
}

export function saveServer(config: ServerConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (err) {
    console.error("[server] persist failed", err);
  }
}

export function serverConfigured(): boolean {
  const s = loadServer();
  return Boolean(s.url && s.token);
}

function base(): string {
  return loadServer().url.replace(/\/+$/, "");
}

function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${loadServer().token}` };
}

/** Pings the companion's /health endpoint with an honest diagnosis. */
export async function pingServer(): Promise<ServerHealth> {
  if (!serverConfigured()) return { ok: false, docker: false, ytdlp: false, agents: 0, error: "Not configured" };
  try {
    const res = await fetch(`${base()}/health`, { headers: authHeaders(), signal: AbortSignal.timeout(6000) });
    if (res.status === 401) return { ok: false, docker: false, ytdlp: false, agents: 0, error: "Wrong token (401)" };
    if (!res.ok) return { ok: false, docker: false, ytdlp: false, agents: 0, error: `Server answered ${res.status}` };
    const data = (await res.json()) as { docker?: boolean; ytdlp?: boolean; agents?: number; version?: number; startedAt?: number; selfUpdate?: boolean };
    return {
      ok: true,
      docker: Boolean(data.docker),
      ytdlp: Boolean(data.ytdlp),
      agents: data.agents ?? 0,
      version: typeof data.version === "number" ? data.version : undefined,
      startedAt: typeof data.startedAt === "number" ? data.startedAt : undefined,
      selfUpdate: Boolean(data.selfUpdate),
    };
  } catch (err) {
    const msg = (err as Error).message;
    return {
      ok: false, docker: false, ytdlp: false, agents: 0,
      error: msg.includes("Failed to fetch")
        ? "Unreachable — is the companion running? If this page is HTTPS the server also needs HTTPS (put Caddy/nginx in front)."
        : msg,
    };
  }
}

/**
 * CORS relay: performs a request to a browser-blocked API through the
 * companion. Throws when no server is connected — callers must not fake it.
 */
export async function relayFetch(
  targetUrl: string,
  init: { method?: string; headers?: Record<string, string>; body?: string },
  signal?: AbortSignal,
): Promise<{ status: number; text: string }> {
  if (!serverConfigured()) throw new Error("No companion server connected (Settings → My Server)");
  const method = init.method ?? "POST";
  const res = await fetch(`${base()}/relay?method=${encodeURIComponent(method)}`, {
    method: "POST",
    signal,
    headers: {
      ...authHeaders(),
      "X-Relay-Url": targetUrl,
      "X-Relay-Headers": JSON.stringify(init.headers ?? {}),
    },
    body: method === "GET" ? undefined : (init.body ?? ""),
  });
  return { status: res.status, text: await res.text() };
}

/** Publishes project files to the user's own server; returns the public URL. */
export async function publishToServer(name: string, files: { path: string; content: string }[]): Promise<string> {
  const res = await fetch(`${base()}/publish`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ name, files }),
  });
  if (!res.ok) throw new Error(`Publish failed (${res.status})`);
  const data = (await res.json()) as { url?: string };
  return `${base()}${data.url ?? "/"}`;
}

/** Runs Node code in the companion's isolated Docker sandbox. */
export async function runInDockerSandbox(code: string): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const res = await fetch(`${base()}/run`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ code, timeoutSec: 20 }),
  });
  if (!res.ok) throw new Error(`Sandbox run failed (${res.status})`);
  return (await res.json()) as { ok: boolean; stdout: string; stderr: string };
}

export interface ServerAgentDef {
  id: string;
  name: string;
  prompt: string;
  systemPrompt?: string;
  intervalMinutes: number;
  enabled: boolean;
  endpoint: { url: string; headers: Record<string, string>; model: string };
  telegram?: { token: string; chatId: string };
}

/** Pushes agent definitions to the companion so they run with the tab closed. */
export async function syncAgentsToServer(defs: ServerAgentDef[]): Promise<number> {
  const res = await fetch(`${base()}/agents`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(defs),
  });
  if (!res.ok) throw new Error(`Agent sync failed (${res.status})`);
  const data = (await res.json()) as { count?: number };
  return data.count ?? defs.length;
}

export interface ServerAgentResult {
  agentId: string;
  name: string;
  ts: number;
  ok: boolean;
  output: string;
}

/** Fetches the latest results produced by server-side agents. */
export async function fetchServerAgentResults(): Promise<ServerAgentResult[]> {
  const res = await fetch(`${base()}/agents/results`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Results fetch failed (${res.status})`);
  const data = (await res.json()) as { results?: ServerAgentResult[] };
  return data.results ?? [];
}

/** One-liner shown in Settings to install the companion on a fresh server. */
export const INSTALL_COMMAND = `mkdir -p /opt/aun && cd /opt/aun && curl -fsSL -o aun-companion.mjs https://raw.githubusercontent.com/amirreza5511/aun/main/aun-companion.mjs && AUN_TOKEN=CHOOSE_A_LONG_SECRET node aun-companion.mjs`;

/* ------------------------------------------------------------------ */
/* Remote self-update (companion v6+) — pure decision rules + flow.    */
/* Pinned by web/src/test/companionUpdate.test.ts.                     */
/* ------------------------------------------------------------------ */

/**
 * Same sanity gate as the companion's /update handler: the pushed source must
 * be a real companion file, never an error page or a truncated download.
 */
export function looksLikeCompanionSource(src: string): boolean {
  return src.length >= 5_000 && src.includes("AUN Deep Mind \u2014 server companion");
}

export type UpdatePushOutcome = "restarting" | "server-too-old" | "bad-token" | "refused" | "failed";

/**
 * Maps the HTTP status of POST /update to an honest outcome. 404 means the
 * RUNNING companion predates v6 and has no /update endpoint at all — the one
 * case remote update cannot fix by itself.
 */
export function updatePushOutcome(status: number): UpdatePushOutcome {
  if (status === 200) return "restarting";
  if (status === 404) return "server-too-old";
  if (status === 401) return "bad-token";
  if (status === 400) return "refused";
  return "failed";
}

export type RestartVerdict = "updated" | "not-restarted" | "unconfirmed";

/**
 * Proves (or honestly refuses to claim) that the companion restarted into the
 * new version: only a LATER startedAt is proof. No health after the push →
 * unconfirmed, never "success".
 */
export function restartVerdict(beforeStartedAt: number | undefined, afterStartedAt: number | undefined): RestartVerdict {
  if (afterStartedAt === undefined) return "unconfirmed";
  if (beforeStartedAt !== undefined && afterStartedAt > beforeStartedAt) return "updated";
  if (beforeStartedAt === undefined) return "unconfirmed"; // v3 never reported startedAt — cannot prove
  return "not-restarted";
}

export interface RemoteUpdateResult {
  ok: boolean;
  outcome: UpdatePushOutcome | "no-source" | "not-configured";
  verdict?: RestartVerdict;
  newVersion?: number;
  message: string;
}

/**
 * Pushes THIS deployment's bundled companion source to the running companion's
 * /update endpoint, then polls /health until the process provably restarted.
 * Honest by construction: every failure path names its exact cause.
 */
export async function updateCompanionRemotely(): Promise<RemoteUpdateResult> {
  if (!serverConfigured()) return { ok: false, outcome: "not-configured", message: "No companion server connected (Settings \u2192 My Server)" };
  let source = "";
  try {
    const res = await fetch("/aun-companion.mjs", { cache: "no-store" });
    source = res.ok ? await res.text() : "";
  } catch {
    source = "";
  }
  if (!looksLikeCompanionSource(source)) {
    return { ok: false, outcome: "no-source", message: "Could not load the bundled companion source from this deployment \u2014 nothing was pushed" };
  }
  const before = await pingServer();
  let status = 0;
  let refusal = "";
  try {
    const push = await fetch(`${base()}/update`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ source }),
      signal: AbortSignal.timeout(20_000),
    });
    status = push.status;
    if (status === 400) refusal = ((await push.json().catch(() => ({}))) as { error?: string }).error ?? "";
  } catch (err) {
    return { ok: false, outcome: "failed", message: `Push failed before the server answered: ${String((err as Error).message).slice(0, 120)}` };
  }
  const outcome = updatePushOutcome(status);
  if (outcome === "server-too-old") {
    return {
      ok: false, outcome,
      message: `The RUNNING companion (v${before.version ?? "3"}) has no /update endpoint \u2014 it cannot be upgraded remotely. One final manual install of v6 is required; every update after that is remote.`,
    };
  }
  if (outcome === "bad-token") return { ok: false, outcome, message: "Server rejected the token (401) \u2014 check Settings \u2192 My Server" };
  if (outcome === "refused") return { ok: false, outcome, message: `Companion refused the update: ${refusal || "validation failed"}` };
  if (outcome === "failed") return { ok: false, outcome, message: `Update push failed (HTTP ${status})` };

  // 200 — the companion wrote the file and is restarting. Prove it.
  for (let attempt = 0; attempt < 10; attempt++) {
    await new Promise((r) => setTimeout(r, 2_000));
    const after = await pingServer();
    if (!after.ok) continue; // still restarting
    const verdict = restartVerdict(before.startedAt, after.startedAt);
    if (verdict === "updated" || before.startedAt === undefined) {
      return { ok: true, outcome, verdict: "updated", newVersion: after.version, message: `Companion updated and restarted \u2014 now v${after.version ?? "?"}` };
    }
  }
  return {
    ok: false, outcome, verdict: "unconfirmed",
    message: "The companion accepted the update but a restart could not be confirmed within 20s \u2014 result unknown, check /health",
  };
}
