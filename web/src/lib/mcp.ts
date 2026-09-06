/**
 * MCP (Model Context Protocol) client over Streamable HTTP — the same protocol
 * Claude uses. Connects to remote MCP servers directly from the browser,
 * lists their tools, and calls them mid-build.
 *
 * Honest limitation: some remote servers don't send CORS headers for browsers.
 * When your companion server (Settings → My Server) is connected, requests are
 * automatically relayed through it — which makes almost every MCP server work.
 * Without it, CORS-blocked servers fail with an honest explanation.
 */

import { loadServer, serverConfigured } from "@/lib/server";

const STORAGE_KEY = "aun.mcp.v1";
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
  description?: string;
  sessionId?: string;
  status: "online" | "error" | "unknown";
  tools: McpToolInfo[];
  addedAt: number;
}

export interface StoreEntry {
  name: string;
  url: string;
  description: string;
  category: string;
  vendor: string;
}

/** One item inside a featured pack: a remote MCP (connectable) or a local-only tool with a setup guide. */
export interface PackItem {
  name: string;
  description: string;
  /** Remote MCP endpoint — present only when it can connect from the browser */
  url?: string;
  /** Local-only tools: short copy-paste setup guide shown instead of a Connect button */
  setupGuide?: string;
  vendor: string;
}

export interface FeaturedPack {
  id: string;
  title: string;
  emoji: string;
  tagline: string;
  items: PackItem[];
}

/**
 * Featured packs — hand-picked free tools by category. Remote MCPs connect with
 * one click; local-only ones get an honest setup card (browsers cannot launch
 * local processes).
 */
export const FEATURED_PACKS: FeaturedPack[] = [
  {
    id: "pack-web-design",
    title: "Web Design",
    emoji: "\u{1F3A8}",
    tagline: "Docs, components and design knowledge for beautiful sites",
    items: [
      {
        name: "Context7",
        url: "https://mcp.context7.com/mcp",
        description: "Fresh docs for Tailwind, three.js, GSAP and thousands of libraries.",
        vendor: "Upstash",
      },
      {
        name: "Fetch",
        url: "https://remote.mcpservers.org/fetch/mcp",
        description: "Read any webpage — pull real content, copy structure and inspiration.",
        vendor: "mcpservers.org",
      },
      {
        name: "Figma Dev Mode (local)",
        description: "Turn Figma designs into code. Runs inside the Figma desktop app.",
        setupGuide:
          "1. Open the Figma desktop app \u2192 Preferences \u2192 Enable Dev Mode MCP Server\n2. It serves at http://127.0.0.1:3845/mcp\n3. Add it here as a custom MCP with that URL",
        vendor: "Figma",
      },
    ],
  },
  {
    id: "pack-3d",
    title: "3D Websites",
    emoji: "\u{1F9CA}",
    tagline: "three.js scenes, free 3D models and shader knowledge",
    items: [
      {
        name: "Free 3D model library (built-in)",
        description:
          "The AI already knows a curated set of free GLB models (Khronos samples CDN) + three.js loading code — just ask for a 3D site.",
        vendor: "AUN built-in",
      },
      {
        name: "Context7 (three.js docs)",
        url: "https://mcp.context7.com/mcp",
        description: "Up-to-date three.js / GSAP / WebGL documentation mid-build.",
        vendor: "Upstash",
      },
      {
        name: "Blender MCP (local)",
        description: "Drive Blender with AI to create custom 3D assets on your PC.",
        setupGuide:
          "1. Install Blender + the blender-mcp addon (github.com/ahujasid/blender-mcp)\n2. It runs as a local MCP — browsers can't reach it directly; use it in Claude Desktop and export GLB files, then feed them to AUN via URL",
        vendor: "Community",
      },
    ],
  },
  {
    id: "pack-images",
    title: "Images",
    emoji: "\u{1F5BC}\u{FE0F}",
    tagline: "Free stock photos and illustrations, searchable by the AI",
    items: [
      {
        name: "Openverse image search (built-in)",
        description:
          "800M+ free CC-licensed images — available to the AI as the search_free_images tool on every build. No key needed.",
        vendor: "AUN built-in",
      },
      {
        name: "Picsum placeholders (built-in)",
        description: "Instant placeholder photos (https://picsum.photos/800/600) — the AI uses them automatically.",
        vendor: "AUN built-in",
      },
    ],
  },
  {
    id: "pack-sound",
    title: "Sound & Music",
    emoji: "\u{1F3B5}",
    tagline: "Free audio the AI can find and wire into your apps",
    items: [
      {
        name: "Openverse audio search (built-in)",
        description:
          "Free CC-licensed music and sound effects — available to the AI as the search_free_audio tool on every build.",
        vendor: "AUN built-in",
      },
      {
        name: "WebAudio synth (built-in)",
        description: "For game SFX the AI generates beeps/effects in code with WebAudio — zero files, zero network.",
        vendor: "AUN built-in",
      },
      {
        name: "ElevenLabs (paid vault)",
        description: "Add your ElevenLabs key in Settings → Paid vault for AI voiceovers in generated apps.",
        vendor: "ElevenLabs",
      },
    ],
  },
  {
    id: "pack-memory",
    title: "Memory & Data",
    emoji: "\u{1F9E0}",
    tagline: "Knowledge, reasoning and data tools",
    items: [
      {
        name: "Sequential Thinking",
        url: "https://remote.mcpservers.org/sequentialthinking/mcp",
        description: "Structured step-by-step reasoning for complex builds.",
        vendor: "mcpservers.org",
      },
      {
        name: "DeepWiki",
        url: "https://mcp.deepwiki.com/mcp",
        description: "Ask questions about any public GitHub repository.",
        vendor: "Cognition",
      },
      {
        name: "Hugging Face",
        url: "https://huggingface.co/mcp",
        description: "Search AI models, datasets and papers.",
        vendor: "Hugging Face",
      },
    ],
  },
];

/** Curated directory of well-known free remote MCP servers. */
export const MCP_STORE: StoreEntry[] = [
  {
    name: "DeepWiki",
    url: "https://mcp.deepwiki.com/mcp",
    description: "Ask questions about any public GitHub repository — AI-indexed docs for the whole open-source world.",
    category: "Docs & Code",
    vendor: "Cognition",
  },
  {
    name: "Fetch",
    url: "https://remote.mcpservers.org/fetch/mcp",
    description: "Fetch any web page and convert it to clean text/markdown the AI can read mid-build.",
    category: "Web",
    vendor: "mcpservers.org",
  },
  {
    name: "Sequential Thinking",
    url: "https://remote.mcpservers.org/sequentialthinking/mcp",
    description: "Structured step-by-step reasoning tool — helps the AI think through complex builds.",
    category: "Reasoning",
    vendor: "mcpservers.org",
  },
  {
    name: "Context7",
    url: "https://mcp.context7.com/mcp",
    description: "Up-to-date documentation for thousands of programming libraries and frameworks.",
    category: "Docs & Code",
    vendor: "Upstash",
  },
  {
    name: "Hugging Face",
    url: "https://huggingface.co/mcp",
    description: "Search models, datasets, spaces and papers on the Hugging Face Hub.",
    category: "AI",
    vendor: "Hugging Face",
  },
  {
    name: "Semgrep",
    url: "https://mcp.semgrep.ai/mcp",
    description: "Scan code for security vulnerabilities and quality issues.",
    category: "Security",
    vendor: "Semgrep",
  },
  {
    name: "GitMCP (docs)",
    url: "https://gitmcp.io/docs",
    description: "Turn any GitHub project into a queryable docs source (dynamic endpoint).",
    category: "Docs & Code",
    vendor: "GitMCP",
  },
  {
    name: "EdgeOne Pages",
    url: "https://remote.mcpservers.org/edgeone-pages/mcp",
    description: "Deploy HTML snippets to a public URL via EdgeOne Pages.",
    category: "Deploy",
    vendor: "Tencent",
  },
  {
    name: "Microsoft Learn",
    url: "https://learn.microsoft.com/api/mcp",
    description: "Search official Microsoft/Azure/TypeScript documentation.",
    category: "Docs & Code",
    vendor: "Microsoft",
  },
  {
    name: "Astro Docs",
    url: "https://mcp.docs.astro.build/mcp",
    description: "Official Astro web framework documentation, queryable by the AI.",
    category: "Docs & Code",
    vendor: "Astro",
  },
];

const AUTO_CONNECT_KEY = "aun.mcpAutoConnect.v1";

/** Servers known to allow direct browser connections — safe to auto-connect. */
const AUTO_CONNECT_DEFAULTS: { name: string; url: string; description: string }[] = [
  { name: "Context7", url: "https://mcp.context7.com/mcp", description: "Fresh docs for thousands of libraries." },
  { name: "Fetch", url: "https://remote.mcpservers.org/fetch/mcp", description: "Read any webpage mid-build." },
  { name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp", description: "Ask questions about any public GitHub repo." },
  { name: "Sequential Thinking", url: "https://remote.mcpservers.org/sequentialthinking/mcp", description: "Structured step-by-step reasoning." },
  { name: "Hugging Face", url: "https://huggingface.co/mcp", description: "Search AI models, datasets and papers." },
  { name: "Semgrep", url: "https://mcp.semgrep.ai/mcp", description: "Security scanning for generated code." },
  { name: "EdgeOne Pages", url: "https://remote.mcpservers.org/edgeone-pages/mcp", description: "Deploy HTML to a public URL." },
  { name: "Microsoft Learn", url: "https://learn.microsoft.com/api/mcp", description: "Official Microsoft/TypeScript docs." },
  { name: "Astro Docs", url: "https://mcp.docs.astro.build/mcp", description: "Astro framework docs." },
];

/**
 * Auto-connects the default browser-friendly MCP servers once per day (skipping
 * any the user already has). Runs silently in the background so the AI has real
 * tools from the very first build — zero setup. Returns names connected.
 */
export async function autoConnectDefaultMcps(): Promise<string[]> {
  try {
    const last = Number(localStorage.getItem(AUTO_CONNECT_KEY) ?? 0);
    // Retry every 6h so newly-added defaults and flaky servers get picked up.
    if (Date.now() - last < 6 * 60 * 60 * 1000) return [];
    localStorage.setItem(AUTO_CONNECT_KEY, String(Date.now()));
  } catch {
    return [];
  }
  const existingUrls = new Set(loadMcpServers().map((s) => s.url));
  const results = await Promise.allSettled(
    AUTO_CONNECT_DEFAULTS.filter((d) => !existingUrls.has(d.url)).map(async (d) => {
      const { sessionId, tools, serverName } = await connectMcp(d.url);
      return { d, sessionId, tools, serverName };
    }),
  );
  const fresh = loadMcpServers();
  const freshUrls = new Set(fresh.map((s) => s.url));
  const additions: McpServer[] = [];
  const connected: string[] = [];
  for (const r of results) {
    if (r.status !== "fulfilled" || r.value.tools.length === 0 || freshUrls.has(r.value.d.url)) continue;
    additions.push({
      id: `mcp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: r.value.serverName ?? r.value.d.name,
      url: r.value.d.url,
      description: r.value.d.description,
      sessionId: r.value.sessionId,
      status: "online",
      tools: r.value.tools,
      addedAt: Date.now(),
    });
    connected.push(r.value.serverName ?? r.value.d.name);
  }
  if (additions.length > 0) saveMcpServers([...fresh, ...additions]);
  return connected;
}

export function loadMcpServers(): McpServer[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as McpServer[]) : [];
  } catch {
    return [];
  }
}

export function saveMcpServers(servers: McpServer[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(servers));
  } catch (err) {
    console.error("[mcp] persist failed", err);
  }
}

interface RpcResult {
  result?: unknown;
  error?: { code: number; message: string };
}

/** Sends one JSON-RPC message; handles both JSON and SSE-wrapped responses. */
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

  const payload = JSON.stringify(body);
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers, body: payload });
  } catch (err) {
    // Direct connection blocked (usually CORS). Relay through the companion server when available.
    if (!serverConfigured()) {
      throw new Error(
        "Browser blocked this connection (CORS — a web security rule, not a bug). Connect your companion server in Settings → My Server and this MCP will be relayed through it automatically.",
      );
    }
    const s = loadServer();
    res = await fetch(`${s.url.replace(/\/+$/, "")}/relay?method=POST`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${s.token}`,
        "X-Relay-Url": url,
        "X-Relay-Headers": JSON.stringify(headers),
      },
      body: payload,
    });
    if (res.status === 401) throw new Error("Companion server rejected the relay (wrong token) — check Settings → My Server.");
    if (err instanceof Error && res.status >= 500) throw new Error(`Relay failed (${res.status}) — is the companion running?`);
  }
  const newSession = res.headers.get("mcp-session-id") ?? undefined;

  if (id === null) return { payload: null, sessionId: newSession }; // notification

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
        // partial line
      }
    }
    throw new Error(`MCP ${method}: no matching response in stream`);
  }

  const json = (await res.json()) as RpcResult;
  return { payload: json, sessionId: newSession };
}

/** Full handshake: initialize → initialized → tools/list. */
export async function connectMcp(
  url: string,
): Promise<{ sessionId?: string; tools: McpToolInfo[]; serverName?: string }> {
  const init = await rpc(
    url,
    "initialize",
    {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "aun-deep-mind", version: "1.0.0" },
    },
    undefined,
    1,
  );
  if (init.payload?.error) throw new Error(init.payload.error.message);
  const serverInfo = (init.payload?.result as { serverInfo?: { name?: string } } | undefined)?.serverInfo;
  const sessionId = init.sessionId;

  await rpc(url, "notifications/initialized", undefined, sessionId, null).catch(() => undefined);

  const list = await rpc(url, "tools/list", {}, sessionId, 2);
  if (list.payload?.error) throw new Error(list.payload.error.message);
  const tools = ((list.payload?.result as { tools?: McpToolInfo[] } | undefined)?.tools ?? []).map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
  return { sessionId, tools, serverName: serverInfo?.name };
}

/** Calls one tool; returns joined text content. */
export async function callMcpTool(
  server: McpServer,
  toolName: string,
  args: Record<string, unknown>,
): Promise<string> {
  const { payload } = await rpc(
    server.url,
    "tools/call",
    { name: toolName, arguments: args },
    server.sessionId,
    Math.floor(Math.random() * 100000) + 10,
  );
  if (payload?.error) throw new Error(payload.error.message);
  const content = (payload?.result as { content?: { type: string; text?: string }[] } | undefined)?.content ?? [];
  return (
    content
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text)
      .join("\n") || JSON.stringify(payload?.result ?? {}).slice(0, 4000)
  );
}
