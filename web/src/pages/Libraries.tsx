import { BookOpen, Check, Copy, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import type { LibraryEntry } from "@/lib/quality";
import { LIBRARY_CATALOG } from "@/lib/quality";
import { cn } from "@/lib/utils";

export default function LibrariesPage() {
  const [copied, setCopied] = useState<string | null>(null);

  const categories = useMemo(() => {
    const map = new Map<string, LibraryEntry[]>();
    for (const lib of LIBRARY_CATALOG) {
      const list = map.get(lib.category) ?? [];
      list.push(lib);
      map.set(lib.category, list);
    }
    return [...map.entries()];
  }, []);

  return (
    <div className="relative mx-auto max-w-4xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-3">
        <h1 className="font-display text-2xl font-bold">What can my apps use?</h1>
        <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
          {LIBRARY_CATALOG.length} free libraries
        </span>
      </div>
      <p className="mb-8 text-sm text-muted-foreground">
        The AI knows how to wire every library here correctly — free CDNs, no keys, no installs. Just ask for the
        capability ("add a chart", "make it 3D", "let me scan a QR code") and the right one is used automatically.
        You can also mention one by name in chat.
      </p>

      <div className="mb-8 flex items-start gap-2 rounded-2xl border border-violet-500/25 bg-violet-500/10 p-4">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
        <p className="text-[12.5px] leading-relaxed text-violet-200/90">
          Beyond libraries, generated apps also get: free photos (Openverse + Unsplash if connected), Google Fonts,
          free 3D models (Khronos GLB samples), free map tiles (OpenStreetMap), plus every service you connect in the
          Connections hub — weather, crypto, Wikipedia, Telegram and more.
        </p>
      </div>

      <div className="space-y-8">
        {categories.map(([category, libs]) => (
          <section key={category}>
            <div className="mb-3 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-cyan-400" />
              <h2 className="text-[15px] font-semibold">{category}</h2>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {libs.map((lib) => (
                <div key={lib.name} className="panel-glass rounded-2xl border border-border p-4">
                  <div className="mb-1 flex items-center gap-2">
                    <h3 className="text-[13.5px] font-semibold">{lib.name}</h3>
                    <button
                      onClick={() => {
                        void navigator.clipboard.writeText(lib.url);
                        setCopied(lib.name);
                        toast.success("CDN URL copied");
                        window.setTimeout(() => setCopied((c) => (c === lib.name ? null : c)), 1500);
                      }}
                      className="ml-auto flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {copied === lib.name ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      URL
                    </button>
                  </div>
                  <p className="text-[12px] text-muted-foreground">{lib.what}</p>
                  {lib.hint && (
                    <p className={cn("mt-1.5 break-all font-mono text-[10.5px] text-muted-foreground/70")}>{lib.hint}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
