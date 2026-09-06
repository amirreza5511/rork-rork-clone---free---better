import { Clapperboard, Download, FileVideo, Loader2, ScanEye, Scissors, Server } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { resolveChatEndpoint } from "@/lib/providers";
import { serverConfigured } from "@/lib/server";
import { loadServer } from "@/lib/server";
import { cn } from "@/lib/utils";

type FfmpegOp = "mp4" | "webm" | "gif" | "mp3" | "trim10";

const OPS: { id: FfmpegOp; label: string; hint: string }[] = [
  { id: "mp4", label: "Convert → MP4", hint: "H.264, plays everywhere" },
  { id: "webm", label: "Convert → WebM", hint: "small, web-friendly" },
  { id: "gif", label: "Convert → GIF", hint: "first 5s, 480px wide" },
  { id: "mp3", label: "Extract audio → MP3", hint: "sound only" },
  { id: "trim10", label: "Trim → first 10s", hint: "quick cut, same format" },
];

const OP_ARGS: Record<FfmpegOp, { args: (i: string, o: string) => string[]; out: string; mime: string }> = {
  mp4: { args: (i, o) => ["-i", i, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28", o], out: "output.mp4", mime: "video/mp4" },
  webm: { args: (i, o) => ["-i", i, "-c:v", "libvpx", "-b:v", "1M", "-c:a", "libvorbis", o], out: "output.webm", mime: "video/webm" },
  gif: { args: (i, o) => ["-i", i, "-t", "5", "-vf", "fps=10,scale=480:-1", o], out: "output.gif", mime: "image/gif" },
  mp3: { args: (i, o) => ["-i", i, "-vn", "-b:a", "128k", o], out: "output.mp3", mime: "audio/mpeg" },
  trim10: { args: (i, o) => ["-i", i, "-t", "10", "-c", "copy", o], out: "trimmed.mp4", mime: "video/mp4" },
};

/** Extracts up to `count` evenly spaced JPEG frames from a video file in the browser. */
async function extractFrames(file: File, count: number): Promise<string[]> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.src = url;
    video.muted = true;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Couldn't read this video in the browser"));
    });
    const duration = video.duration;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    const frames: string[] = [];
    for (let i = 0; i < count; i++) {
      const t = (duration * (i + 0.5)) / count;
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        video.onerror = () => reject(new Error("Seek failed"));
        video.currentTime = t;
      });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL("image/jpeg", 0.7));
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function MediaStudioPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ffLog, setFfLog] = useState<string>("");
  const [resultUrl, setResultUrl] = useState<{ url: string; name: string } | null>(null);
  const [analysis, setAnalysis] = useState<string>("");
  const [frames, setFrames] = useState<string[]>([]);

  const runFfmpeg = useCallback(
    async (op: FfmpegOp) => {
      if (!file || busy) return;
      setBusy(op);
      setResultUrl(null);
      setFfLog("Loading FFmpeg (wasm, ~30 MB, cached after first use)…\n");
      try {
        const [{ FFmpeg }, { fetchFile, toBlobURL }] = await Promise.all([
          import("@ffmpeg/ffmpeg"),
          import("@ffmpeg/util"),
        ]);
        const ffmpeg = new FFmpeg();
        ffmpeg.on("log", ({ message }) => setFfLog((prev) => (prev + message + "\n").slice(-4000)));
        const core = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm";
        await ffmpeg.load({
          coreURL: await toBlobURL(`${core}/ffmpeg-core.js`, "text/javascript"),
          wasmURL: await toBlobURL(`${core}/ffmpeg-core.wasm`, "application/wasm"),
        });
        const inputName = `input.${file.name.split(".").pop() ?? "mp4"}`;
        await ffmpeg.writeFile(inputName, await fetchFile(file));
        const spec = OP_ARGS[op];
        const code = await ffmpeg.exec(spec.args(inputName, spec.out));
        if (code !== 0) throw new Error(`FFmpeg exited with code ${code} — see the log`);
        const data = await ffmpeg.readFile(spec.out);
        const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type: spec.mime });
        setResultUrl({ url: URL.createObjectURL(blob), name: spec.out });
        toast.success("Done — download below");
      } catch (err) {
        console.error("[ffmpeg] failed", err);
        toast.error((err as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [file, busy],
  );

  const analyzeVideo = useCallback(async () => {
    if (!file || busy) return;
    setBusy("analyze");
    setAnalysis("");
    try {
      const extracted = await extractFrames(file, 6);
      setFrames(extracted);
      const endpoint = resolveChatEndpoint();
      const res = await fetch(endpoint.url, {
        method: "POST",
        headers: endpoint.headers,
        body: JSON.stringify({
          model: endpoint.model,
          max_tokens: 1500,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "These are 6 evenly spaced frames from one video, in order. Analyze it like a video-ad expert: 1) what happens (shot by shot), 2) visual style (colors, typography, pacing), 3) any on-screen text, 4) what makes it effective or weak, 5) three concrete ideas to reuse this style. Be specific and concise.",
                },
                ...extracted.map((url) => ({ type: "image_url" as const, image_url: { url } })),
              ],
            },
          ],
        }),
      });
      if (!res.ok) throw new Error(`AI request failed (${res.status}) — vision needs a model that accepts images`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      setAnalysis(data.choices?.[0]?.message?.content ?? "No analysis returned.");
    } catch (err) {
      console.error("[analyze] failed", err);
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }, [file, busy]);

  const [ytUrl, setYtUrl] = useState<string>("");
  const [ytBusy, setYtBusy] = useState<boolean>(false);
  const runYtdlp = useCallback(async () => {
    if (!ytUrl.trim() || ytBusy) return;
    setYtBusy(true);
    try {
      const s = loadServer();
      const res = await fetch(`${s.url.replace(/\/+$/, "")}/ytdlp`, {
        method: "POST",
        headers: { Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ mediaUrl: ytUrl.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; log?: string };
      if (data.ok) toast.success("Downloaded on your server (aun-data/downloads/)", { duration: 8000 });
      else toast.error(`yt-dlp failed: ${(data.log ?? "").slice(-200)}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setYtBusy(false);
    }
  }, [ytUrl, ytBusy]);

  return (
    <div className="relative mx-auto max-w-4xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-2.5">
        <Clapperboard className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-bold">Media Studio</h1>
      </div>
      <p className="mb-8 max-w-2xl text-sm text-muted-foreground">
        FFmpeg running 100% in your browser (nothing is uploaded) + AI video analysis. Honest notes: first run downloads
        ~30 MB of wasm; big files are slow in-browser — heavy jobs belong on your server.
      </p>

      {/* File picker */}
      <section className="panel-glass mb-6 rounded-2xl border border-border p-5">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,audio/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            setResultUrl(null);
            setAnalysis("");
            setFrames([]);
            e.target.value = "";
          }}
        />
        <div className="flex items-center gap-3">
          <Button onClick={() => fileInputRef.current?.click()}>
            <FileVideo className="mr-2 h-4 w-4" /> Choose video/audio
          </Button>
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted-foreground">
            {file ? `${file.name} · ${(file.size / 1_000_000).toFixed(1)} MB` : "No file selected"}
          </span>
        </div>

        {file && (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              {OPS.map((op) => (
                <button
                  key={op.id}
                  onClick={() => void runFfmpeg(op.id)}
                  disabled={busy !== null}
                  className={cn(
                    "rounded-xl border border-border px-3 py-2 text-left text-[12px] transition-colors hover:border-primary/40 disabled:opacity-40",
                    busy === op.id && "border-primary/50 bg-primary/10",
                  )}
                >
                  <span className="flex items-center gap-1.5 font-semibold">
                    {busy === op.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Scissors className="h-3 w-3 text-primary" />}
                    {op.label}
                  </span>
                  <span className="text-[10.5px] text-muted-foreground">{op.hint}</span>
                </button>
              ))}
              <button
                onClick={() => void analyzeVideo()}
                disabled={busy !== null}
                className={cn(
                  "rounded-xl border border-accent/40 bg-accent/5 px-3 py-2 text-left text-[12px] transition-colors hover:border-accent/70 disabled:opacity-40",
                  busy === "analyze" && "border-accent bg-accent/15",
                )}
              >
                <span className="flex items-center gap-1.5 font-semibold text-accent">
                  {busy === "analyze" ? <Loader2 className="h-3 w-3 animate-spin" /> : <ScanEye className="h-3 w-3" />}
                  AI video analysis
                </span>
                <span className="text-[10.5px] text-muted-foreground">6 frames → your vision model</span>
              </button>
            </div>

            {resultUrl && (
              <a
                href={resultUrl.url}
                download={resultUrl.name}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-[13px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-400/20"
              >
                <Download className="h-4 w-4" /> Download {resultUrl.name}
              </a>
            )}

            {busy && busy !== "analyze" && (
              <pre className="mt-4 max-h-40 overflow-y-auto rounded-xl border border-border bg-background/60 p-3 font-mono text-[10px] leading-relaxed text-muted-foreground">
                {ffLog}
              </pre>
            )}
          </>
        )}
      </section>

      {/* Analysis result */}
      {(frames.length > 0 || analysis) && (
        <section className="panel-glass mb-6 rounded-2xl border border-border p-5">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Video analysis
          </h2>
          {frames.length > 0 && (
            <div className="mb-4 grid grid-cols-6 gap-2">
              {frames.map((f, i) => (
                <img key={i} src={f} alt={`frame ${i + 1}`} className="w-full rounded-lg border border-border" />
              ))}
            </div>
          )}
          {busy === "analyze" && !analysis && (
            <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Analyzing frames with your AI model…
            </div>
          )}
          {analysis && <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/85">{analysis}</p>}
        </section>
      )}

      {/* yt-dlp via server */}
      <section className="panel-glass rounded-2xl border border-border p-5">
        <div className="mb-2 flex items-center gap-2">
          <Server className="h-4 w-4 text-primary" />
          <h2 className="text-[13.5px] font-semibold">Download media (yt-dlp on your server)</h2>
        </div>
        {serverConfigured() ? (
          <>
            <div className="flex gap-2">
              <input
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                placeholder="https://… (only content you own or have rights to)"
                className="flex-1 rounded-xl border border-input bg-card px-3 py-2 font-mono text-[12.5px] outline-none focus:border-primary/50"
              />
              <Button onClick={() => void runYtdlp()} disabled={ytBusy || !ytUrl.trim()}>
                {ytBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Download"}
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-amber-400/90">
              ⚠️ Legal note: use only for content that belongs to you or that you have permission to download. Files land in
              aun-data/downloads/ on your server.
            </p>
          </>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">
            Connect your companion server in Settings → My Server to enable this. Honest note: a browser cannot download
            from most video sites directly — this genuinely needs your server (with yt-dlp installed).
          </p>
        )}
      </section>
    </div>
  );
}
