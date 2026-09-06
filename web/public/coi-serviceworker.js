/*! coi-serviceworker - enables cross-origin isolation (COOP/COEP) on hosts that
 * don't send the headers, by re-serving every response through a service worker.
 * Based on https://github.com/gzuidhof/coi-serviceworker (MIT).
 * Needed for the WebContainers Node sandbox on the production host. */
if (typeof window === "undefined") {
  // Service worker context
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

  self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;

    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.status === 0) return response;
          const newHeaders = new Headers(response.headers);
          newHeaders.set("Cross-Origin-Embedder-Policy", "credentialless");
          newHeaders.set("Cross-Origin-Opener-Policy", "same-origin");
          return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers: newHeaders,
          });
        })
        .catch((err) => console.error(err)),
    );
  });
} else {
  // Page context: register the worker; reload once so it starts intercepting.
  (() => {
    const reloadedBySelf = window.sessionStorage.getItem("coiReloadedBySelf");
    window.sessionStorage.removeItem("coiReloadedBySelf");

    if (window.crossOriginIsolated) return; // headers already present — nothing to do
    if (!window.isSecureContext || !navigator.serviceWorker) return;

    navigator.serviceWorker
      .register(window.document.currentScript.src)
      .then((registration) => {
        registration.addEventListener("updatefound", () => {
          window.sessionStorage.setItem("coiReloadedBySelf", "updatefound");
          window.location.reload();
        });
        // If the registration is active but not controlling, a reload activates it.
        if (registration.active && !navigator.serviceWorker.controller && !reloadedBySelf) {
          window.sessionStorage.setItem("coiReloadedBySelf", "notcontrolling");
          window.location.reload();
        }
      })
      .catch((err) => console.error("COI service worker registration failed:", err));
  })();
}
