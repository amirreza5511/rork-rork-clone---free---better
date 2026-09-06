/**
 * Agent Tasks v1 (Phase 5) — AI calls for the task engine.
 *
 * planTaskGraph: one Planner call → strict-JSON task list (validated by the
 * pure engine). runAgentTask: one isolated, token-capped generation per task
 * producing ONLY files inside the task's allowedFiles (structured result, no
 * free-form chatter). Both use the same free-first provider selection as the
 * existing subagent team (endpointForSelection — never a paid provider
 * without consent, Rork Cloud last).
 */

import type { AgentTask, PlannedTaskInput, TaskRole } from "@/lib/agentTasks";
import { AGENT_MAX_TOKENS, PLANNER_MAX_TOKENS, TASK_ROLES } from "@/lib/agentTasks";
import { endpointForSelection } from "@/lib/providers";
import type { ProjectFile } from "@/lib/types";
import { noteNetworkAttempt, type ExecutionBudget } from "@/lib/buildCoordinator";
import { loadProjectIndex } from "@/lib/projectIndex";
import { formatProjectBrain, getProjectBrain } from "@/lib/projectBrain";
import { formatSharedMemory, formatDurableTeamMemory, formatDurableAgentMemory } from "@/lib/agentSharedMemory";

/** Phase 5 Section 5/9/10/12/13 — role-specific responsibilities for the new specialist roles, added to the generic system prompt below. */
const ROLE_BRIEFS: Partial<Record<TaskRole, string>> = {
  architect: "You keep structural/architectural decisions CONSISTENT across the whole team's work this run — naming, folder conventions, data shapes, and how pieces fit together. You do not write feature code; you produce a short structural note the other agents' work must respect.",
  api: "You own external/internal API integration specifically (request/response shapes, endpoints, error handling) — distinct from general backend logic.",
  devops: "You own build/deploy/environment concerns — environment variables, build config, deployment scripts/settings. You never touch feature/business logic files.",
  security: "You review the team's OWN generated content for unsafe or risky code (eval/new Function, hardcoded secrets, unsafe deserialization, obviously unsafe SQL string concatenation) and report concrete findings. You do not write feature code.",
  documentation: "You keep docs/comments accurate — producing or updating markdown docs or in-code comments that describe what the team just built, grounded in the ACTUAL generated content, never invented.",
  visual_critic: "You judge visual/structural quality of what the team just built, reusing the same signals productQualityCritic.ts already checks (generic placeholder content, weak hierarchy/spacing, missing accessibility). You do not write feature code; you produce a short pass/fail-style critique note.",
  browser_verifier: "You verify real navigation/interaction wiring, reusing functionalVerification.ts/navigationIntelligence.ts's checks (dead nav targets, stub handlers, unreachable modals). Honestly bounded to static analysis: no live browser-automation tool exists in this environment. You do not write feature code; you produce a short findings note.",
  creative_director: "You set the overall creative direction and hold the team to it — tone, quality bar, and whether the result feels genuinely premium, reusing productQualityCritic.ts's real signals. You do not write feature code; you produce a short creative-direction note.",
  brand_strategy: "You define brand voice/positioning consistency across the pages being built, reusing websiteIntelligence.ts's archetype/classification signals. You do not write feature code; you produce a short brand-guidance note.",
  ux_research: "You surface real usability risks from the team's own navigation/interaction findings (reusing navigationIntelligence.ts/functionalVerification.ts) — confusing flows, missing feedback, dead ends. You do not write feature code; you produce a short UX findings note.",
  information_architecture: "You define the real page/route structure and content hierarchy the team must build to, reusing websitePlanningEngine.ts's sitemap output. You do not write feature code; you produce a short structure note.",
  ui_design: "You own visual component structure and styling specifically — layout, spacing, typography, visual hierarchy within your allowed files.",
  experience_3d: "You own 3D scene/experience code specifically (Three.js/React Three Fiber or equivalent) within your allowed files, only when the plan calls for a real 3D experience.",
  motion_design: "You own animation/motion code specifically (transitions, micro-interactions, scroll effects) within your allowed files.",
  accessibility: "You review the team's own generated UI for real accessibility gaps (missing labels/alt text/contrast signals), reusing the same signals productQualityCritic.ts/verificationDomains.ts already check. You do not write feature code; you produce a short findings note.",
  seo: "You review the team's own generated content for real SEO gaps (missing titles/meta descriptions/heading structure). You do not write feature code; you produce a short findings note.",
  performance: "You review the team's own generated code for real performance anti-patterns, reusing verificationDomains.ts's performance scan. You do not write feature code; you produce a short findings note.",
  content_strategy: "You define what content should exist and its hierarchy across the pages being built. You do not write feature code; you produce a short content-plan note.",
  copywriting: "You draft the actual real copy (headings, CTAs, descriptions) the frontend role should use — never generic placeholder text. You do not write feature code; you produce ready-to-use copy text.",
  qa: "You verify the team's own generated work end to end, reusing functionalVerification.ts/verificationDomains.ts's real checks. You do not write feature code; you produce a short pass/fail findings note.",
  deployment: "You own deployment-specific configuration/build-target files for the website being built, distinct from devops's broader environment/build concerns.",
};

async function chatOnce(
  system: string,
  user: string,
  maxTokens: number,
  signal?: AbortSignal,
  executionBudget?: ExecutionBudget,
): Promise<string> {
  const endpoint = endpointForSelection("auto");
  // Global execution budget (Phase 1): delegated agent calls now count
  // against the SAME shared per-job ceiling as the main build/repair rounds,
  // instead of being able to make unlimited calls of their own.
  noteNetworkAttempt(executionBudget, endpoint.label ?? "agent");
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

/**
 * Planner: splits a big request into 2-6 tasks with roles, dependencies and
 * file ownership. Output is validated by validatePlannedTasks at the call
 * site — a malformed plan throws instead of producing a broken graph.
 */
export async function planTaskGraph(
  request: string,
  currentFilePaths: string[],
  signal?: AbortSignal,
  executionBudget?: ExecutionBudget,
): Promise<PlannedTaskInput[]> {
  const raw = await chatOnce(
    `You are the Planner of an AI agent team building a web app (plain HTML/CSS/JS files). Split the user's request into 2-6 tasks for these roles: ${TASK_ROLES.join(", ")}.
Rules:
- Each task: {"role": "...", "objective": "one sentence", "dependsOn": [indices of prerequisite tasks], "allowedFiles": ["files it may create/modify"], "readOnlyFiles": ["files it may read"], "expectedOutput": "what it must produce", "verification": "how to check it worked"}
- Tasks that touch the SAME file must depend on each other (they cannot run in parallel).
- Prefer 2 independent tasks early so they can run in parallel.
- Only use the "database" role when the request genuinely needs database/SQL work.
- Respond ONLY with JSON: {"tasks": [...]}. No prose.`,
    `Request: ${request.slice(0, 600)}\n\nExisting project files: ${currentFilePaths.join(", ") || "(none — new project)"}`,
    PLANNER_MAX_TOKENS,
    signal,
    executionBudget,
  );
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("planner returned no JSON");
  const parsed = JSON.parse(jsonMatch[0]) as { tasks?: Partial<PlannedTaskInput>[] };
  if (!Array.isArray(parsed.tasks)) throw new Error("planner JSON has no tasks array");
  return parsed.tasks.map((t) => ({
    role: (TASK_ROLES.includes(t.role as TaskRole) ? t.role : "frontend") as TaskRole,
    objective: String(t.objective ?? ""),
    dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn.map((d) => Number(d)).filter((d) => Number.isInteger(d)) : [],
    allowedFiles: Array.isArray(t.allowedFiles) ? t.allowedFiles.map((f) => String(f)) : [],
    readOnlyFiles: Array.isArray(t.readOnlyFiles) ? t.readOnlyFiles.map((f) => String(f)) : [],
    expectedOutput: String(t.expectedOutput ?? ""),
    verification: String(t.verification ?? ""),
  }));
}

export interface AgentGenerationResult {
  files: ProjectFile[];
  summary: string;
}

/** Same file-fence contract as the main build parser. */
function parseFileBlocks(raw: string): ProjectFile[] {
  const files: ProjectFile[] = [];
  const re = /```file:([^\n`]+)\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    files.push({ path: m[1].trim(), content: m[2].replace(/\n$/, "") });
  }
  return files;
}

/**
 * Runs ONE agent task as an isolated, token-capped generation. The agent sees
 * its allowed files (current content) plus read-only context, and must output
 * complete file blocks ONLY for its allowed files plus a one-line SUMMARY.
 * Out-of-scope files are rejected later by the engine (recordGeneration).
 */
export async function runAgentTask(
  task: AgentTask,
  currentFiles: ProjectFile[],
  projectRequest: string,
  signal?: AbortSignal,
  executionBudget?: ExecutionBudget,
  projectId?: string,
  graphId?: string,
): Promise<AgentGenerationResult> {
  const own = currentFiles.filter((f) => task.allowedFiles.includes(f.path));
  const context = currentFiles.filter((f) => task.readOnlyFiles.includes(f.path));
  const fileBlock = (fs: ProjectFile[]): string =>
    fs.map((f) => `\`\`\`file:${f.path}\n${f.content}\n\`\`\``).join("\n") || "(none yet)";
  // Backlog BL-4 (Phase 1 gap): specialist agent generations previously never
  // saw the Project Brain — only the main chat/build path did, so a
  // frontend/backend agent could contradict the project's real
  // framework/routes/deploy setup. Wire it in the same way the main path
  // already does, reusing the existing index/brain, no new scanning.
  let brainBlock = "";
  if (projectId) {
    try {
      const index = loadProjectIndex(projectId);
      const brain = getProjectBrain(projectId, index);
      if (brain) brainBlock = `\n\nPROJECT BRAIN (Phase 1) — shared structural understanding, same for every agent on this team:\n${formatProjectBrain(brain)}`;
    } catch {
      // Brain context is a helpful addition, never a build blocker.
    }
  }
  // Phase 5 Section 20 — Shared Memory: every agent on this collaboration
  // session (graphId) can read what previous agents on the SAME team already
  // found/did before generating its own output.
  const sharedMemoryBlock = graphId ? formatSharedMemory(graphId) : "";
  // Phase 6 Sections 5-21 migration, READ-side (Team Memory, Section 6): the
  // session Map above only shows THIS run's findings — this ALSO reads real
  // durable "team" category records from PRIOR sessions on this project via
  // the unified layer, a genuinely new capability, not a duplicate.
  const durableTeamBlock = projectId ? formatDurableTeamMemory(projectId) : "";
  const durableAgentBlock = projectId ? formatDurableAgentMemory(projectId) : "";
  const raw = await chatOnce(
    `You are the ${task.role.toUpperCase()} agent on an app-building team. Complete ONLY your assigned task.
${ROLE_BRIEFS[task.role] ?? ""}
HARD RULES:
- Output complete file blocks ONLY for these files (create or modify): ${task.allowedFiles.join(", ")}.
- NEVER output any other file — read-only context is context, not yours to change.
- File block format: \`\`\`file:path ... \`\`\` (complete file contents, no fragments).
- After the file blocks, end with exactly one line: SUMMARY: <one sentence of what you produced>.
- No other prose, no explanations, no questions.
- Expected output: ${task.expectedOutput || "working code for the objective"}.
- It will be verified by: ${task.verification || "a rendering smoke test"}.${brainBlock}${sharedMemoryBlock ? `\n\nTEAM SHARED MEMORY (Phase 5 Section 20) — findings from other agents on THIS run, reference them where relevant:\n${sharedMemoryBlock}` : ""}`,
    `Overall request: ${projectRequest.slice(0, 400)}\n\nYour task: ${task.objective}\n\nYour files (current state):\n${fileBlock(own)}\n\nRead-only context:\n${fileBlock(context).slice(0, 20000)}`,
    AGENT_MAX_TOKENS,
    signal,
    executionBudget,
  );
  const files = parseFileBlocks(raw);
  const summary = raw.match(/SUMMARY:\s*(.+)/)?.[1]?.trim() ?? "";
  return { files, summary };
}
