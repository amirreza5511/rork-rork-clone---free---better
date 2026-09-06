import { Check, ChevronDown, Loader2, Plug, Plus, RefreshCw, Server, Sparkles, Store, Terminal, Trash2, Wrench } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { McpServer, PackItem, StoreEntry } from "@/lib/mcp";
import { FEATURED_PACKS, MCP_STORE, connectMcp, loadMcpServers, saveMcpServers } from "@/lib/mcp";
import { serverConfigured } from "@/lib/server";
import { cn } from "@/lib/utils";

export default function McpStorePage() {
  const [servers, setServers] = useState<McpServer[]>(() => loadMcpServers());
  const [busyUrl, setBusyUrl] = useState<string | null>(null);
  const [customUrl, setCustomUrl] = useState<string>("");
  const [customName, setCustomName] = useState<string>("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [openGuide, setOpenGuide] = useState<string | null>(null);

  const connectedUrls = useMemo(() => new Set(servers.map((s) => s.url)), [servers]);

  const persist = useCallback((next: McpServer[]) => {
    setServers(next);
    saveMcpServers(next);
  }, []);

  const connect = useCallback(
    async (name: string, url: string, description?: string) => {
      if (connectedUrls.has(url)) {
        toast.info("Already connected");
        return;
      }
      setBusyUrl(url);
      try {
        const { sessionId, tools, serverName } = await connectMcp(url);
        const server: McpServer = {
          id: `mcp-${Date.now()}`,
          name: serverName ?? name,
          url,
          description,
          sessionId,
          status: "online",
          tools,
          addedAt: Date.now(),
        };
        persist([...servers, server]);
        toast.success(`${server.name} connected — ${tools.length} tools available`);
      } catch (err) {
        console.error("[mcp] connect failed", err);
        toast.error(`Connection failed — ${(err as Error).message.slice(0, 180)}`, { duration: 9000 });
      } finally {
        setBusyUrl(null);
      }
    },
    [servers, connectedUrls, persist],
  );

  const retest = useCallback(
    async (server: McpServer) => {
      setBusyUrl(server.url);
      try {
        const { sessionId, tools } = await connectMcp(server.url);
        persist(
          servers.map((s) => (s.id === server.id ? { ...s, sessionId, tools, status: "online" as const } : s)),
        );
        toast.success(`${server.name} online — ${tools.length} tools`);
      } catch {
        persist(servers.map((s) => (s.id === server.id ? { ...s, status: "error" as const } : s)));
        toast.error(`${server.name} is unreachable`);
      } finally {
        setBusyUrl(null);
      }
    },
    [servers, persist],
  );

  const remove = useCallback(
    (server: McpServer) => {
      persist(servers.filter((s) => s.id !== server.id));
      toast.success(`${server.name} removed`);
    },
    [servers, persist],
  );

  const addCustom = useCallback(() => {
    const url = customUrl.trim();
    if (!/^https:\/\/.+/.test(url)) {
      toast.error("Enter a full https:// MCP endpoint URL");
      return;
    }
    void connect(customName.trim() || new URL(url).hostname, url, "Custom MCP server");
    setCustomUrl("");
    setCustomName("");
  }, [customUrl, customName, connect]);

  return (
    <div className="relative mx-auto max-w-5xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-2.5">
        <Store className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-bold">MCP Store</h1>
      </div>
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        Connect MCP servers — the same tool protocol Claude uses. The AI calls their tools mid-build.
      </p>
      <div
        className={cn(
          "mb-8 flex items-center gap-2.5 rounded-2xl border p-3.5 text-[12.5px]",
          serverConfigured() ? "border-emerald-500/25 bg-emerald-500/5 text-emerald-300" : "border-amber-500/25 bg-amber-500/5 text-amber-300",
        )}
      >
        <Server className="h-4 w-4 shrink-0" />
        {serverConfigured() ? (
          <span>
            Companion relay is ON — servers that block browsers (CORS) are automatically routed through your own server, so
            almost every MCP connects.
          </span>
        ) : (
          <span>
            No companion server connected — servers that block browsers (CORS) will honestly fail here.{" "}
            <Link to="/settings" className="font-semibold underline underline-offset-2 hover:text-amber-200">
              Connect your server in Settings
            </Link>{" "}
            to relay around it.
          </span>
        )}
      </div>

      {/* Connected servers */}
      {servers.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Connected · {servers.length}
          </h2>
          <div className="space-y-2">
            {servers.map((server) => (
              <div key={server.id} className="panel-glass rounded-2xl border border-border">
                <div className="flex items-center gap-3 px-4 py-3">
                  <span
                    className={cn(
                      "h-2.5 w-2.5 shrink-0 rounded-full",
                      server.status === "online" && "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]",
                      server.status === "error" && "bg-rose-400",
                      server.status === "unknown" && "bg-muted-foreground/40",
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-semibold">{server.name}</div>
                    <div className="truncate font-mono text-[10.5px] text-muted-foreground">{server.url}</div>
                  </div>
                  <button
                    onClick={() => setExpandedId(expandedId === server.id ? null : server.id)}
                    className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                  >
                    <Wrench className="h-3.5 w-3.5" /> {server.tools.length} tools
                  </button>
                  <button
                    onClick={() => void retest(server)}
                    disabled={busyUrl === server.url}
                    className="rounded-lg border border-border p-2 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50"
                    aria-label="Test connection"
                  >
                    {busyUrl === server.url ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    onClick={() => remove(server)}
                    className="rounded-lg border border-border p-2 text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive"
                    aria-label="Remove server"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {expandedId === server.id && (
                  <div className="border-t border-border px-4 py-3">
                    {server.tools.length === 0 ? (
                      <p className="text-[12px] text-muted-foreground">No tools reported.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {server.tools.map((tool) => (
                          <span
                            key={tool.name}
                            title={tool.description}
                            className="rounded-lg border border-primary/25 bg-primary/8 px-2 py-1 font-mono text-[10.5px] text-primary/90"
                          >
                            {tool.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Featured packs */}
      <section className="mb-10">
        <h2 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-accent" /> Featured packs · by category
        </h2>
        <div className="space-y-4">
          {FEATURED_PACKS.map((pack) => (
            <div key={pack.id} className="panel-glass rounded-2xl border border-border p-4">
              <div className="mb-1 flex items-center gap-2">
                <span className="text-lg">{pack.emoji}</span>
                <span className="text-[15px] font-semibold">{pack.title}</span>
              </div>
              <p className="mb-3 text-[12px] text-muted-foreground">{pack.tagline}</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {pack.items.map((item: PackItem) => {
                  const guideKey = `${pack.id}-${item.name}`;
                  const isBuiltIn = !item.url && !item.setupGuide;
                  const connected = item.url ? connectedUrls.has(item.url) : false;
                  return (
                    <div key={item.name} className="flex flex-col rounded-xl border border-border/70 bg-background/40 p-3">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold">{item.name}</span>
                        {isBuiltIn && (
                          <span className="rounded-md border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wider text-emerald-400">
                            Built-in
                          </span>
                        )}
                      </div>
                      <p className="mb-2 flex-1 text-[11px] leading-relaxed text-muted-foreground">{item.description}</p>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-muted-foreground/70">{item.vendor}</span>
                        {item.url ? (
                          connected ? (
                            <span className="flex items-center gap-1 text-[10.5px] font-semibold text-emerald-400">
                              <Check className="h-3 w-3" /> Connected
                            </span>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void connect(item.name, item.url ?? "", item.description)}
                              disabled={busyUrl === item.url}
                              className="h-6 px-2 text-[10.5px]"
                            >
                              {busyUrl === item.url ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <>
                                  <Plug className="mr-1 h-2.5 w-2.5" /> Connect
                                </>
                              )}
                            </Button>
                          )
                        ) : item.setupGuide ? (
                          <button
                            onClick={() => setOpenGuide(openGuide === guideKey ? null : guideKey)}
                            className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[10.5px] font-medium text-muted-foreground transition-colors hover:border-accent/40 hover:text-accent"
                          >
                            <Terminal className="h-3 w-3" /> Setup guide
                            <ChevronDown className={cn("h-3 w-3 transition-transform", openGuide === guideKey && "rotate-180")} />
                          </button>
                        ) : (
                          <span className="flex items-center gap-1 text-[10.5px] font-semibold text-primary">
                            <Check className="h-3 w-3" /> Always on
                          </span>
                        )}
                      </div>
                      {item.setupGuide && openGuide === guideKey && (
                        <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-border/60 bg-[#04050b] p-2.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
                          {item.setupGuide}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Store directory */}
      <section className="mb-10">
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Directory · free remote servers
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MCP_STORE.map((entry: StoreEntry, idx) => {
            const connected = connectedUrls.has(entry.url);
            return (
              <div
                key={entry.url}
                className="panel-glass animate-fade-up flex flex-col rounded-2xl border border-border p-4"
                style={{ animationDelay: `${idx * 40}ms` }}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold">{entry.name}</span>
                  <span className="rounded-md border border-border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {entry.category}
                  </span>
                </div>
                <p className="mb-3 flex-1 text-[12px] leading-relaxed text-muted-foreground">{entry.description}</p>
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] text-muted-foreground/70">{entry.vendor}</span>
                  {connected ? (
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                      <Check className="h-3.5 w-3.5" /> Connected
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void connect(entry.name, entry.url, entry.description)}
                      disabled={busyUrl === entry.url}
                      className="h-7 text-[11px]"
                    >
                      {busyUrl === entry.url ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <Plug className="mr-1.5 h-3 w-3" /> Connect
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Custom */}
      <section className="panel-glass rounded-2xl border border-border p-5">
        <h2 className="mb-3 flex items-center gap-2 text-[14px] font-semibold">
          <Plus className="h-4 w-4 text-accent" /> Add custom MCP by URL
        </h2>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Name (optional)"
            className="rounded-xl border border-input bg-card px-3 py-2 text-[13px] outline-none focus:border-primary/50 sm:w-44"
          />
          <input
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            placeholder="https://example.com/mcp"
            className="flex-1 rounded-xl border border-input bg-card px-3 py-2 font-mono text-[13px] outline-none focus:border-primary/50"
          />
          <Button onClick={addCustom} disabled={!customUrl.trim() || busyUrl !== null}>
            Connect
          </Button>
        </div>
      </section>
    </div>
  );
}
