import type { ProviderSelection } from "@/lib/providers";
import { endpointForSelection } from "@/lib/providers";
import type { ProjectFile } from "@/lib/types";
import { noteNetworkAttempt, type ExecutionBudget } from "@/lib/buildCoordinator";
import { loadProjectIndex } from "@/lib/projectIndex";
import { getProjectBrain, formatProjectBrain } from "@/lib/projectBrain";

/**
 * Subagent team (Phase 16) — for big builds, a lead agent fans work out to
 * specialists, each with a fresh isolated context:
 *   - Researcher: quick web research (via Exa) into what a great version needs
 *   - Designer:   a concrete visual/UX spec for the coder to follow
 *   - Coder:      the existing streamBuild (the specs are injected into it)
 *   - Reviewer:   post-build inspection of the produced files, reports issues
 *
 * Researcher + Designer run in PARALLEL before the build; Reviewer runs after.
 */

const SETTINGS_KEY = "aun.team.v1";

export interface TeamRoleModels {
  planner: ProviderSelection;
  researcher: ProviderSelection;
  designer: ProviderSelection;
  reviewer: ProviderSelection;
}

export interface TeamSettings {
  enabled: boolean;
  /** Per-role provider choice (Phase 19) — run each specialist on a different model. */
  models: TeamRoleModels;
}

const DEFAULT_MODELS: TeamRoleModels = { planner: "auto", researcher: "auto", designer: "auto", reviewer: "auto" };

export function loadTeamSettings(): TeamSettings {
  // Default OFF: the team's pre/post-build agents make EXTRA automatic AI
  // calls around every big build. After the "engine keeps chatting after
  // BUILD" bug report, automatic AI rounds only run when the user explicitly
  // turned the Team toggle on.
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { enabled: false, models: { ...DEFAULT_MODELS } };
    const parsed = JSON.parse(raw) as Partial<TeamSettings>;
    return { enabled: parsed.enabled ?? false, models: { ...DEFAULT_MODELS, ...(parsed.models ?? {}) } };
  } catch {
    return { enabled: false, models: { ...DEFAULT_MODELS } };
  }
}

export function saveTeamSettings(settings: TeamSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error("[team] persist failed", err);
  }
}

export type AgentRole = "planner" | "researcher" | "designer" | "reviewer";
export type AgentStatus = "idle" | "working" | "done" | "error" | "skipped";

export interface TeamMemberState {
  role: AgentRole;
  status: AgentStatus;
  /** Short live description of what the agent is doing / produced */
  detail: string;
}

/**
 * Heuristic: is this request big enough to justify the extra AI calls?
 * New apps and multi-feature requests → yes. Tiny tweaks → no.
 */
export function isBigBuild(prompt: string, isFirstBuild: boolean): boolean {
  if (isFirstBuild && prompt.trim().length > 30) return true;
  const p = prompt.toLowerCase();
  const bigWords = ["redesign", "rebuild", "complete", "full ", "entire", "landing page", "website", "dashboard", "game", "shop", "portfolio", "app with"];
  const featureCount = (p.match(/\band\b|,|\+/g) ?? []).length;
  return bigWords.some((w) => p.includes(w)) || featureCount >= 3 || prompt.length > 220;
}

const TOOLKIT_URL: string =
  (import.meta.env.EXPO_PUBLIC_TOOLKIT_URL as string | undefined) ?? "https://toolkit.rork.com";

/** Delegated-auth marker — the Rork runtime swaps it for a real token in the browser. */
const TOOLKIT_AUTH: string =
  (import.meta.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY as string | undefined) ?? "rork_web_delegated_auth";

async function chatOnce(
  system: string,
  user: string,
  maxTokens: number,
  signal?: AbortSignal,
  provider: ProviderSelection = "auto",
  executionBudget?: ExecutionBudget,
): Promise<string> {
  const endpoint = endpointForSelection(provider);
  // Global execution budget (Phase 1): team/reviewer calls now count against
  // the SAME shared per-job ceiling as the main build/repair rounds, instead
  // of being able to make unlimited calls of their own.
  noteNetworkAttempt(executionBudget, endpoint.label ?? "team");
  const res = await fetch(endpoint.url, {
    method: "POST",
    headers: endpoint.headers,
    signal,
    body: JSON.stringify({
      model: endpoint.model,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`agent call failed (${res.status})`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content ?? "";
}

async function quickSearch(query: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(`${TOOLKIT_URL}/v2/exa/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOOLKIT_AUTH}` },
    signal,
    body: JSON.stringify({ query, type: "fast", numResults: 4, contents: { highlights: true } }),
  });
  if (!res.ok) return "";
  const data = (await res.json()) as { results?: { title?: string; url: string; highlights?: string[] }[] };
  return (data.results ?? [])
    .map((r) => `- ${r.title ?? r.url}: ${(r.highlights ?? []).join(" ")}`)
    .join("\n")
    .slice(0, 2500);
}

export interface TeamPrework {
  researchBrief: string;
  designSpec: string;
  /** Planner's short task checklist for the coder (Phase 19) */
  planChecklist: string;
}

/**
 * Runs Researcher and Designer in parallel with isolated contexts.
 * Failures degrade gracefully — a failed specialist just contributes nothing.
 */
export async function runTeamPrework(
  userPrompt: string,
  onUpdate: (member: TeamMemberState) => void,
  signal?: AbortSignal,
  executionBudget?: ExecutionBudget,
  projectId?: string,
): Promise<TeamPrework> {
  const models = loadTeamSettings().models;

  // CT-1 (Project Brain): planner/designer must reason about THIS project's
  // actual structure instead of only the raw prompt text, same as the coder path.
  let brainBlock = "";
  if (projectId) {
    try {
      const index = loadProjectIndex(projectId);
      if (index) {
        const brain = getProjectBrain(projectId, index);
        if (brain) brainBlock = formatProjectBrain(brain);
      }
    } catch {
      brainBlock = "";
    }
  }

  const planner = (async (): Promise<string> => {
    onUpdate({ role: "planner", status: "working", detail: "Writing the task checklist…" });
    try {
      const plan = await chatOnce(
        "You are the Planner on an app-building team. Given a user's app request, write a SHORT ordered task checklist (5-8 items) the coder must complete — concrete features/screens/interactions, in build order. Plain numbered list, no preamble.",
        `Request: ${userPrompt.slice(0, 500)}${brainBlock ? `\n\nExisting project structure:\n${brainBlock}` : ""}`,
        350,
        signal,
        models.planner,
        executionBudget,
      );
      onUpdate({ role: "planner", status: "done", detail: plan.slice(0, 120) });
      return plan.trim();
    } catch (err) {
      onUpdate({ role: "planner", status: "error", detail: (err as Error).message.slice(0, 80) });
      return "";
    }
  })();

  const researcher = (async (): Promise<string> => {
    onUpdate({ role: "researcher", status: "working", detail: "Researching what a great version needs…" });
    try {
      const results = await quickSearch(`${userPrompt.slice(0, 120)} best features UX examples`, signal);
      const brief = await chatOnce(
        "You are the Researcher on an app-building team. Given a user's app request and quick web results, produce a SHORT research brief (max 120 words): must-have features, one clever differentiator, common pitfalls. Plain text bullets, no preamble.",
        `Request: ${userPrompt.slice(0, 500)}\n\nWeb notes:\n${results || "(no web results)"}`,
        400,
        signal,
        models.researcher,
        executionBudget,
      );
      onUpdate({ role: "researcher", status: "done", detail: brief.slice(0, 120) });
      return brief.trim();
    } catch (err) {
      onUpdate({ role: "researcher", status: "error", detail: (err as Error).message.slice(0, 80) });
      return "";
    }
  })();

  const designer = (async (): Promise<string> => {
    onUpdate({ role: "designer", status: "working", detail: "Deciding layout, palette, typography…" });
    try {
      const spec = await chatOnce(
        "You are the Designer on an app-building team. Given a user's app request, produce a SHORT design spec (max 120 words) the coder must follow: layout structure, exact color palette (hex), typography (Google Font names), signature visual detail, key micro-interaction. Plain text bullets, no preamble.",
        `Request: ${userPrompt.slice(0, 500)}${brainBlock ? `\n\nExisting project structure:\n${brainBlock}` : ""}`,
        400,
        signal,
        models.designer,
        executionBudget,
      );
      onUpdate({ role: "designer", status: "done", detail: spec.slice(0, 120) });
      return spec.trim();
    } catch (err) {
      onUpdate({ role: "designer", status: "error", detail: (err as Error).message.slice(0, 80) });
      return "";
    }
  })();

  const [planChecklist, researchBrief, designSpec] = await Promise.all([planner, researcher, designer]);
  return { researchBrief, designSpec, planChecklist };
}

export interface ReviewResult {
  verdict: "pass" | "issues";
  issues: string[];
}

/** Reviewer: inspects the produced files with fresh eyes; returns concrete issues (max 4). */
export async function runReviewer(
  userPrompt: string,
  files: ProjectFile[],
  onUpdate: (member: TeamMemberState) => void,
  signal?: AbortSignal,
  executionBudget?: ExecutionBudget,
  projectId?: string,
): Promise<ReviewResult | null> {
  onUpdate({ role: "reviewer", status: "working", detail: "Reviewing the build…" });
  try {
    const source = files
      .map((f) => `FILE ${f.path}:\n${f.content}`)
      .join("\n\n")
      .slice(0, 60000);
    // CT-1 (Phase 1 gap): the Reviewer previously inspected raw files with no
    // shared structural understanding of the project (framework/routes/DB/auth) —
    // it now asks the same Project Brain every other agent asks, instead of judging
    // code in isolation.
    let brainBlock = "";
    if (projectId) {
      try {
        const index = loadProjectIndex(projectId);
        const brain = getProjectBrain(projectId, index);
        if (brain) brainBlock = `\n\nPROJECT BRAIN (Phase 1) — shared structural understanding, same for every agent on this team:\n${formatProjectBrain(brain)}`;
      } catch {
        // Brain context is a helpful addition, never a review blocker.
      }
    }
    const raw = await chatOnce(
      `You are the Reviewer/QA on an app-building team. Inspect the produced source with fresh eyes against the user's request. QA checklist: referenced-but-undefined functions/ids, broken event wiring, unfinished requested features, obvious visual bugs, missing empty/loading states, unresponsive layout. Respond ONLY with JSON: {"verdict":"pass"} or {"verdict":"issues","issues":["concrete fixable issue", ...]} — max 4 issues, each specific enough to fix. Do not invent nitpicks; pass when it genuinely works.${brainBlock}`,
      `Request: ${userPrompt.slice(0, 400)}\n\n${source}`,
      500,
      signal,
      loadTeamSettings().models.reviewer,
      executionBudget,
    );
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("no verdict");
    const parsed = JSON.parse(jsonMatch[0]) as { verdict?: string; issues?: string[] };
    if (parsed.verdict === "pass") {
      onUpdate({ role: "reviewer", status: "done", detail: "Looks good — no issues found" });
      return { verdict: "pass", issues: [] };
    }
    const issues = (parsed.issues ?? []).filter((i) => typeof i === "string" && i.trim().length > 0).slice(0, 4);
    onUpdate({
      role: "reviewer",
      status: "done",
      detail: issues.length > 0 ? `${issues.length} issue(s) found` : "Looks good",
    });
    return issues.length > 0 ? { verdict: "issues", issues } : { verdict: "pass", issues: [] };
  } catch (err) {
    onUpdate({ role: "reviewer", status: "error", detail: (err as Error).message.slice(0, 80) });
    return null;
  }
}
