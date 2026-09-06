/**
 * Phone-side agent delegation (Gap A closure) — real file-ownership model,
 * ported to match web/src/lib/agentTasks.ts + services/taskAgents.ts instead
 * of the previous "prose-only sub-report" shortcut. Same free-first provider
 * path as chat (Rork Toolkit gateway) — no separate paid path.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import type { PlannedTaskInput, TaskRole } from "@/lib/agentTasks";
import { TASK_ROLES, validatePlannedTasks } from "@/lib/agentTasks";
import { recordCall, type ExecutionBudget } from "@/lib/executionBudget";
import { loadProjectIndex } from "@/lib/projectIndex";
import { formatProjectBrain, getProjectBrain } from "@/lib/projectBrain";
import { formatSharedMemory } from "@/lib/agentSharedMemory";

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

const TOOLKIT_URL: string = process.env.EXPO_PUBLIC_TOOLKIT_URL ?? "https://toolkit.rork.com";
const TOOLKIT_AUTH: string = process.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY ?? "rork_web_delegated_auth";

/** Kept for backward compatibility with any older imports; TASK_ROLES is now the real role set. */
export const AGENT_ROLES = TASK_ROLES;
export type AgentRole = TaskRole;

/**
 * Phase 4 (Specialist Agents, Properly Coordinated) — every agent call here
 * now goes through the SAME shared per-request execution budget the main
 * build/repair rounds use (executionBudget.ts), instead of being able to
 * make unlimited calls of its own. `label` records which specialist made
 * the call, `signal` lets an in-flight team be cancelled with the build.
 */
async function chatOnce(system: string, user: string, label = "agent", signal?: AbortSignal, executionBudget?: ExecutionBudget): Promise<string> {
  if (executionBudget) recordCall(executionBudget, label);
  const res = await fetch(`${TOOLKIT_URL}/text/llm/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOOLKIT_AUTH}` },
    signal,
    body: JSON.stringify({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`agent call failed (${res.status})`);
  const data = (await res.json()) as { completion?: string };
  return data.completion ?? "";
}

/**
 * Splits a request into a REAL planned task graph input: role, objective,
 * dependency indices, and — critically — allowedFiles/readOnlyFiles per task,
 * validated the same way web's planner output is validated before a
 * TaskGraph is created. Never throws a malformed shape at the caller; on
 * parse/validation failure it degrades to a single safe frontend task rather
 * than silently fabricating ownership.
 */
export async function planTaskInputs(request: string, existingFiles: string[], signal?: AbortSignal, executionBudget?: ExecutionBudget): Promise<PlannedTaskInput[]> {
  const filesHint = existingFiles.length > 0 ? `Existing project files: ${existingFiles.slice(0, 40).join(", ")}.` : "This is a new project with no files yet.";
  const raw = await chatOnce(
    [
      `Split the user's app request into 2-6 small tasks for these roles: ${TASK_ROLES.join(", ")}.`,
      filesHint,
      "Respond ONLY with JSON, no prose:",
      '{"tasks":[{"role":"...","objective":"one sentence","dependsOn":[0-based indices of tasks this depends on],"allowedFiles":["exact file paths this task alone may create/modify"],"readOnlyFiles":["file paths this task may read for context but must NOT write"],"expectedOutput":"short description","verification":"how to check it worked"}]}',
      "Rules: two tasks must NEVER share an allowedFiles path unless one depends on the other (that would be an unresolvable ownership conflict). Never plan two tasks with the same role AND overlapping objective — merge them into one task instead of risking duplicate work. researcher/tester/reviewer roles may have empty allowedFiles. Keep allowedFiles to real, specific file paths (e.g. \"App.tsx\", \"styles.css\"), not folders.",
    ].join("\n"),
    request.slice(0, 500),
    "agent:planner",
    signal,
    executionBudget,
  );
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("planner returned no JSON");
  let parsed: { tasks?: Partial<PlannedTaskInput & { dependsOn: number[] }>[] };
  try {
    parsed = JSON.parse(jsonMatch[0]) as typeof parsed;
  } catch {
    throw new Error("planner JSON could not be parsed");
  }
  if (!Array.isArray(parsed.tasks) || parsed.tasks.length === 0) throw new Error("planner JSON has no tasks");
  const inputs: PlannedTaskInput[] = parsed.tasks.slice(0, 8).map((t) => ({
    role: (TASK_ROLES as readonly string[]).includes(t.role ?? "") ? (t.role as TaskRole) : "frontend",
    objective: String(t.objective ?? "").slice(0, 300),
    dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn.filter((d): d is number => typeof d === "number") : [],
    allowedFiles: Array.isArray(t.allowedFiles) ? t.allowedFiles.map((f) => String(f)) : [],
    readOnlyFiles: Array.isArray(t.readOnlyFiles) ? t.readOnlyFiles.map((f) => String(f)) : [],
    expectedOutput: String(t.expectedOutput ?? "").slice(0, 200),
    verification: String(t.verification ?? "").slice(0, 200),
  }));
  const problems = validatePlannedTasks(inputs);
  if (problems.length > 0) {
    // Degrade honestly to one safe, unambiguous task rather than creating a
    // graph with cycles/conflicts/out-of-range dependencies.
    console.warn("[agents] planner output rejected, falling back to single task:", problems.join("; "));
    return [
      {
        role: "frontend",
        objective: request.slice(0, 300),
        dependsOn: [],
        allowedFiles: existingFiles.slice(0, 4),
        readOnlyFiles: [],
        expectedOutput: "the requested change, applied",
        verification: "manual review",
      },
    ];
  }
  return inputs;
}

export interface AgentGenerationResult {
  files: ProjectFile[];
  summary: string;
}

/**
 * Runs ONE task in isolation and returns REAL scoped file content — not a
 * prose report. The agent is instructed to output ONLY files inside its
 * allowedFiles; anything else is rejected downstream by recordGeneration's
 * ownership guard (defense in depth: the prompt asks for scoping, the engine
 * enforces it regardless of what the model actually returns).
 */
export async function runTaskGeneration(
  role: TaskRole,
  objective: string,
  allowedFiles: string[],
  readOnlyFiles: string[],
  contextFiles: ProjectFile[],
  signal?: AbortSignal,
  executionBudget?: ExecutionBudget,
  projectId?: string,
  graphId?: string,
): Promise<AgentGenerationResult> {
  const contextBlock = contextFiles
    .filter((f) => readOnlyFiles.includes(f.path) || allowedFiles.includes(f.path))
    .map((f) => `\`\`\`file:${f.path}\n${f.content.slice(0, 4000)}\n\`\`\``)
    .join("\n");
  // Backlog BL-4 (Phase 1 gap, mobile mirror): specialist agents never saw the
  // Project Brain before — only the main runBuildChat path did. Reuses the
  // same index/brain, no new scanning.
  let brainBlock = "";
  if (projectId) {
    try {
      const index = await loadProjectIndex(projectId);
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
  const system = [
    `You are the "${role}" specialist on a small AI build team working on ONE isolated project.`,
    ROLE_BRIEFS[role] ?? "",
    `Your task: ${objective}`,
    `You may ONLY create/modify these files: ${allowedFiles.length > 0 ? allowedFiles.join(", ") : "(none — this role produces a text report only, e.g. research/testing)"}.`,
    readOnlyFiles.length > 0 ? `You may read (but never write) these for context: ${readOnlyFiles.join(", ")}.` : "",
    "If you produce files, output ONE fenced block PER file using EXACTLY this format, nothing else outside a short 1-sentence summary first:",
    "```file:<path>",
    "<full content>",
    "```",
    "Never output a file path outside your allowed list — it will be discarded.",
    contextBlock ? `Context (current content of relevant files):\n${contextBlock}` : "",
    brainBlock,
    sharedMemoryBlock ? `\n\nTEAM SHARED MEMORY (Phase 5 Section 20) — findings from other agents on THIS run, reference them where relevant:\n${sharedMemoryBlock}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const raw = await chatOnce(system, objective, `agent:${role}`, signal, executionBudget);
  const files: ProjectFile[] = [];
  const re = /```file:([^\n]+)\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    files.push({ path: m[1].trim(), content: m[2].replace(/\n$/, "") });
  }
  const summary = raw.replace(/```file:[^\n]+\n[\s\S]*?```/g, "").trim().slice(0, 200) || `${files.length} file(s) generated`;
  return { files, summary };
}

/* ------------------------------------------------------------------ */
/* Legacy lightweight API — kept for the existing single-shot           */
/* delegate_to_agent tool call (used for research/small chat delegation, */
/* NOT for big-build file ownership, which now goes through agentTasks). */
/* ------------------------------------------------------------------ */

export interface PlannedTask {
  role: AgentRole;
  objective: string;
}

export async function planTasks(request: string): Promise<PlannedTask[]> {
  const raw = await chatOnce(
    `Split the user's app request into 2-4 short tasks for these roles: ${TASK_ROLES.join(", ")}. Respond ONLY with JSON: {"tasks":[{"role":"...","objective":"one sentence"}]}. No prose.`,
    request.slice(0, 500),
  );
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("planner returned no JSON");
  const parsed = JSON.parse(jsonMatch[0]) as { tasks?: Partial<PlannedTask>[] };
  if (!Array.isArray(parsed.tasks) || parsed.tasks.length === 0) throw new Error("planner JSON has no tasks");
  return parsed.tasks.map((t) => ({
    role: (TASK_ROLES as readonly string[]).includes(t.role ?? "") ? (t.role as AgentRole) : "frontend",
    objective: String(t.objective ?? "").slice(0, 300),
  }));
}

/** Runs one task in isolation and returns its short result text (used only for the lightweight research/report delegation path). */
export async function runTask(task: PlannedTask): Promise<string> {
  return chatOnce(
    `You are the "${task.role}" specialist on a small AI build team. Do ONLY this one task, report back in 2-4 sentences what you'd do/found — no file blocks, this is a scoped sub-report the lead will use.`,
    task.objective,
  );
}
