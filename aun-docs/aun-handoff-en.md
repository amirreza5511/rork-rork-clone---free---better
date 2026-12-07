---
name: "AUN Deep Mind — Complete Handoff Document for OpenCode"
overview: "A single complete English handoff document covering everything built so far, everything still unfinished, and the exact rules any other AI builder must follow so it does not break what already works."
createdAt: 2026-09-13T07:23:34.780Z
---
# AUN Deep Mind — Complete Handoff Document for OpenCode

A single complete English handoff document covering everything built so far, everything still unfinished, and the exact rules any other AI builder must follow so it does not break what already works.

> **Purpose of this document.** This is a handoff specification for an external autonomous coding agent (OpenCode) running on the user's own Windows machine. It is written in English and includes technical identifiers deliberately — the reader is a machine, not a person. Everything below is verified against the real repository, not assumed.

---

# PART 0 — READ THIS FIRST (non-negotiable rules)

These rules come from ~20 plans of hard experience. Violating any one of them has already broken production at least once.

1. **Never delete anything.** No module, no test, no safety gate, no recovery path, no memory store. Every change is additive or a wire-up. If something looks dead, prove it with a repo-wide search before touching it.
2. **Two platforms, always.** `web/` (Vite + React, tests via `vitest`) and `expo/` (React Native, tests via `bun:test`). A change to shared reasoning logic must land on both or state honestly why it is single-platform.
3. **Validation gate after every edit.** `runChecks` must report 0 errors on both `web` and `expo`. No exceptions, no "I'll fix it later".
4. **Baseline proof by names, never by counts.** There are known pre-existing test failures (listed in Part 3). To claim "no regression", compare the *names and assertion messages* of failing tests before and after. Comparing counts is how false "all green" claims happen.
5. **No cosmetic completion.** Do not mark a section CLOSED by silently narrowing what it asked for. If only half is achievable, write "PARTIALLY CLOSED" plus the exact remaining gap. The existing plans do this rigorously — match that standard.
6. **No fabricated capabilities.** AUN once reported five tool names that do not exist anywhere in the codebase (`hub_repo_search`, `hf_fs`, `microsoft_docs_search`, `search_project`, `delegate_to_agent`). Only Context7 and DeepWiki are real MCP servers here. Never let a model describe a capability that is not in a verified inventory.
7. **Reuse, do not rebuild.** Almost every "missing" feature already exists somewhere and is simply not wired. Search first. The single biggest lesson of this project: *building a capability is not the same as connecting it.*
8. **Evidence over assertion.** Every claim of "done" needs a real test against a real module, plus a passing check run. Tests that mock the thing being tested prove nothing.

---

# PART 1 — WHAT AUN DEEP MIND IS

A browser-based AI app-builder studio (like Rork/Lovable) plus a companion Expo mobile app. The user describes an app in chat; AUN plans it, writes the code, verifies it builds, self-debugs failures, remembers the project, and deploys it.

**Repository layout**
- `web/` — the main studio. Vite + React + TypeScript + Tailwind + shadcn/ui. Primary files: `src/services/aiEngine.ts` (the generation engine, ~3500 lines), `src/pages/Workspace.tsx` (the build UI and primary call site), `src/lib/` (~305 files of reasoning/memory/agent modules), `src/lib/providers.ts` (AI provider routing).
- `expo/` — the mobile builder. `lib/reasoningCore/` (68 files, shared reasoning), `lib/buildEngine.ts`, `app/build/[id].tsx` (primary mobile call site).
- `functions/` — Cloudflare functions.
- `.rork/plans/` — 20 plan documents with detailed IMPLEMENTATION RECORD sections. **These are the real source of truth for status.** Read them.
- `docs/aun-reasoning/` — 27 reasoning design documents.

**Provider model.** AUN chains multiple free AI providers with automatic failover: Groq, Cerebras, Gemini, Mistral, OpenRouter, Cohere, plus a Rork Cloud backstop that is never dropped from the chain. Order lives in `FREE_KEY_ORDER` in `web/src/lib/providers.ts`.

---

# PART 2 — EVERYTHING BUILT (20 plans, chronological)

## Era 1 — The product itself
- **AUN Deep Mind — All You Need** — the 3D-styled browser studio, MCP store, project persistence, free model providers. COMPLETE except Phase 12 (see Part 3).
- **Chat-first home redesign** — homepage is a single large chat box; type an idea, building starts. COMPLETE.
- **Real memory, working MCP, more free models, sandbox, debugger** — durable per-project memory, live sandbox, better error-fixing. COMPLETE.

## Era 2 — Making the brain smarter
- **Smarter + remove build limits** — whole-project awareness, automatic pre-display bug fixing, larger app support. COMPLETE.
- **Architecture upgrade (5 phases)** — Prompt Queue, Project Memory, Checkpoint & Rollback, evidence-first Self-Debugger, Agent Tasks. ALL 5 COMPLETE.
- **Phase 6 — Self-Improvement Engine + Verification Harness** — AUN observes its own failures and prepares benchmarked improvements in an isolated Candidate; never touches Stable without explicit approval. COMPLETE.
- **Phase 6 leftovers** — the two missing evidence detectors, live phone-to-studio sync, actionable source proposals. COMPLETE.

## Era 3 — Mobile and architecture
- **Expo app = full AI builder** — the phone app gained its own real chat + build screen; no longer watch-only. COMPLETE.
- **Full capability roadmap — 29 phases** — the master reference document connecting memory, routing, pipeline, agents, tools, project map, context selection, search, precise edits, verification, regression detection, debugging, budgets, caching, progress, architecture modelling, and learning. REFERENCE DOCUMENT, phases realised across other plans.
- **Phase 0 — Baseline Architecture Audit** — read-only inventory of every existing module on both platforms. COMPLETE.

## Era 4 — Reliability (four consecutive plans)
- **Fix build reliability, refresh data-loss, cross-device sync** — COMPLETE. Includes a real fix where the resume-wrapper text "ALREADY COMPLETED" was silently inflating the debug-round budget because the substring "complete" is a big-build signal for the effort sizer.
- **Website build reliability (Persian plan)** — COMPLETE.
- **Final Architecture Reliability** — single source of truth for job completion, verification, retries, cancellation. COMPLETE.
- **Intelligence Upgrade — Project Brain & Agents** — structural project understanding before editing. COMPLETE.

## Era 5 — Real reasoning
- **Fill the 5 missing AUN v2 blueprint pieces** — all 5 DONE: Mission Controller (the "is this worth doing?" gate), Smart Model Routing (cheap model for easy work, strongest only for hard), Decision Timeline (why is this here / what replaced it), Success Metrics dashboard, Multi-destination Deployment with auto-rollback.
- **AUN1 — Self-Checking Reasoning** — the largest plan. Shared reasoning core across web+Expo: semantic understanding, multi-dimensional confidence scoring with real evidence, self-recheck against mapped corrective actions, independent critic reviewing every plan, unanswered questions persisted across sessions, self-calibrating thresholds, long-term goal management, world modelling, root-cause diagnosis, explicit strategy selection, standardized skills, resource budgets, memory lifecycle, decision explanation, real goal-completion verification. COMPLETE (full pipeline intentionally gated to `large_critical` tier for cost control — that is deliberate, not a shortcut).
- **AUN2 Phase 1 — One Unified Agent Runtime** — every request flows through one traceable ten-stage pipeline (intake, sanity_gate, planning, scheduling, execution, tool_use, verification, save, memory_update, learning) on both platforms. MOSTLY DONE — see Part 3 for the exact open sections.
- **Deliberation loop (5 passes)** — replaced the rule-engine with a genuine deliberation loop across 11 decision domains, BuildSession persistence, turn ledger, circuit breaker, skill auto-matching, retired-model migration, capability grounding. ALL 5 PASSES COMPLETE.
- **Decide and build, not chat** — AUN recognises Persian and Finglish statements of intent as real build orders instead of small talk, and chooses an approach itself instead of offering a framework menu. COMPLETE, 24/24 tests.
- **Provider Router hardening** (no plan file — shipped directly) — dead-model quarantine plus browser-blocked provider gate. COMPLETE, 28/28 tests. Details in Part 4.

---

# PART 3 — EVERYTHING STILL OPEN (the actual work)

This is the real backlog. Each item states where it lives and what "done" means.

## 3.1 — Failing tests (fix these and the ground becomes trustworthy)

**Web: 12 failing out of 937.** Three fail at import level (whole file cannot load) — those are likely one shared broken import each and are the cheapest wins:
- `src/lib/deploymentWorkspacePlatform.contract.test.ts`
- `src/lib/researchEngine.contract.test.ts`
- `src/lib/websiteDesignSprintPhase1.contract.test.ts`

Nine fail at assertion level:
- `buildSessionWiring.production.test.ts` — `applyGoalOwnership` real call site does not write the goal verdict into BuildSession; cross-project isolation across wired subsystems
- `memoryUnification.contract.test.ts` — `goalMemoryStore.applyGoalOwnership` dual-write to a project record
- `researchPipelineEndToEnd.production.test.ts` — full-pipeline signal coverage; checkpointing against unknown session id must be a safe no-op
- `uxIntelligenceSprintTwo.contract.test.ts` — conversation-ownership flagging (two cases)
- `websiteSprintSection11 / 18 / 3.contract.test.ts` — design critique scoring, completion standard, visual critique on clean UI
- `phase2Production.test.ts` — ambiguous request must short-circuit via Phase 1 clarify before any generation call
- `routing.test.ts` — a genuine greeting with an active goal must resolve to BUILD

**Expo: 8 failures + 2 errors.** Not individually catalogued yet — first job is to catalogue them by name.

**Note:** `applyGoalOwnership` appears in two separate failing suites. That is likely one root cause, not two.

## 3.2 — AUN2 Phase 1 open sections
From the plan's own honest audit (Section 30): **OPEN — Sections 4, 6, 7, 8, 10, 11, 14, 17, 23, 26.** **PARTIALLY CLOSED — 2, 3, 16 (mobile), 27.**

Named remaining gaps:
- Mobile has no in-app runtime-trace viewer (web has one in the Workspace Status dropdown). Section 20 parity gap.
- Mobile has no project-file checkpoint system to unify with web's `checkpoints.ts`. Its only checkpoint concept is the unrelated clarification checkpoint. Section 16 parity gap.
- Secondary/non-primary commit paths were never individually reverified for all ten stages — only the primary path is proven end to end.
- Section 27 (Failure Injection): no simulated storage-write-failure or crash-mid-run test exists.

## 3.3 — Memory unification (Phase 6) open sections
- Sections 9, 10, 11, 13, 15, 17 (Architectural Decision, Code Change, Failure, Deployment, Tool Usage, Requirement memory) are never individually audited against the unified layer as their own named sections.
- Sections 29–34 and 38–42: memory compression beyond the bounded slice, memory lifecycle, privacy, permissions, audit log, backup/recovery, plus a stress/failure-injection/parity/regression suite scoped to the full 43-section checklist.
- Several taxonomy categories are **write-only with no reader anywhere**: `build`, `shared_runtime` (as its own concept), `episodic`, `semantic`, `procedural`. A separate, lower-priority gap from "a reader exists but bypasses the dispatcher".
- No dedicated regression-test file confirms every previously-CLOSED category's original non-unified behaviour is byte-for-byte unchanged.

## 3.4 — Phase 7 open sections
**OPEN — Sections 2, 21, 22, 31–39.** Specifically: no dedicated ordered verification-pipeline object distinct from the sequence of already-wired checks; no dedicated deployment-verification/production-monitoring module beyond `deployTargets.ts`; Sections 31–39 (production wiring through final audit) deferred until the module set stabilises.

## 3.5 — Phase 8
One genuine narrow gap: **Section 21 (Technical Debt Detection) is PARTIALLY CLOSED** — duplicate/dead-code/TODO signals exist, but there is no complexity or churn scoring. 42 of 43 sections closed.

## 3.6 — Parser and recovery regression suite
Ten named regression scenarios were specified and **never written**. This is explicitly recorded as real unfinished work:
truncated patch · complete patch in background reply · prose-before-patch · multi-patch-with-truncated-last · provider-disconnect-mid-block · reconnect-during-recovery · fallback-completes-missing-block · exactly-once-commit · malformed-patch-never-corrupts · never-asked-to-simplify.

## 3.7 — Clarification ownership
Only the primary sufficiency-clarify branch routes through the ownership check. **Three other real clarify call sites on each platform do not:** Phase 1's `requiresClarification` short-circuit, Phase 4 / Section 32's goal-completion clarify, and Phase 1 Section 2's confidence-based `clarify`. The overlap heuristic is also conservative token-matching, not semantic — a paraphrased question with no shared vocabulary is missed.

## 3.8 — Deliberation quality
Deliberation is still **sequential and silent while it runs**. The user sees nothing during it. Carried forward unresolved from pass 3.

## 3.9 — Local AI never verified
Phase 12 of the original plan. Settings has a full Ollama / LM Studio section with a CORS guide and a test button, and `providers.ts` has real local-server discovery (tries OpenAI-compatible `/v1/models`, then Ollama's native `/api/tags`). **None of it has ever been verified against a real Ollama install.** Treat offline building as NOT DONE until tested. This is one of the things only OpenCode can actually do, since it runs on the user's machine.

## 3.10 — Master Integration (deferred, ~80% unverifiable from the cloud sandbox)
These live on the user's Windows machine and cannot be tested from the Rork sandbox:
- **OpenCode adapter** — a single adapter so AUN can delegate work to OpenCode. Agreed as the next major step.
- **Ollama** — local model runtime (see 3.9).
- **Colibrì** — memory router.
- **Claude-Mem** — memory backend.
- **DeepSeek Harness** — model runtime.
- **Multi-backend memory router** — agreed to be built LAST, after the OpenCode adapter.

---

# PART 4 — RECENT PRODUCTION FIXES (do not undo these)

Real defects found in live user traffic. Each has a permanent regression test.

**Retired Gemini model.** `gemini-2.5-flash` is retired by Google and returns hard HTTP 404 on every request. It was the shipped default *and* already persisted in existing users' saved settings, where stored values beat defaults. Fixed via `LIVE_GEMINI_MODEL = "gemini-2.0-flash"` plus a `RETIRED_MODELS` migration in `loadProviderSettings()` that rewrites dead models already in storage. A default change alone would have helped nobody who had used the app before.

**Dead-model quarantine.** `web/src/lib/providers.ts` gained `markProviderDeadModel` / `providerDeadModel` / `clearProviderDeadModels`. A 404 is not a cooldown — waiting cannot revive a deleted model — so the quarantine has **no expiry**, but it is keyed **by model**, so changing the model in Settings clears it automatically.

**Single learning point.** `recordProviderFailure(provider, model, message)` in `aiEngine.ts` is the one place that maps a failure to a routing consequence: quota-429 → 6h cooldown, 404 → quarantine, everything else → no change. Both the chat failure site and the build permanent-error site call it, so chat and build can never learn different lessons from the same error. 413 and 5xx/stall deliberately change nothing about routing.

**NVIDIA NIM is CORS-blocked.** Verified by direct preflight probe: Groq, Cerebras, Gemini, Mistral, OpenRouter and Cohere all return `access-control-allow-origin`; NVIDIA (`https://integrate.api.nvidia.com/v1/chat/completions`) returns HTTP 200 with **no** CORS header at all, so a browser blocks it 100% of the time. It shipped with a seeded key, so it burned two guaranteed-failing attempts in every user's chain. Fixed with `BROWSER_BLOCKED_PROVIDERS` / `isBrowserBlockedProvider` and a first branch in `providerDisabledReason`. **NVIDIA was not deleted** — it remains usable through a personal server relay. This is a capability fact, not a transient outage, which is why it is a hardcoded gate with probe evidence in the comment rather than a learned quarantine.

**Skills could never fire.** `web/src/lib/skills.ts` ships ten built-in skills including `skill-3d-website` (a complete three.js brief with a pinned importmap). Every built-in shipped `enabled: false` and `activeSkillTexts()` returned only enabled skills — so the best 3D instructions in the codebase sat one function call away from the prompt and never entered it. Fixed with `skillTextsForRequest(requestText)`, which auto-matches built-ins by subject (including Finglish and Persian spellings, because that is how requests actually arrive), deduped by id, with an explicit user toggle always outranking the auto-match.

**Capability grounding.** The chat system prompt now carries an authoritative block listing the real skill inventory with true enabled-state and the actually-connected MCP servers with real tool counts, plus an instruction to say "not sure" rather than invent. A model cannot report capabilities it was never given.

---

# PART 5 — KNOWN LANDMINES

- Repo-wide search times out at 60 seconds. Scope every search to `web/src` or `expo/lib`.
- Very large multi-file edits fail JSON parsing. Split them.
- Always re-read a file immediately before editing it.
- Expo lint requires `@rork-ai/toolkit-sdk@0.3.0`.
- `web/src/services/aiEngine.ts` is ~3500 lines and `Workspace.tsx` is the primary build call site — most wiring work lands in these two files. Changes there need extra care.
- Persian and Finglish input is normal, not an edge case. Any language heuristic must handle both. Understanding must never depend on message length; a short statement of intent is still a build order. Question-shaped messages stay ambiguous.
- One decision per request: the router's decision is final. `isConversational` survives only as a safety net for resume/reconnect entry points.
- Deterministic modules are evidence providers, safety vetoes, budget constraints and deterministic fallbacks — never the decision authority. The deliberation engine is the canonical decision authority in the real pipeline, not an advisory add-on.

---

# PART 6 — SUGGESTED SEQUENCE (not a mandate)

The user has explicitly stated there is no priority order and wants the whole picture. This is offered only as a dependency-aware ordering, to be ignored freely:

1. Catalogue the Expo failures by name, then fix the three web import-level failures (cheapest, unblocks whole suites).
2. Fix `applyGoalOwnership` — one root cause, two failing suites.
3. Write the ten parser/recovery regression scenarios (3.6) — highest protection per unit of effort.
4. Wire the three remaining clarify call sites (3.7).
5. Close the mobile parity gaps: runtime-trace viewer, project-file checkpoints.
6. Verify Ollama end-to-end on the real machine (3.9) — only OpenCode can do this.
7. Build the OpenCode adapter.
8. Build the multi-backend memory router last.

---

# PART 7 — DEFINITION OF DONE

A task is done when all five hold:
1. A real test exercises the real module (not a mock of the thing under test) and passes.
2. `runChecks` reports 0 errors on both `web` and `expo`.
3. The full suite shows the same failing test **names** as before, or fewer.
4. Both platforms are covered, or the single-platform reason is written down.
5. The relevant plan file in `.rork/plans/` gains an honest IMPLEMENTATION RECORD entry stating what closed, what is still open, and the evidence for both.
