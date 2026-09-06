/**
 * Phone-side MCP (Model Context Protocol) client — Streamable HTTP, same
 * protocol as the web studio's lib/mcp.ts, ported to AsyncStorage. Fast-follow
 * to the mobile builder plan: brings the same free remote MCP tools (docs,
 * fetch, reasoning) into the phone chat.
 *
 * Phase 28: mirrors web's companion-server CORS relay — when a companion
 * server is connected (Settings), a direct-fetch failure that looks
 * CORS/network-shaped is retried once through the companion's /relay
 * endpoint before giving up, exactly like web's relayFetch. Without a
 * companion connected, the honest direct-fetch-only behavior is unchanged.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const COMPANION_SERVER_KEY = "aun.companion.server.v1";

interface CompanionServerConfig {
  url: string;
  token: string;
}

async function loadCompanionServer(): Promise<CompanionServerConfig | null> {
  try {
    const raw = await AsyncStorage.getItem(COMPANION_SERVER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CompanionServerConfig>;
    const url = typeof parsed.url === "string" ? parsed.url.trim() : "";
    const token = typeof parsed.token === "string" ? parsed.token.trim() : "";
    return url && token ? { url, token } : null;
  } catch {
    return null;
  }
}

/** Same relay semantics as web's server.ts relayFetch — throws if no companion is connected, callers must not fake it. */
async function relayFetch(
  cfg: CompanionServerConfig,
  targetUrl: string,
  init: { method?: string; headers?: Record<string, string>; body?: string },
): Promise<Response> {
  const method = init.method ?? "POST";
  const base = cfg.url.replace(/\/+$/, "");
  const res = await fetch(`${base}/relay?method=${encodeURIComponent(method)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "X-Relay-Url": targetUrl,
      "X-Relay-Headers": JSON.stringify(init.headers ?? {}),
    },
    body: method === "GET" ? undefined : (init.body ?? ""),
  });
  return res;
}

const STORAGE_KEY = "aun.build.mcp.v1";
const PROTOCOL_VERSION = "2025-03-26";

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpServer {
  id: string;
  name: string;
  url: string;
  sessionId?: string;
  tools: McpToolInfo[];
  addedAt: number;
}

/** Small curated set known to allow direct (non-browser) HTTP connections. */
export const MCP_DEFAULTS: { name: string; url: string; description: string }[] = [
  { name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp", description: "Ask questions about any public GitHub repository." },
  { name: "Context7", url: "https://mcp.context7.com/mcp", description: "Fresh docs for thousands of libraries." },
  { name: "Fetch", url: "https://remote.mcpservers.org/fetch/mcp", description: "Read any webpage mid-build." },
];

export async function loadMcpServers(): Promise<McpServer[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as McpServer[]) : [];
  } catch (err) {
    console.log("[mcp] load failed", err);
    return [];
  }
}

export async function saveMcpServers(servers: McpServer[]): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(servers));
  } catch (err) {
    console.log("[mcp] save failed", err);
  }
}

interface RpcResult {
  result?: unknown;
  error?: { code: number; message: string };
}

async function rpc(
  url: string,
  method: string,
  params: Record<string, unknown> | undefined,
  sessionId: string | undefined,
  id: number | null,
): Promise<{ payload: RpcResult | null; sessionId?: string }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (sessionId) headers["Mcp-Session-Id"] = sessionId;
  const body: Record<string, unknown> = { jsonrpc: "2.0", method };
  if (params) body.params = params;
  if (id !== null) body.id = id;

  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (err) {
    // Phase 28: a bare network/CORS-shaped failure — retry once through the
    // companion relay if one is connected, mirroring web's behavior exactly.
    const companion = await loadCompanionServer();
    if (!companion) throw err;
    res = await relayFetch(companion, url, { method: "POST", headers, body: JSON.stringify(body) });
  }
  const newSession = res.headers.get("mcp-session-id") ?? undefined;
  if (id === null) return { payload: null, sessionId: newSession };
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`MCP ${method} failed (${res.status}): ${text.slice(0, 150)}`);
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const text = await res.text();
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      try {
        const json = JSON.parse(trimmed.slice(5).trim()) as RpcResult & { id?: number };
        if (json.id === id) return { payload: json, sessionId: newSession };
      } catch {
        // partial line, keep scanning
      }
    }
    throw new Error(`MCP ${method}: no matching response in stream`);
  }
  const json = (await res.json()) as RpcResult;
  return { payload: json, sessionId: newSession };
}

/** Full handshake: initialize → initialized → tools/list. */
export async function connectMcp(url: string): Promise<{ sessionId?: string; tools: McpToolInfo[] }> {
  const init = await rpc(
    url,
    "initialize",
    { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "aun-deep-mind-mobile", version: "1.0.0" } },
    undefined,
    1,
  );
  if (init.payload?.error) throw new Error(init.payload.error.message);
  const sessionId = init.sessionId;
  await rpc(url, "notifications/initialized", undefined, sessionId, null).catch(() => undefined);
  const list = await rpc(url, "tools/list", {}, sessionId, 2);
  if (list.payload?.error) throw new Error(list.payload.error.message);
  const tools = ((list.payload?.result as { tools?: McpToolInfo[] } | undefined)?.tools ?? []).map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
  return { sessionId, tools };
}

export async function callMcpTool(server: McpServer, toolName: string, args: Record<string, unknown>): Promise<string> {
  const { payload } = await rpc(server.url, "tools/call", { name: toolName, arguments: args }, server.sessionId, Math.floor(Math.random() * 100000) + 10);
  if (payload?.error) throw new Error(payload.error.message);
  const content = (payload?.result as { content?: { type: string; text?: string }[] } | undefined)?.content ?? [];
  return content.filter((c) => c.type === "text" && c.text).map((c) => c.text).join("\n") || JSON.stringify(payload?.result ?? {}).slice(0, 4000);
}

/** Connects one of the curated defaults and persists it (skips if already connected). */
export async function connectDefault(name: string): Promise<McpServer> {
  const preset = MCP_DEFAULTS.find((d) => d.name === name);
  if (!preset) throw new Error(`Unknown MCP preset: ${name}`);
  const existing = await loadMcpServers();
  const already = existing.find((s) => s.url === preset.url);
  if (already) return already;
  const { sessionId, tools } = await connectMcp(preset.url);
  const server: McpServer = { id: `mcp_${Date.now().toString(36)}`, name: preset.name, url: preset.url, sessionId, tools, addedAt: Date.now() };
  await saveMcpServers([...existing, server]);
  return server;
}
