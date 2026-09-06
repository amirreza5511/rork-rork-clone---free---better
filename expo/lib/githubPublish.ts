/**
 * GitHub Pages publish client (phone mirror of web/src/services/github.ts) —
 * the SECOND hosting destination for Multi-destination Deployment (Phase 5
 * of the 5-piece plan). Same REST API calls, same "one shared repo, one
 * folder per project" convention, so a project published from the phone and
 * one published from the studio land in the same place.
 */
import type { ProjectFile } from "./buildProjects";

const API = "https://api.github.com";
const PUBLISH_REPO = "aun-published-apps";

function headers(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
  };
}

function b64(content: string): string {
  // React Native has a global btoa; unicode-safe via encodeURIComponent round-trip.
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
    body: JSON.stringify({ name: repo, description: "Apps built with AUN Deep Mind", auto_init: true }),
  });
  if (!create.ok) throw new Error(`Repo creation failed (${create.status})`);
  await new Promise((r) => setTimeout(r, 1500));
}

async function getFileSha(token: string, owner: string, repo: string, path: string): Promise<string | null> {
  const res = await fetch(`${API}/repos/${owner}/${repo}/contents/${path}`, { headers: headers(token) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Read file failed (${res.status})`);
  const data = (await res.json()) as { sha?: string };
  return data.sha ?? null;
}

async function putFile(token: string, owner: string, repo: string, path: string, content: string, message: string): Promise<void> {
  const sha = await getFileSha(token, owner, repo, path);
  const res = await fetch(`${API}/repos/${owner}/${repo}/contents/${path}`, {
    method: "PUT",
    headers: headers(token),
    body: JSON.stringify({ message, content: b64(content), ...(sha ? { sha } : {}) }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Push failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

async function enablePages(token: string, owner: string, repo: string): Promise<void> {
  const res = await fetch(`${API}/repos/${owner}/${repo}/pages`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ source: { branch: "main", path: "/" } }),
  });
  if (!res.ok && res.status !== 409) {
    const body = await res.text().catch(() => "");
    throw new Error(`Enabling Pages failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

/** Bundles the phone project's files into one self-contained HTML doc for a single-file GitHub Pages publish. */
function bundleForPublish(files: ProjectFile[]): string {
  const html = files.find((f) => f.path === "index.html")?.content;
  if (!html) throw new Error("No index.html in this project yet — build something first.");
  const css = files.filter((f) => f.path.endsWith(".css")).map((f) => f.content).join("\n");
  const js = files.filter((f) => f.path.endsWith(".js") && !f.path.endsWith(".config.js")).map((f) => f.content).join("\n");
  let out = html;
  if (css) out = out.includes("</head>") ? out.replace("</head>", `<style>${css}</style></head>`) : `<style>${css}</style>${out}`;
  if (js) out = out.includes("</body>") ? out.replace("</body>", `<script>${js}<\/script></body>`) : `${out}<script>${js}<\/script>`;
  return out;
}

/**
 * Publishes a phone project as a live web link via GitHub Pages — the same
 * shared aun-published-apps repo/folder convention the web studio uses, so
 * a link opened from either device lands on the same published app.
 */
export async function publishProjectFromPhone(token: string, owner: string, projectName: string, files: ProjectFile[]): Promise<string> {
  const slug = slugify(projectName);
  await ensureRepo(token, owner, PUBLISH_REPO);
  const html = bundleForPublish(files);
  await putFile(token, owner, PUBLISH_REPO, `${slug}/index.html`, html, `Publish ${projectName} (from phone)`);
  await enablePages(token, owner, PUBLISH_REPO);
  return `https://${owner}.github.io/${PUBLISH_REPO}/${slug}/`;
}
