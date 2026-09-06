import { createRoot } from "react-dom/client";

import App from "./App.tsx";
import "./index.css";

/**
 * After a new deploy, an old cached page can reference JS chunks that no
 * longer exist ("Failed to fetch dynamically imported module"). Vite emits
 * `vite:preloadError` in that case — reload once to pick up the fresh build.
 */
const RELOAD_KEY = "aun.reloadedForChunkError";

function reloadOnceForStaleChunk() {
  if (sessionStorage.getItem(RELOAD_KEY) !== "1") {
    sessionStorage.setItem(RELOAD_KEY, "1");
    window.location.reload();
  }
}

function isStaleChunkError(reason: unknown): boolean {
  const message = reason instanceof Error ? reason.message : String(reason ?? "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    message,
  );
}

window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  reloadOnceForStaleChunk();
});

// A stale-deployment dynamic import() rejection (a new build's asset hash no
// longer exists at the old URL a cached page still references) surfaces as an
// unhandled promise rejection, not always Vite's own "vite:preloadError" event
// - catch it here too so the user gets one automatic reload instead of a
// visible runtime error.
window.addEventListener("unhandledrejection", (event) => {
  if (isStaleChunkError(event.reason)) {
    event.preventDefault();
    reloadOnceForStaleChunk();
  }
});

window.addEventListener("load", () => {
  sessionStorage.removeItem(RELOAD_KEY);
});

createRoot(document.getElementById("root")!).render(<App />);
