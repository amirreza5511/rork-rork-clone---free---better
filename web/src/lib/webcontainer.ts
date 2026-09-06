/**
 * WebContainers browser sandbox (build-order #3) — real Node.js in the browser
 * via StackBlitz's free WebContainer technology.
 *
 * Honest constraints, surfaced to the UI instead of hidden:
 * - Requires cross-origin isolation (COOP/COEP headers). We enable it in dev;
 *   if the hosting server doesn't send those headers, `sandboxAvailability()`
 *   says so and the UI shows the reason — no fake button.
 * - Works in modern Chrome/Edge (and recent Firefox); not iOS Safari.
 */

import type { WebContainer as WebContainerType } from "@webcontainer/api";

import type { ProjectFile } from "@/lib/types";

export interface SandboxAvailability {
  ok: boolean;
  reason?: string;
}

/** Checks whether a WebContainer can boot in this browser/host. */
export function sandboxAvailability(): SandboxAvailability {
  if (typeof SharedArrayBuffer === "undefined" || !window.crossOriginIsolated) {
    const swSupported = typeof navigator !== "undefined" && "serviceWorker" in navigator;
    return {
      ok: false,
      reason: swSupported
        ? "Cross-origin isolation isn't active yet. A service worker that enables it registers on first load — reload the page once and try again. (The classic preview keeps working either way.)"
        : "This browser doesn't support service workers, so cross-origin isolation can't be enabled here — the Node sandbox needs Chrome, Edge, or recent Firefox. The classic iframe preview keeps working.",
    };
  }
  return { ok: true };
}

export type SandboxStatus =
  | { phase: "booting" }
  | { phase: "installing" }
  | { phase: "starting" }
  | { phase: "ready"; url: string }
  | { phase: "error"; message: string };

let containerPromise: Promise<WebContainerType> | null = null;

async function getContainer(): Promise<WebContainerType> {
  if (!containerPromise) {
    containerPromise = import("@webcontainer/api").then(({ WebContainer }) => WebContainer.boot());
  }
  return containerPromise;
}

/** True when the project looks like an npm project the Node sandbox can run. */
export function isNodeProject(files: ProjectFile[]): boolean {
  return files.some((f) => f.path === "package.json");
}

interface FileSystemTree {
  [name: string]: { file: { contents: string } } | { directory: FileSystemTree };
}

function toTree(files: ProjectFile[]): FileSystemTree {
  const root: FileSystemTree = {};
  for (const f of files) {
    const parts = f.path.split("/").filter(Boolean);
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const dir = parts[i];
      const existing = node[dir];
      if (existing && "directory" in existing) {
        node = existing.directory;
      } else {
        const created: FileSystemTree = {};
        node[dir] = { directory: created };
        node = created;
      }
    }
    node[parts[parts.length - 1]] = { file: { contents: f.content } };
  }
  return root;
}

/**
 * Mounts the project into the WebContainer, installs deps and starts the dev
 * server. Reports progress through `onStatus` and log lines through `onLog`.
 * Returns a stop function.
 */
export async function runNodeSandbox(
  files: ProjectFile[],
  onStatus: (status: SandboxStatus) => void,
  onLog: (line: string) => void,
): Promise<() => void> {
  const avail = sandboxAvailability();
  if (!avail.ok) {
    onStatus({ phase: "error", message: avail.reason ?? "Sandbox unavailable" });
    return () => undefined;
  }

  let stopped = false;
  try {
    onStatus({ phase: "booting" });
    const container = await getContainer();
    await container.mount(toTree(files));

    const pipeLogs = (stream: ReadableStream<string>) => {
      void stream.pipeTo(
        new WritableStream<string>({
          write(chunk) {
            if (!stopped) onLog(chunk);
          },
        }),
      ).catch(() => undefined);
    };

    onStatus({ phase: "installing" });
    const install = await container.spawn("npm", ["install"]);
    pipeLogs(install.output);
    const installExit = await install.exit;
    if (installExit !== 0) {
      onStatus({ phase: "error", message: `npm install failed (exit ${installExit}) — check the log below.` });
      return () => undefined;
    }
    if (stopped) return () => undefined;

    onStatus({ phase: "starting" });
    container.on("server-ready", (_port, url) => {
      if (!stopped) onStatus({ phase: "ready", url });
    });
    const start = await container.spawn("npm", ["start"]);
    pipeLogs(start.output);

    return () => {
      stopped = true;
      void start.kill();
    };
  } catch (err) {
    onStatus({ phase: "error", message: (err as Error).message });
    return () => {
      stopped = true;
    };
  }
}
