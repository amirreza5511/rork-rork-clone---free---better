// functions/index.ts — AUN Deep Mind backend.
//
// Real cross-device project sync: every project (files + chat) is written
// here the moment it changes, keyed by the caller's account (X-Rork-User-Id
// when signed in) or, for guests, a locally-generated sync code the client
// sends as X-Sync-Key. Phone, web, and PC all hit the same key and therefore
// see the exact same project list and content.
export { ProjectStore } from "./project-store";

type Env = { DO: Fetcher };

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Sync-Key, X-Rork-User-Id",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

/** The sync account key: signed-in user id wins; otherwise the client-supplied guest sync code. */
function syncKey(request: Request): string | null {
  const userId = request.headers.get("X-Rork-User-Id");
  if (userId) return `user:${userId}`;
  const guest = request.headers.get("X-Sync-Key");
  if (guest) return `guest:${guest}`;
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === "/ping") {
      return withCors(Response.json({ ok: true, now: new Date().toISOString() }));
    }

    if (url.pathname === "/projects" || url.pathname.startsWith("/projects/")) {
      const key = syncKey(request);
      if (!key) return withCors(Response.json({ ok: false, error: "missing X-Sync-Key or auth" }, { status: 400 }));
      const wrapped = new Request(request.url, request);
      wrapped.headers.set("X-Rork-DO-Class", "ProjectStore");
      wrapped.headers.set("X-Rork-DO-Id", key);
      const res = await env.DO.fetch(wrapped);
      return withCors(res);
    }

    return withCors(new Response("not found", { status: 404 }));
  },
} satisfies ExportedHandler<Env>;
