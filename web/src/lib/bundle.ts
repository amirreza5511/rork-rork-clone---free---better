import type { ProjectFile } from "./types";

/**
 * Bundles a multi-file project into ONE self-contained HTML document for the
 * sandboxed preview iframe and single-file publishing.
 * Local <link href="*.css"> and <script src="*.js"> references are inlined;
 * absolute (CDN) URLs are left untouched.
 */
export function bundleFiles(files: ProjectFile[]): string {
  const index =
    files.find((f) => f.path === "index.html") ??
    files.find((f) => f.path === "public/index.html") ??
    files.find((f) => f.path.endsWith("/index.html")) ??
    files.find((f) => f.path.endsWith(".html"));
  if (!index) return "";

  // Folder the html file lives in — relative refs resolve against it first.
  const baseDir = index.path.includes("/") ? index.path.slice(0, index.path.lastIndexOf("/")) : "";

  /** Collapses "." and ".." segments so "public/../css/x.css" → "css/x.css". */
  const normalize = (p: string): string => {
    const out: string[] = [];
    for (const seg of p.split("/")) {
      if (seg === "" || seg === ".") continue;
      if (seg === "..") out.pop();
      else out.push(seg);
    }
    return out.join("/");
  };

  /**
   * Resolves a relative reference the way a browser would (html folder first,
   * then project root), with a unique-basename rescue for AI path slips like
   * <script src="app.js"> when the file was written as js/app.js.
   */
  const lookup = (ref: string): ProjectFile | undefined => {
    const clean = ref.split(/[?#]/)[0].replace(/^\.\//, "").replace(/^\//, "");
    const candidates = [normalize(baseDir ? `${baseDir}/${clean}` : clean), normalize(clean)];
    for (const c of candidates) {
      const hit = files.find((f) => f.path === c);
      if (hit) return hit;
    }
    const base = clean.split("/").pop() ?? clean;
    const byName = files.filter((f) => (f.path.split("/").pop() ?? f.path) === base);
    return byName.length === 1 ? byName[0] : undefined;
  };

  let html = index.content;

  html = html.replace(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*\/?>/gi, (match, href: string) => {
    if (/^https?:\/\//i.test(href)) return match;
    const file = lookup(href);
    // data-aun-css marks the inlined block so hot-swap can patch it in place.
    return file ? `<style data-aun-css="${file.path}">\n${file.content}\n</style>` : match;
  });

  html = html.replace(
    /<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (match, pre: string, src: string, post: string) => {
      if (/^https?:\/\//i.test(src)) return match;
      const file = lookup(src);
      if (!file) return match;
      // Preserve type="module" — dropping it turns import statements into an
      // instant SyntaxError and a blank preview.
      const isModule = /type\s*=\s*["']module["']/i.test(pre + post);
      return `<script${isModule ? ' type="module"' : ""}>\n${file.content}\n</script>`;
    },
  );

  return html;
}

/**
 * Honest preview fallback for projects the static bundler cannot render:
 * Node backend projects (no root html — run them in the Node sandbox) or a
 * build that produced files but no index.html. Never used while streaming.
 */
export function previewFallbackDoc(files: ProjectFile[]): string {
  if (files.length === 0) return "";
  const isNode = files.some((f) => f.path === "package.json");
  const fileList = files
    .slice(0, 12)
    .map((f) => `<li><code>${f.path.replace(/</g, "&lt;")}</code></li>`)
    .join("");
  const body = isNode
    ? `<h1>This is a Node.js backend project</h1>
       <p>It has a real server, so the instant static preview cannot render it. Press the <strong>▶ Node sandbox</strong> button in the preview toolbar to install dependencies and run it right here in your browser.</p>`
    : `<h1>No index.html in this build</h1>
       <p>The app was built without an <code>index.html</code> entry file, so there is nothing for the preview to render. Say <em>“add an index.html that wires these files together”</em> and it will be fixed.</p>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font-family:system-ui,sans-serif;background:#0b0d17;color:#dbe1ff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px}
    main{max-width:560px}h1{font-size:20px;margin:0 0 10px}p{font-size:14px;line-height:1.6;color:#9aa3c7}
    code{background:#1a1d2e;padding:1px 6px;border-radius:6px;font-size:12.5px;color:#7dd3fc}
    ul{font-size:12.5px;line-height:1.9;color:#9aa3c7;padding-left:18px}strong{color:#6ee7b7}em{color:#fbbf24;font-style:normal}
  </style></head><body><main>${body}<p>Files in this project (${files.length}):</p><ul>${fileList}</ul></main></body></html>`;
}

/**
 * Reporter script injected into preview bundles: forwards runtime errors,
 * unhandled rejections, and console output to the parent workspace via
 * postMessage — errors feed the auto-fix loop, logs feed the console panel.
 */
const ERROR_REPORTER = `<script>
(function () {
  var seen = {};
  function report(msg) {
    try {
      if (seen[msg] || Object.keys(seen).length > 10) return;
      seen[msg] = true;
      parent.postMessage({ type: "aun-preview-error", message: String(msg).slice(0, 500) }, "*");
    } catch (e) {}
  }
  // Failed network call reporter: wraps fetch so 4xx/5xx and network failures reach the debugger.
  var origFetch = window.fetch;
  window.fetch = function () {
    var args = arguments;
    var url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
    return origFetch.apply(window, args).then(function (res) {
      if (!res.ok && res.status >= 400) {
        report("Network call failed: " + (res.status) + " " + res.statusText + " for " + String(url).slice(0, 200));
      }
      return res;
    }, function (err) {
      report("Network call failed (no response): " + String(url).slice(0, 200) + " — " + (err && err.message ? err.message : String(err)));
      throw err;
    });
  };
  var logCount = 0;
  function fmt(args) {
    var out = [];
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (typeof a === "object" && a !== null) {
        try { out.push(JSON.stringify(a).slice(0, 300)); } catch (e) { out.push(String(a)); }
      } else out.push(String(a));
    }
    return out.join(" ").slice(0, 500);
  }
  function sendLog(level, args) {
    try {
      if (logCount >= 200) return;
      logCount++;
      parent.postMessage({ type: "aun-preview-log", level: level, message: fmt(args) }, "*");
    } catch (e) {}
  }
  ["log", "info", "warn", "error"].forEach(function (level) {
    var orig = console[level];
    console[level] = function () {
      sendLog(level, arguments);
      orig.apply(console, arguments);
    };
  });
  window.addEventListener("error", function (e) {
    var msg = (e.message || "Script error") + (e.filename ? " [" + e.filename + ":" + e.lineno + "]" : e.lineno ? " [line " + e.lineno + "]" : "");
    if (e.error && e.error.stack) msg += "\n  stack: " + String(e.error.stack).split("\n").slice(0, 3).join(" | ").slice(0, 300);
    report(msg);
    sendLog("error", [msg]);
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    var msg = "Unhandled promise rejection: " + (r && r.message ? r.message : String(r));
    if (r && r.stack) msg += "\n  stack: " + String(r.stack).split("\n").slice(0, 3).join(" | ").slice(0, 300);
    report(msg);
    sendLog("error", [msg]);
  });
  // Honest environment check: if the app uses WebGL (three.js etc.) but this
  // machine/browser cannot create a WebGL context (common in VMs and remote
  // desktops), say so clearly instead of letting the AI \"fix\" working code.
  setTimeout(function () {
    try {
      if (!document.querySelector("canvas")) return;
      var probe = document.createElement("canvas");
      var gl = probe.getContext("webgl2") || probe.getContext("webgl");
      if (!gl) {
        sendLog("warn", ["ENVIRONMENT LIMIT (not a code bug): this browser/machine cannot create a WebGL context, so 3D cannot render here. The code may be correct — open the app in Chrome on a machine with GPU/hardware acceleration enabled."]);
      }
    } catch (e) {}
  }, 1500);
  // Link-escape guard: the preview is rendered via srcDoc, which has no URL
  // of its own, so any relative/hash/empty href ("#", "", "/", a router link
  // with no real destination) resolves against the REAL AUN app's URL, not
  // the preview. Left alone, clicking such a link/button navigates the whole
  // AUN tab (or opens a new AUN tab via target="_blank") instead of doing
  // nothing harmlessly inside the sandboxed demo. Intercept every click on an
  // anchor and only allow it through when it is a genuine absolute
  // http(s)/mailto/tel URL — everything else is swallowed right here.
  document.addEventListener("click", function (e) {
    var el = e.target;
    while (el && el.tagName !== "A") el = el.parentElement;
    if (!el) return;
    var raw = el.getAttribute("href") || "";
    var isRealUrl = /^(https?:|mailto:|tel:)/i.test(raw.trim());
    if (isRealUrl) {
      e.preventDefault();
      try { window.open(raw, "_blank", "noopener,noreferrer"); } catch (err) {}
      return;
    }
    // Anything else ("#", "", "/", "/foo", "javascript:...") is a demo link
    // with no real destination in this sandboxed preview — block it instead
    // of letting the browser resolve it against the host AUN app's origin.
    e.preventDefault();
  }, true);
  // Hot-swap receiver: patch CSS in place without reloading the app (Phase 21).
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.type !== "aun-hotswap-css" || !d.styles) return;
    try {
      Object.keys(d.styles).forEach(function (path) {
        var el = document.querySelector('style[data-aun-css="' + path + '"]');
        if (el) el.textContent = d.styles[path];
      });
    } catch (err) {}
  });
  // White-screen detector + last-good signal (Phase 21).
  window.addEventListener("load", function () {
    setTimeout(function () {
      var blank = !document.body || (document.body.children.length === 0 && document.body.innerText.trim().length === 0);
      if (blank) {
        var why = errorsSeen ? "a startup error above" : "the page rendered no content (check for a JS error before any DOM is built, or a bad CDN URL)";
        report("WHITE SCREEN: the app rendered nothing \u2014 likely caused by " + why);
      } else {
        try { parent.postMessage({ type: "aun-preview-ok" }, "*"); } catch (e2) {}
      }
    }, 1200);
  });
  var errorsSeen = false;
  window.addEventListener("error", function () { errorsSeen = true; });
  // Visible-failure guarantee: a fatal script error (missing CDN library like
  // THREE, a bad import, an addon constructor crash) or a stuck loading state
  // must NEVER just sit there as a blank/frozen screen — show a real on-page
  // error banner in the preview itself, not only in the parent's error panel.
  var fatalShown = false;
  function showFatalBanner(msg) {
    if (fatalShown) return;
    fatalShown = true;
    try {
      var el = document.createElement("div");
      el.setAttribute("data-aun-fatal", "1");
      el.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#150a0a;color:#ffd7d7;font:14px/1.6 -apple-system,system-ui,sans-serif;padding:28px;overflow:auto;display:flex;align-items:center;justify-content:center";
      var box = document.createElement("div");
      box.style.cssText = "max-width:560px";
      box.innerHTML = "<div style='font-size:22px;margin-bottom:10px'>\u26A0\uFE0F This preview failed to load</div><div style='color:#ffb3b3;margin-bottom:14px;white-space:pre-wrap;word-break:break-word'>" + String(msg).replace(/</g, "&lt;") + "</div><div style='color:#c9a3a3;font-size:12.5px'>This is a real error, not a design placeholder. Ask to fix it and the preview will reload automatically.</div>";
      el.appendChild(box);
      (document.body || document.documentElement).appendChild(el);
    } catch (e) {}
  }
  window.addEventListener("error", function (e) {
    var m = String((e && e.message) || "");
    if (/is not defined|is not a constructor|is not a function|Cannot read propert/i.test(m)) {
      showFatalBanner(m);
    }
  });
  // Stuck-loading watchdog: if nothing meaningful has rendered after 8s (no
  // fatal banner already shown), assume an infinite loading state and say so
  // visibly instead of leaving a frozen spinner with no explanation.
  setTimeout(function () {
    try {
      if (fatalShown) return;
      var text = document.body ? document.body.innerText.trim() : "";
      var hasCanvas = !!document.querySelector("canvas");
      var looksStuck = text.length < 12 && !hasCanvas;
      if (looksStuck) {
        showFatalBanner("The page has not finished loading after 8 seconds and shows no content — likely a hung script, a missing dependency, or a stuck loading state.");
      }
    } catch (e) {}
  }, 8000);
})();
</script>`;

/** Bundles files and injects the runtime error reporter (preview only — not for publishing). */
export function bundleFilesForPreview(files: ProjectFile[]): string {
  const html = bundleFiles(files);
  if (!html) return html;
  if (html.includes("<head>")) return html.replace("<head>", `<head>\n${ERROR_REPORTER}`);
  return ERROR_REPORTER + html;
}

/**
 * Smoke-test script injected into a hidden iframe after every build: waits for
 * load, verifies the page renders, clicks buttons, collects runtime errors, and
 * posts a pass/fail report to the parent via postMessage.
 */
const SMOKE_SCRIPT = `<script>
(function () {
  var __AUN_TEST_ID__ = "__AUN_SMOKE_ID_PLACEHOLDER__";
  var errors = [];
  window.addEventListener("error", function (e) {
    errors.push((e.message || "Script error") + (e.lineno ? " [line " + e.lineno + "]" : ""));
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    errors.push("Promise rejection: " + (r && r.message ? r.message : String(r)));
  });
  window.addEventListener("load", function () {
    setTimeout(function () {
      var results = [];
      var hasContent = !!(document.body && document.body.children.length > 0 && document.body.innerText.trim().length > 0);
      results.push({ name: "Page renders content", pass: hasContent, detail: hasContent ? "" : "body is empty or blank" });
      results.push({ name: "No startup errors", pass: errors.length === 0, detail: errors.slice(0, 3).join(" | ") });
      var btns = Array.prototype.slice.call(document.querySelectorAll("button, [onclick]")).slice(0, 8);
      var clickFails = [];
      btns.forEach(function (b) {
        var before = errors.length;
        try { b.click(); } catch (err) { clickFails.push((b.innerText || b.tagName).slice(0, 30) + ": " + err.message); }
        if (errors.length > before) clickFails.push((b.innerText || b.tagName).slice(0, 30) + ": " + errors[errors.length - 1]);
      });
      results.push({ name: "Buttons respond (" + btns.length + " clicked)", pass: clickFails.length === 0, detail: clickFails.slice(0, 3).join(" | ") });
      setTimeout(function () {
        try { parent.postMessage({ type: "aun-smoke-report", results: results, testId: __AUN_TEST_ID__ }, "*"); } catch (e) {}
      }, 500);
    }, 700);
  });
})();
</script>`;

/**
 * Bundles files with the smoke-test harness for the hidden self-test iframe.
 * `testId` (optional) is echoed back in the "aun-smoke-report" postMessage so
 * callers that dispatch overlapping smoke tests (e.g. a build immediately
 * followed by an auto-fix/reviewer round reusing the same hidden iframe) can
 * verify a report actually belongs to THIS build before trusting it — a
 * stale report from a previous, still-finishing test can otherwise be
 * misattributed to the current one.
 */
export function bundleFilesForSmokeTest(files: ProjectFile[], testId?: string): string {
  const html = bundleFiles(files);
  if (!html) return html;
  const script = SMOKE_SCRIPT.replace("__AUN_SMOKE_ID_PLACEHOLDER__", testId ? testId.replace(/["\\]/g, "") : "");
  if (html.includes("<head>")) return html.replace("<head>", `<head>\n${script}`);
  return script + html;
}

/** One smoke-test check result reported by the hidden test iframe. */
export interface SmokeResult {
  name: string;
  pass: boolean;
  detail?: string;
  testId?: string;
}

/**
 * Pre-release validation: renders the candidate build in a detached hidden
 * iframe and waits for its smoke report. Resolves with the list of FAILED
 * checks (empty array = passed), or null when no verdict arrived in time
 * (slow external resources, or a Node project with no html entry) — callers
 * must treat null as "no verdict", never as a failure.
 */
export function runOffscreenSmokeTest(files: ProjectFile[], timeoutMs: number = 10_000): Promise<string[] | null> {
  const testId = `offscreen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const html = bundleFilesForSmokeTest(files, testId);
  if (!html || typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    // Must match the live preview iframe's sandbox flags (allow-same-origin included):
    // without allow-same-origin, some script initialization (WebGL/3D setup, certain
    // CDN libs) can silently hang with no thrown error — the self-test then never
    // reports back, selfTestPassed stays null forever, and a working build can never
    // reach "Succeeded". This was the exact bug already fixed for the main preview
    // iframe but missed here.
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-popups");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.left = "-10000px";
    iframe.style.top = "0";
    iframe.style.width = "1024px";
    iframe.style.height = "768px";
    iframe.style.visibility = "hidden";
    let settled = false;
    let timer: number | undefined;
    const finish = (result: string[] | null) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      iframe.remove();
      resolve(result);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframe.contentWindow) return;
      const data = e.data as { type?: string; results?: SmokeResult[]; testId?: string } | undefined;
      if (data?.type !== "aun-smoke-report" || !Array.isArray(data.results)) return;
      // Guard against a stale report from a previous smoke iframe (defensive —
      // this promise creates its own dedicated iframe/listener per call, but
      // the id check costs nothing and keeps this consistent with the
      // Workspace hidden-iframe path below).
      if (data.testId !== undefined && data.testId !== testId) return;
      finish(
        data.results
          .filter((r) => !r.pass)
          .map((r) => `${r.name} FAILED${r.detail ? `: ${r.detail}` : ""}`),
      );
    };
    window.addEventListener("message", onMessage);
    timer = window.setTimeout(() => finish(null), timeoutMs);
    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}

/**
 * Enriches raw preview error strings with the source file and surrounding code
 * lines so the AI can understand WHY the error happened, not just what it said.
 * Line numbers refer to the preview bundle (same doc the errors came from).
 */
export function annotateErrorsWithContext(errors: string[], files: ProjectFile[]): string {
  const lines = bundleFilesForPreview(files).split("\n");
  return errors
    .map((err) => {
      const m = err.match(/line (\d+)/i) ?? err.match(/:(\d+)\]/);
      const n = m ? parseInt(m[1], 10) : NaN;
      if (!Number.isFinite(n) || n < 1 || n > lines.length) return `- ${err}`;
      const start = Math.max(0, n - 3);
      const ctx = lines.slice(start, Math.min(lines.length, n + 2));
      const target = (lines[n - 1] ?? "").trim();
      const src = target.length > 5 ? files.find((f) => f.content.includes(target)) : undefined;
      const snippet = ctx
        .map((l, i) => `  ${start + i + 1}${start + i + 1 === n ? " >" : "  "} ${l.slice(0, 160)}`)
        .join("\n");
      return `- ${err}${src ? ` (source file: ${src.path})` : ""}\n  Code near the error:\n${snippet}`;
    })
    .join("\n");
}

/**
 * Hot-swap detection (Phase 21): when ONLY css file contents changed between two
 * file sets (same paths, identical non-css content), returns a map of
 * path → new css to patch into the running preview without a reload.
 * Returns null when a full reload is required.
 */
export function cssOnlyDiff(
  prev: ProjectFile[],
  next: ProjectFile[],
): Record<string, string> | null {
  if (prev.length !== next.length) return null;
  const prevMap = new Map(prev.map((f) => [f.path, f.content]));
  const changed: Record<string, string> = {};
  for (const f of next) {
    const before = prevMap.get(f.path);
    if (before === undefined) return null;
    if (before === f.content) continue;
    if (!f.path.endsWith(".css")) return null;
    changed[f.path] = f.content;
  }
  return Object.keys(changed).length > 0 ? changed : null;
}

/** Merges updated/new files over an existing set (AI may output only changed files). */
export function mergeFiles(base: ProjectFile[], updates: ProjectFile[]): ProjectFile[] {
  const map = new Map<string, string>();
  for (const f of base) map.set(f.path, f.content);
  for (const f of updates) map.set(f.path, f.content);
  return [...map.entries()].map(([path, content]) => ({ path, content }));
}

/** Stable ordering for the file tree: index.html first, then html, css, js, rest. */
export function sortFiles(files: ProjectFile[]): ProjectFile[] {
  const rank = (p: string): number => {
    if (p === "index.html") return 0;
    if (p.endsWith(".html")) return 1;
    if (p.endsWith(".css")) return 2;
    if (p.endsWith(".js")) return 3;
    return 4;
  };
  return [...files].sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path));
}
