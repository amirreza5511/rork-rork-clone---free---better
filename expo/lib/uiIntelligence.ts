/**
 * AUN2 Project Brain phase (mobile) — Section 8: UI Intelligence.
 *
 * Unlike `architectureModel.ts`'s "frontend"/"routing" roles (which only
 * bucket whole FILES), this builds a real screen/component inventory AND a
 * navigation-flow graph: it scans raw file content for component
 * definitions (`export default function Name(` / `export function Name(`
 * in `.tsx` files) and real navigation call sites (`router.push("/path")`,
 * `router.replace("/path")`, `<Link href="/path"`, `navigation.navigate("Name")`)
 * and links each navigation target back to the file that triggers it — a
 * real cross-file UI flow model, not a single-file regex flag.
 *
 * Deliberately NOT a full JSX/AST parser: only these literal calling
 * conventions are recognized (stated honestly, matching apiIntelligence.ts's
 * approach). Zero added AI calls, never throws. Mirrors
 * web/src/lib/uiIntelligence.ts.
 */
import type { ProjectFile } from "@/lib/buildProjects";

export interface UiComponent {
  name: string;
  file: string;
}

export interface NavEdge {
  /** File containing the navigation call. */
  from: string;
  /** Target path or screen name being navigated to. */
  to: string;
  /** Which navigation convention triggered this edge. */
  via: "router" | "link" | "navigation";
}

export interface UiModel {
  components: UiComponent[];
  navEdges: NavEdge[];
}

const COMPONENT_RE = /export\s+(?:default\s+)?function\s+([A-Z][A-Za-z0-9_]*)\s*\(/g;
const ROUTER_NAV_RE = /\brouter\.(?:push|replace)\s*\(\s*[`'"]([^`'"]+)[`'"]/g;
const LINK_RE = /<Link\s+[^>]*\bhref\s*=\s*[{]?[`'"]([^`'"]+)[`'"]/g;
const NAVIGATION_RE = /\bnavigation\.navigate\s*\(\s*[`'"]([^`'"]+)[`'"]/g;

function isUiFile(path: string): boolean {
  return /\.(tsx|jsx)$/.test(path);
}

function extractComponents(path: string, content: string): UiComponent[] {
  const found: UiComponent[] = [];
  const re = new RegExp(COMPONENT_RE);
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) found.push({ name: m[1], file: path });
  return found;
}

function extractNavEdges(path: string, content: string): NavEdge[] {
  const edges: NavEdge[] = [];
  const routerRe = new RegExp(ROUTER_NAV_RE);
  let m: RegExpExecArray | null;
  while ((m = routerRe.exec(content))) edges.push({ from: path, to: m[1], via: "router" });
  const linkRe = new RegExp(LINK_RE);
  while ((m = linkRe.exec(content))) edges.push({ from: path, to: m[1], via: "link" });
  const navRe = new RegExp(NAVIGATION_RE);
  while ((m = navRe.exec(content))) edges.push({ from: path, to: m[1], via: "navigation" });
  return edges;
}

/**
 * Section 8 — builds the real component inventory + navigation graph by
 * scanning raw file content (not the summarized ProjectIndex, which
 * discards this level of detail).
 */
export function buildUiModel(files: ProjectFile[]): UiModel {
  const components: UiComponent[] = [];
  const navEdges: NavEdge[] = [];
  for (const file of files) {
    if (!isUiFile(file.path)) continue;
    try {
      components.push(...extractComponents(file.path, file.content));
      navEdges.push(...extractNavEdges(file.path, file.content));
    } catch {
      continue;
    }
  }
  return { components: components.slice(0, 100), navEdges: navEdges.slice(0, 100) };
}

/** Compact prompt block, mirrors the other Project Brain modules' style. */
export function formatUiModel(model: UiModel): string {
  const lines: string[] = [];
  if (model.components.length > 0) {
    lines.push(`Components (${model.components.length}): ${model.components.slice(0, 20).map((c) => `${c.name} (${c.file})`).join(", ")}${model.components.length > 20 ? ", …" : ""}`);
  }
  if (model.navEdges.length > 0) {
    const grouped = model.navEdges.slice(0, 20).map((e) => `${e.from} → ${e.to} (${e.via})`).join("; ");
    lines.push(`Navigation flow: ${grouped}${model.navEdges.length > 20 ? "; …" : ""}`);
  }
  return lines.join("\n");
}
