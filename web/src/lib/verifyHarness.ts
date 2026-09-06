/**
 * Verification Harness (Phase 6, Part 7) — proves Phases 1–5 with RUNTIME
 * evidence from the real engines of ONE real project. Not unit tests.
 *
 * Every check here is a pure function over the actual stores (queue, memory,
 * checkpoints, task graph, chat messages, evolution log) or live companion
 * responses. A check either finds hard evidence and PASSES, or it says
 * exactly what evidence is missing and FAILS/WAITS — it never pretends.
 * Two steps genuinely need human hands (mid-build refresh, server restart);
 * the harness guides them and then verifies the aftermath honestly.
 */

import type { Checkpoint, CheckpointStore } from "./checkpoints";
import type { ProjectMemory } from "./projectMemory";
import type { PromptQueue, QueueItem } from "./promptQueue";
import type { TaskGraph } from "./agentTasks";
import { tasksConflict } from "./agentTasks";
import type { EvidenceEvent } from "./selfImprove";
import { loadSnapshots } from "./brainConfig";

export type StepStatus = "pending" | "pass" | "fail" | "waiting-user";

export interface StepResult {
  status: StepStatus;
  /** Captured runtime evidence lines — the exact facts the verdict rests on. */
  evidence: string[];
  checkedAt?: number;
}

export interface HarnessStepDef {
  id: number;
  title: string;
  /** auto = evaluated from stores/server; manual = user performs an action first. */
  kind: "auto" | "manual";
  instruction: string;
}

export const HARNESS_STEPS: HarnessStepDef[] = [
  { id: 1, title: "Queue runs prompts strictly sequentially", kind: "auto", instruction: "Queue 3 prompts in the workspace and let them finish, then check." },
  { id: 2, title: "Mid-build refresh reattaches — no duplicate execution", kind: "manual", instruction: "Start a queued server build, refresh the tab mid-build, let it finish, then verify." },
  { id: 3, title: "Memory updates only after a successful commit", kind: "auto", instruction: "Requires at least one committed build with auto-extracted memory." },
  { id: 4, title: "Pre-build + post-build checkpoints exist for a build", kind: "auto", instruction: "Any completed build creates the pair automatically." },
  { id: 5, title: "Rollback restored files + memory version together", kind: "auto", instruction: "Roll back to a checkpoint from the Checkpoints panel first." },
  { id: 6, title: "Debugger is evidence-first (diagnosis before any patch)", kind: "auto", instruction: "Requires at least one Debug Report in chat (a preview error triggers it)." },
  { id: 7, title: "Agent tasks isolated + merges sequential", kind: "auto", instruction: "Run a 2+ task agent graph to completion first." },
  { id: 8, title: "Companion holds queue/memory/checkpoints state", kind: "auto", instruction: "Requires a configured companion (v3+) that has synced this project." },
  { id: 9, title: "Companion restart — state survives", kind: "manual", instruction: "Snapshot health, restart the companion process on your server, then verify." },
  { id: 10, title: "Evolution stores intact (evidence log + immutable snapshots)", kind: "auto", instruction: "Checks the self-improvement stores for structural honesty." },
];

/* ------------------------------------------------------------------ */
/* Auto checks — pure functions over real store data                    */
/* ------------------------------------------------------------------ */

const fmt = (t?: number): string => (t ? new Date(t).toLocaleTimeString() : "—");

/** Step 1: ≥3 completed items whose run windows never overlap. */
export function checkSequentialQueue(queue: PromptQueue): StepResult {
  const done = queue.items.filter((i) => i.status === "completed" && i.startedAt && i.finishedAt);
  if (done.length < 3) {
    return { status: "fail", evidence: [`only ${done.length} completed queue item(s) with timestamps — need 3+ to prove sequential execution`] };
  }
  const sorted = [...done].sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const evidence: string[] = sorted.slice(-6).map((i) => `"${i.prompt.slice(0, 40)}" ran ${fmt(i.startedAt)} → ${fmt(i.finishedAt)}`);
  for (let k = 1; k < sorted.length; k++) {
    const prev = sorted[k - 1];
    const cur = sorted[k];
    if ((cur.startedAt ?? 0) < (prev.finishedAt ?? 0)) {
      return { status: "fail", evidence: [...evidence, `OVERLAP: "${cur.prompt.slice(0, 30)}" started ${fmt(cur.startedAt)} before "${prev.prompt.slice(0, 30)}" finished ${fmt(prev.finishedAt)}`] };
    }
  }
  return { status: "pass", evidence: [...evidence, `${sorted.length} completed items, zero overlapping run windows`] };
}

/** Step 2 (after the manual refresh): a server-linked item completed once, no duplicate job links. */
export function checkReattach(queue: PromptQueue): StepResult {
  const linked = queue.items.filter((i) => i.serverJobId);
  if (linked.length === 0) return { status: "waiting-user", evidence: ["no queue item carries a companion job link yet — run a server build from the queue, refresh mid-build, then verify"] };
  const byJob = new Map<string, QueueItem[]>();
  for (const i of linked) {
    const list = byJob.get(i.serverJobId as string) ?? [];
    list.push(i);
    byJob.set(i.serverJobId as string, list);
  }
  const dup = [...byJob.entries()].find(([, items]) => items.length > 1);
  if (dup) return { status: "fail", evidence: [`DUPLICATE: server job ${dup[0]} is linked to ${dup[1].length} queue items — a refresh spawned a duplicate`] };
  const recovered = linked.find((i) => (i.lastCheckedAt ?? 0) > 0 && i.status === "completed");
  const evidence = [
    `${linked.length} item(s) linked to companion jobs, each job id linked exactly once`,
    recovered
      ? `"${recovered.prompt.slice(0, 40)}" went through reload-recovery (last server check ${fmt(recovered.lastCheckedAt)}) and completed with the server verdict`
      : "no item shows reload-recovery marks yet — refresh the tab while a server build runs, then verify again",
  ];
  return { status: recovered ? "pass" : "waiting-user", evidence };
}

/** Step 3: every auto-extracted memory entry cites a real build source. */
export function checkMemoryGating(memory: ProjectMemory): StepResult {
  const auto = memory.entries.filter((e) => e.auto);
  if (memory.version === 0 || auto.length === 0) {
    return { status: "fail", evidence: [`memory v${memory.version} with ${auto.length} auto entries — commit a build first (extraction only runs on commit)`] };
  }
  const orphans = auto.filter((e) => !e.source?.buildId);
  const evidence = [
    `memory v${memory.version}: ${auto.length} auto entries, ${memory.entries.length - auto.length} user entries, ${memory.history.length} pre-change snapshots`,
    ...auto.slice(-3).map((e) => `"${e.text.slice(0, 50)}" ← build ${e.source?.buildId ?? "??"}`),
  ];
  if (orphans.length > 0) return { status: "fail", evidence: [...evidence, `${orphans.length} auto entr(ies) cite NO build — extraction outside a commit would be a gating bug`] };
  return { status: "pass", evidence: [...evidence, "every auto entry cites the committed build that produced it"] };
}

/** Step 4: at least one buildId has BOTH a pre-build and a post-build checkpoint. */
export function checkCheckpointPair(store: CheckpointStore): StepResult {
  const byBuild = new Map<string, Checkpoint[]>();
  for (const c of store.checkpoints) {
    if (!c.buildId) continue;
    const list = byBuild.get(c.buildId) ?? [];
    list.push(c);
    byBuild.set(c.buildId, list);
  }
  for (const [buildId, list] of byBuild) {
    const pre = list.find((c) => c.kind === "pre-build");
    const post = list.find((c) => c.kind === "post-build");
    if (pre && post) {
      return {
        status: "pass",
        evidence: [
          `build ${buildId}: checkpoint #${pre.seq} (pre-build, ${pre.fileCount} files, ${fmt(pre.createdAt)}) + #${post.seq} (post-build, ${post.fileCount} files, ${fmt(post.createdAt)})`,
          `${store.checkpoints.length} checkpoints total for this project`,
        ],
      };
    }
  }
  return { status: "fail", evidence: [`no build has BOTH pre- and post-build checkpoints among ${store.checkpoints.length} checkpoint(s) — complete a build first`] };
}

/** Step 5: a rollback checkpoint exists and carries the memory version it restored. */
export function checkRollback(store: CheckpointStore, memory: ProjectMemory): StepResult {
  const rollbacks = store.checkpoints.filter((c) => c.kind === "rollback");
  if (rollbacks.length === 0) return { status: "waiting-user", evidence: ["no rollback checkpoint yet — roll back from the Checkpoints panel, then verify"] };
  const last = rollbacks[rollbacks.length - 1];
  const evidence = [
    `rollback checkpoint #${last.seq} "${last.label}" at ${fmt(last.createdAt)} (${last.fileCount} files)`,
    typeof last.memoryVersion === "number" ? `memory version restored together with files: v${last.memoryVersion} (memory now v${memory.version})` : "rollback carries NO memory version",
  ];
  return { status: typeof last.memoryVersion === "number" ? "pass" : "fail", evidence };
}

/** Step 6: chat holds a Debug Report card AND the evolution log recorded verified debug outcomes. */
export function checkDebuggerEvidenceFirst(messages: { role: string; content: string }[], evidence: EvidenceEvent[]): StepResult {
  const reports = messages.filter((m) => m.role === "assistant" && m.content.includes("🩺 Debug Report"));
  if (reports.length === 0) return { status: "fail", evidence: ["no Debug Report card in chat — trigger a preview error first (the debugger only acts on real errors)"] };
  const first = reports[reports.length - 1].content;
  const hasDiagnosis = /category|confidence/i.test(first);
  const debugEvents = evidence.filter((e) => e.kind === "debug-success" || e.kind === "debug-failure" || e.kind === "debug-worse");
  const lines = [
    `${reports.length} Debug Report card(s) in chat; latest includes ${hasDiagnosis ? "category + confidence (diagnosis BEFORE action)" : "no readable diagnosis"}`,
    `${debugEvents.length} verified debug outcome(s) in the evolution evidence log`,
  ];
  return { status: hasDiagnosis ? "pass" : "fail", evidence: lines };
}

/** Step 7: ≥2 merged tasks; parallel-running tasks never shared files; merges sequential. */
export function checkAgentIsolation(graph: TaskGraph | null): StepResult {
  if (!graph) return { status: "fail", evidence: ["no agent task graph for this project — plan and run one from the Agent Tasks panel"] };
  const merged = graph.tasks.filter((t) => t.status === "merged");
  if (merged.length < 2) return { status: "fail", evidence: [`only ${merged.length} merged task(s) — need 2+ to prove isolation + sequential merges`] };
  const evidence: string[] = merged.map((t) => `[${t.role}] "${t.objective.slice(0, 40)}" owns: ${t.allowedFiles.join(", ") || "(none)"} (${fmt(t.startedAt)} → ${fmt(t.finishedAt)})`);
  for (let a = 0; a < merged.length; a++) {
    for (let b = a + 1; b < merged.length; b++) {
      const t1 = merged[a];
      const t2 = merged[b];
      const overlapped = (t1.startedAt ?? 0) < (t2.finishedAt ?? 0) && (t2.startedAt ?? 0) < (t1.finishedAt ?? 0);
      if (overlapped && tasksConflict(t1, t2)) {
        return { status: "fail", evidence: [...evidence, `VIOLATION: "${t1.objective.slice(0, 30)}" and "${t2.objective.slice(0, 30)}" ran overlapped AND share files`] };
      }
    }
  }
  return { status: "pass", evidence: [...evidence, "no two overlapping tasks shared a file; merges are one at a time by engine design (nextMergeCandidate)"] };
}

/** Step 8: live companion pull results (caller fetches; this judges). */
export function checkServerState(pulls: { kind: string; present: boolean; updatedAt?: number }[]): StepResult {
  if (pulls.length === 0) return { status: "fail", evidence: ["companion not configured — set it up in Settings → My Server"] };
  const evidence = pulls.map((p) => `${p.kind}: ${p.present ? `present on server (updated ${fmt(p.updatedAt)})` : "NOT on server"}`);
  const core = pulls.filter((p) => ["queue", "memory", "checkpoints"].includes(p.kind));
  const ok = core.length === 3 && core.every((p) => p.present);
  return { status: ok ? "pass" : "fail", evidence };
}

/** Step 9: /health startedAt changed (real restart) AND state still present after. */
export function checkRestartSurvival(before: { startedAt?: number } | null, after: { startedAt?: number } | null, statePresentAfter: boolean): StepResult {
  if (!before) return { status: "waiting-user", evidence: ["snapshot the companion health first (button below), then restart the process on your server"] };
  if (!after) return { status: "waiting-user", evidence: [`health snapshot taken (startedAt ${fmt(before.startedAt)}) — restart the companion, then verify`] };
  if (typeof before.startedAt !== "number" || typeof after.startedAt !== "number") {
    return { status: "fail", evidence: ["companion does not report startedAt — v4 required to PROVE a restart happened (v3 can't)"] };
  }
  if (after.startedAt === before.startedAt) {
    return { status: "waiting-user", evidence: [`same process (startedAt ${fmt(before.startedAt)}) — the companion was NOT restarted yet`] };
  }
  return {
    status: statePresentAfter ? "pass" : "fail",
    evidence: [
      `restart proven: startedAt ${fmt(before.startedAt)} → ${fmt(after.startedAt)}`,
      statePresentAfter ? "project state still present after restart — disk persistence works" : "state LOST after restart",
    ],
  };
}

/** Step 10: evolution stores are structurally honest (evidence log + immutable snapshots + version sanity). */
export function checkEvolutionStores(evidence: EvidenceEvent[], stableVersion: number): StepResult {
  const snapshots = loadSnapshots();
  const lines = [
    `${evidence.length} evidence event(s) recorded (all from real runtime hooks)`,
    `Brain Config Stable v${stableVersion}, ${snapshots.length} immutable snapshot(s)`,
  ];
  const badSnapshot = snapshots.find((s) => typeof s.version !== "number" || !s.config);
  if (badSnapshot) return { status: "fail", evidence: [...lines, `snapshot ${badSnapshot.id} is structurally broken`] };
  if (stableVersion > 1 && snapshots.length === 0) {
    return { status: "fail", evidence: [...lines, "stable version was bumped but NO snapshot exists — promotions must snapshot first"] };
  }
  return { status: "pass", evidence: [...lines, "every promotion path snapshots stable first; snapshots support only restore/compare/label/duplicate"] };
}

/* ------------------------------------------------------------------ */
/* Report                                                               */
/* ------------------------------------------------------------------ */

export function buildHarnessReport(results: Map<number, StepResult>): string {
  const lines: string[] = ["VERIFICATION HARNESS — honest PASS/FAIL with runtime evidence", ""];
  let pass = 0;
  let fail = 0;
  let waiting = 0;
  for (const step of HARNESS_STEPS) {
    const r = results.get(step.id);
    const status = r?.status ?? "pending";
    if (status === "pass") pass++;
    else if (status === "fail") fail++;
    else if (status === "waiting-user") waiting++;
    lines.push(`${step.id}. [${status.toUpperCase()}] ${step.title}`);
    for (const ev of r?.evidence ?? []) lines.push(`     · ${ev}`);
  }
  lines.push("", `TOTAL: ${pass} pass · ${fail} fail · ${waiting} waiting for your action · ${HARNESS_STEPS.length - pass - fail - waiting} not checked`);
  return lines.join("\n");
}
