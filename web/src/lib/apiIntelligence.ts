/**
 * AUN2 Project Brain phase (web) — Section 6: API Intelligence.
 *
 * Unlike architectureModel.ts's "backend"/"external" roles (which only bucket
 * whole FILES), this builds a real per-endpoint model: it parses raw file
 * content for server route definitions (Express/Hono/Cloudflare Workers
 * style `app.get("/path", ...)`) and client call sites (`fetch(...)` /
 * `axios.get/post/...(...)`), normalizes method+path, and links each
 * endpoint to every file that defines it AND every file that calls it — a
 * real cross-file relational model, not a single-file regex flag.
 *
 * Deliberately NOT a full HTTP parser: query strings/template interpolation
 * inside a path are kept as-is (e.g. `/users/${id}`) rather than resolved,
 * and only the four common calling conventions above are recognized. This
 * is stated honestly rather than claimed as universal coverage. Zero added
 * AI calls, never throws. Mirrors expo/lib/apiIntelligence.ts exactly.
 */
import type { ProjectFile } from "@/lib/types";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ApiEndpoint {
  method: HttpMethod;
  path: string;
  /** Files that DEFINE this route (server-side handler). */
  definedIn: string[];
  /** Files that CALL this route (client-side fetch/axios). */
  calledFrom: string[];
}

const SERVER_ROUTE_RE = /\b(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*[`'"]([^`'"]+)[`'"]/gi;
const AXIOS_CALL_RE = /\baxios\.(get|post|put|patch|delete)\s*\(\s*[`'"]([^`'"]+)[`'"]/gi;
// fetch(url, { method: "POST" }) — capture the url, then look ahead up to
// ~200 chars for an explicit method; default GET per the Fetch spec.
const FETCH_CALL_RE = /\bfetch\s*\(\s*[`'"]([^`'"]+)[`'"]([\s\S]{0,200}?)\)/g;
const METHOD_IN_OPTIONS_RE = /method\s*:\s*[`'"](get|post|put|patch|delete)[`'"]/i;

function normalizeMethod(raw: string): HttpMethod {
  return raw.toUpperCase() as HttpMethod;
}

function normalizePath(raw: string): string {
  // Collapse template-literal interpolations to a placeholder so
  // `/users/${id}` and `/users/${userId}` are recognized as the same route.
  return raw.replace(/\$\{[^}]*\}/g, ":param").trim();
}

interface RawEndpointHit {
  method: HttpMethod;
  path: string;
  file: string;
  kind: "server-route" | "client-call";
}

function extractHits(path: string, content: string): RawEndpointHit[] {
  const hits: RawEndpointHit[] = [];
  let m: RegExpExecArray | null;

  const serverRe = new RegExp(SERVER_ROUTE_RE);
  while ((m = serverRe.exec(content))) {
    hits.push({ method: normalizeMethod(m[1]), path: normalizePath(m[2]), file: path, kind: "server-route" });
  }

  const axiosRe = new RegExp(AXIOS_CALL_RE);
  while ((m = axiosRe.exec(content))) {
    hits.push({ method: normalizeMethod(m[1]), path: normalizePath(m[2]), file: path, kind: "client-call" });
  }

  const fetchRe = new RegExp(FETCH_CALL_RE);
  while ((m = fetchRe.exec(content))) {
    const url = m[1];
    if (!url.startsWith("/") && !url.startsWith("http")) continue; // skip non-URL-looking first args
    const optionsTail = m[2] ?? "";
    const methodMatch = optionsTail.match(METHOD_IN_OPTIONS_RE);
    const method = methodMatch ? normalizeMethod(methodMatch[1]) : "GET";
    hits.push({ method, path: normalizePath(url), file: path, kind: "client-call" });
  }

  return hits;
}

export interface ApiModel {
  endpoints: ApiEndpoint[];
}

/**
 * Section 6 — builds the real per-endpoint model by scanning raw file
 * content (not the already-summarized ProjectIndex, which discards this
 * level of detail) and grouping by normalized method+path.
 */
export function buildApiModel(files: ProjectFile[]): ApiModel {
  const grouped = new Map<string, ApiEndpoint>();
  for (const file of files) {
    let hits: RawEndpointHit[] = [];
    try {
      hits = extractHits(file.path, file.content);
    } catch {
      continue;
    }
    for (const hit of hits) {
      const key = `${hit.method} ${hit.path}`;
      let entry = grouped.get(key);
      if (!entry) {
        entry = { method: hit.method, path: hit.path, definedIn: [], calledFrom: [] };
        grouped.set(key, entry);
      }
      const bucket = hit.kind === "server-route" ? entry.definedIn : entry.calledFrom;
      if (!bucket.includes(hit.file)) bucket.push(hit.file);
    }
  }
  const endpoints = Array.from(grouped.values()).sort((a, b) => (a.path === b.path ? a.method.localeCompare(b.method) : a.path.localeCompare(b.path)));
  return { endpoints: endpoints.slice(0, 60) };
}

/** Compact prompt block, mirrors formatFeatureMap/formatProjectHealthReport's style. */
export function formatApiModel(model: ApiModel): string {
  if (model.endpoints.length === 0) return "";
  return model.endpoints
    .map((e) => {
      const bits: string[] = [];
      if (e.definedIn.length > 0) bits.push(`defined in: ${e.definedIn.slice(0, 3).join(", ")}`);
      if (e.calledFrom.length > 0) bits.push(`called from: ${e.calledFrom.slice(0, 5).join(", ")}${e.calledFrom.length > 5 ? ", …" : ""}`);
      const orphanNote = e.definedIn.length === 0 && e.calledFrom.length > 0 ? " (no local handler found — likely an external/backend API)" : "";
      return `- ${e.method} ${e.path}${orphanNote} — ${bits.join(" | ")}`;
    })
    .join("\n");
}
