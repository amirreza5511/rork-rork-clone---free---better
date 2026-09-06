/** GitHub REST API client (browser, personal access token). */

import { bundleFiles } from "@/lib/bundle";
import type { ProjectFile } from "@/lib/types";

const API = "https://api.github.com";

function headers(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
  };
}

/** Headers that work without a token (public data, 60 req/h rate limit). */
function publicHeaders(token?: string): HeadersInit {
  const h: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

/** Base64-encode a unicode string for the contents API. */
function b64(content: string): string {
  return btoa(unescape(encodeURIComponent(content)));
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "app"
  );
}

export async function validateToken(token: string): Promise<{ login: string }> {
  const res = await fetch(`${API}/user`, { headers: headers(token) });
  if (!res.ok) throw new Error(`Token invalid (${res.status})`);
  const user = (await res.json()) as { login: string };
  return { login: user.login };
}

async function ensureRepo(token: string, owner: string, repo: string): Promise<void> {
  const check = await fetch(`${API}/repos/${owner}/${repo}`, { headers: headers(token) });
  if (check.ok) return;
  if (check.status !== 404) throw new Error(`Repo check failed (${check.status})`);
  const create = await fetch(`${API}/user/repos`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      name: repo,
      description: "Apps built with AUN Deep Mind",
      auto_init: true,
    }),
  });
  if (!create.ok) throw new Error(`Repo creation failed (${create.status})`);
  // give GitHub a moment to init the default branch
  await new Promise((r) => setTimeout(r, 1500));
}

async function getFileSha(token: string, owner: string, repo: string, path: string, branch?: string): Promise<string | null> {
  const ref = branch ? `?ref=${encodeURIComponent(branch)}` : "";
  const res = await fetch(`${API}/repos/${owner}/${repo}/contents/${path}${ref}`, { headers: headers(token) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Read file failed (${res.status})`);
  const data = (await res.json()) as { sha?: string };
  return data.sha ?? null;
}

/** Creates or updates a file; returns the commit html url. */
export async function putFile(
  token: string,
  owner: string,
  repo: string,
  path: string,
  content: string,
  message: string,
  branch?: string,
): Promise<string> {
  const sha = await getFileSha(token, owner, repo, path, branch);
  const res = await fetch(`${API}/repos/${owner}/${repo}/contents/${path}`, {
    method: "PUT",
    headers: headers(token),
    body: JSON.stringify({ message, content: b64(content), ...(sha ? { sha } : {}), ...(branch ? { branch } : {}) }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Push failed (${res.status}): ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as { commit?: { html_url?: string } };
  return data.commit?.html_url ?? `https://github.com/${owner}/${repo}`;
}

/** Pushes every project file into its own repo. Returns the repo url. */
export async function pushProject(
  token: string,
  owner: string,
  projectName: string,
  files: ProjectFile[],
  commitMessage: string,
  branch?: string,
): Promise<string> {
  const repo = `aun-${slugify(projectName)}`;
  await ensureRepo(token, owner, repo);
  if (branch && branch !== "main") await ensureBranch(token, owner, repo, branch);
  for (const file of files) {
    await putFile(token, owner, repo, file.path, file.content, commitMessage, branch);
  }
  return branch && branch !== "main"
    ? `https://github.com/${owner}/${repo}/tree/${branch}`
    : `https://github.com/${owner}/${repo}`;
}

/** Creates a branch off the default branch if it doesn't exist yet. */
async function ensureBranch(token: string, owner: string, repo: string, branch: string): Promise<void> {
  const check = await fetch(`${API}/repos/${owner}/${repo}/git/ref/heads/${branch}`, { headers: headers(token) });
  if (check.ok) return;
  const repoRes = await fetch(`${API}/repos/${owner}/${repo}`, { headers: headers(token) });
  const repoData = (await repoRes.json()) as { default_branch?: string };
  const base = repoData.default_branch ?? "main";
  const baseRef = await fetch(`${API}/repos/${owner}/${repo}/git/ref/heads/${base}`, { headers: headers(token) });
  if (!baseRef.ok) throw new Error(`Base branch lookup failed (${baseRef.status})`);
  const refData = (await baseRef.json()) as { object: { sha: string } };
  const create = await fetch(`${API}/repos/${owner}/${repo}/git/refs`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: refData.object.sha }),
  });
  if (!create.ok) throw new Error(`Branch creation failed (${create.status})`);
}

/**
 * Generates a descriptive commit message from what actually changed between
 * the previous and current file sets — no AI call needed.
 */
export function autoCommitMessage(prev: ProjectFile[] | null, next: ProjectFile[], fallback: string): string {
  if (!prev || prev.length === 0) return `Initial build: ${fallback.slice(0, 60)}`;
  const prevMap = new Map(prev.map((f) => [f.path, f.content]));
  const added: string[] = [];
  const changed: string[] = [];
  for (const f of next) {
    const before = prevMap.get(f.path);
    if (before === undefined) added.push(f.path);
    else if (before !== f.content) changed.push(f.path);
  }
  const removed = prev.filter((f) => !next.some((n) => n.path === f.path)).map((f) => f.path);
  const parts: string[] = [];
  if (added.length > 0) parts.push(`add ${added.join(", ")}`);
  if (changed.length > 0) parts.push(`update ${changed.join(", ")}`);
  if (removed.length > 0) parts.push(`remove ${removed.join(", ")}`);
  if (parts.length === 0) return fallback.slice(0, 72) || "No changes";
  const summary = parts.join("; ");
  const detail = fallback.trim() ? `\n\n${fallback.slice(0, 200)}` : "";
  return `${summary.charAt(0).toUpperCase()}${summary.slice(1, 72)}${detail}`;
}

/** Enables GitHub Pages on a repo (idempotent). */
async function enablePages(token: string, owner: string, repo: string): Promise<void> {
  const res = await fetch(`${API}/repos/${owner}/${repo}/pages`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ source: { branch: "main", path: "/" } }),
  });
  // 201 created, 409 already exists — both fine
  if (!res.ok && res.status !== 409) {
    const body = await res.text().catch(() => "");
    throw new Error(`Enabling Pages failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

const PUBLISH_REPO = "aun-published-apps";

/**
 * Publishes a project as a live web link via GitHub Pages.
 * All published apps live in one repo, each in its own folder.
 * Returns the public URL (may take ~1 minute to go live on first publish).
 */
export async function publishProject(
  token: string,
  owner: string,
  projectName: string,
  files: ProjectFile[],
): Promise<string> {
  const slug = slugify(projectName);
  await ensureRepo(token, owner, PUBLISH_REPO);
  // Bundle to one file + PWA-ify so it installs to home screens
  const pwaHtml = injectPwa(bundleFiles(files), projectName);
  await putFile(token, owner, PUBLISH_REPO, `${slug}/index.html`, pwaHtml, `Publish ${projectName}`);
  await enablePages(token, owner, PUBLISH_REPO);
  return `https://${owner}.github.io/${PUBLISH_REPO}/${slug}/`;
}

/* ------------------------------------------------------------------ */
/* Phase 22 — import repos, template search, gists                     */
/* ------------------------------------------------------------------ */

const TEXT_EXTENSIONS = /\.(html?|css|js|mjs|json|md|txt|svg|xml|csv)$/i;
const MAX_IMPORT_FILES = 40;
const MAX_IMPORT_BYTES = 400_000;

export interface ImportedRepo {
  files: ProjectFile[];
  repoName: string;
  skipped: number;
}

/** Parses "https://github.com/owner/repo", "owner/repo" etc. */
export function parseRepoUrl(input: string): { owner: string; repo: string } | null {
  const trimmed = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m =
    trimmed.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i) ?? trimmed.match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

/**
 * Imports a GitHub repo's text files into a project (public repos work without
 * a token; private repos need one). Binary and oversized files are skipped.
 */
export async function importRepo(url: string, token?: string): Promise<ImportedRepo> {
  const parsed = parseRepoUrl(url);
  if (!parsed) throw new Error("Not a valid GitHub repo URL (expected github.com/owner/repo)");
  const { owner, repo } = parsed;
  const repoRes = await fetch(`${API}/repos/${owner}/${repo}`, { headers: publicHeaders(token) });
  if (repoRes.status === 404) throw new Error("Repo not found — private repos need your GitHub token (Settings)");
  if (!repoRes.ok) throw new Error(`Repo lookup failed (${repoRes.status})`);
  const repoData = (await repoRes.json()) as { default_branch: string };
  const treeRes = await fetch(
    `${API}/repos/${owner}/${repo}/git/trees/${repoData.default_branch}?recursive=1`,
    { headers: publicHeaders(token) },
  );
  if (!treeRes.ok) throw new Error(`Reading file tree failed (${treeRes.status})`);
  const tree = (await treeRes.json()) as { tree: { path: string; type: string; size?: number }[] };
  const candidates = tree.tree
    .filter((t) => t.type === "blob" && TEXT_EXTENSIONS.test(t.path) && (t.size ?? 0) < MAX_IMPORT_BYTES)
    .filter((t) => !/node_modules|dist\/|build\/|\.min\.(js|css)$/i.test(t.path))
    .sort((a, b) => (a.path === "index.html" ? -1 : b.path === "index.html" ? 1 : (a.size ?? 0) - (b.size ?? 0)))
    .slice(0, MAX_IMPORT_FILES);
  const skipped = tree.tree.filter((t) => t.type === "blob").length - candidates.length;
  const files: ProjectFile[] = [];
  let budget = MAX_IMPORT_BYTES;
  for (const c of candidates) {
    if (budget <= 0) break;
    const raw = await fetch(
      `https://raw.githubusercontent.com/${owner}/${repo}/${repoData.default_branch}/${c.path}`,
      token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
    );
    if (!raw.ok) continue;
    const content = await raw.text();
    budget -= content.length;
    files.push({ path: c.path, content });
  }
  if (files.length === 0) throw new Error("No importable text files found in this repo");
  return { files, repoName: repo, skipped };
}

export interface TemplateHit {
  fullName: string;
  description: string;
  stars: number;
  url: string;
  updated: string;
}

/** Searches GitHub for starter templates/repos matching a query (no token needed). */
export async function searchTemplates(query: string, token?: string): Promise<TemplateHit[]> {
  const q = encodeURIComponent(`${query} in:name,description,readme`);
  const res = await fetch(`${API}/search/repositories?q=${q}&sort=stars&order=desc&per_page=6`, {
    headers: publicHeaders(token),
  });
  if (!res.ok) throw new Error(`GitHub search failed (${res.status})`);
  const data = (await res.json()) as {
    items: { full_name: string; description: string | null; stargazers_count: number; html_url: string; pushed_at: string }[];
  };
  return data.items.map((i) => ({
    fullName: i.full_name,
    description: i.description ?? "",
    stars: i.stargazers_count,
    url: i.html_url,
    updated: i.pushed_at?.slice(0, 10) ?? "",
  }));
}

/** Fetches the README of an "awesome-{topic}" list as curated library knowledge. */
export async function fetchAwesomeList(topic: string, token?: string): Promise<string> {
  const slug = topic.toLowerCase().trim().replace(/^awesome[- ]?/, "").replace(/[^a-z0-9-]+/g, "-");
  const hits = await searchTemplates(`awesome-${slug}`, token);
  const best = hits.find((h) => /awesome/i.test(h.fullName));
  if (!best) throw new Error(`No awesome list found for "${topic}"`);
  const readmeRes = await fetch(`${API}/repos/${best.fullName}/readme`, {
    headers: { ...publicHeaders(token), Accept: "application/vnd.github.raw+json" },
  });
  if (!readmeRes.ok) throw new Error(`README fetch failed (${readmeRes.status})`);
  const text = await readmeRes.text();
  return `From ${best.fullName} (${best.stars}★):\n${text.slice(0, 6000)}`;
}

/** Publishes project files as a gist. Returns the gist URL. */
export async function createGist(
  token: string,
  description: string,
  files: ProjectFile[],
  isPublic: boolean,
): Promise<string> {
  const gistFiles: Record<string, { content: string }> = {};
  for (const f of files) gistFiles[f.path.replace(/\//g, "__")] = { content: f.content || " " };
  const res = await fetch(`${API}/gists`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ description, public: isPublic, files: gistFiles }),
  });
  if (!res.ok) throw new Error(`Gist creation failed (${res.status}) — token needs the 'gist' scope`);
  const data = (await res.json()) as { html_url: string };
  return data.html_url;
}

/** Imports a gist's files into a project (public gists need no token). */
export async function importGist(urlOrId: string, token?: string): Promise<ProjectFile[]> {
  const id = urlOrId.trim().match(/([a-f0-9]{8,})\s*$/i)?.[1];
  if (!id) throw new Error("Not a valid gist URL or id");
  const res = await fetch(`${API}/gists/${id}`, { headers: publicHeaders(token) });
  if (!res.ok) throw new Error(`Gist fetch failed (${res.status})`);
  const data = (await res.json()) as { files: Record<string, { content?: string }> };
  const files = Object.entries(data.files).map(([name, f]) => ({
    path: name.replace(/__/g, "/"),
    content: f.content ?? "",
  }));
  if (files.length === 0) throw new Error("Gist has no files");
  return files;
}

/** Injects a minimal inline PWA manifest + mobile meta so the app is installable. */
function injectPwa(html: string, name: string): string {
  if (html.includes("rel=\"manifest\"")) return html;
  const manifest = {
    name,
    short_name: name.slice(0, 12),
    display: "standalone",
    start_url: ".",
    background_color: "#07080f",
    theme_color: "#22d3ee",
    icons: [],
  };
  const tags = `\n<link rel="manifest" href='data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}'>\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="theme-color" content="#22d3ee">`;
  if (html.includes("</head>")) return html.replace("</head>", `${tags}\n</head>`);
  return tags + html;
}
