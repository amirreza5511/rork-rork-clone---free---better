---
name: "AUN Master Spec — Evidence-Based Gap Analysis and Full-Scope Roadmap"
overview: "A complete section-by-section review of the AUN master specification against what actually exists in the project today, backed by real source-code evidence, plus a roadmap that keeps every requirement in scope and shows which parts can run inside Rork and which need the desktop companion."
createdAt: 2026-09-22T17:17:35.573Z
---
# AUN Master Spec — Evidence-Based Gap Analysis and Full-Scope Roadmap

A complete section-by-section review of the AUN master specification against what actually exists in the project today, backed by real source-code evidence, plus a roadmap that keeps every requirement in scope and shows which parts can run inside Rork and which need the desktop companion.

## Important note on scope

The master specification is organized as 50 sections. The original 16-phase plan lives separately in the project's earlier runtime plan and is NOT replaced by this document — Part 0 below maps every one of those 16 phases, with its real current status, onto this roadmap. Sections 1-40 are the original development-platform plan; Sections 41-50 add the capabilities that were missing when the two plans were merged. Section 49 extends Section 37, and Section 50 extends Section 40. Everything below covers all 50 sections and all 16 phases. Nothing has been dropped, simplified, or postponed silently — items that cannot run in the browser are marked explicitly and given a home in the roadmap rather than being removed.

**Completion rule (applies to every line in this document):** a capability is never counted complete because its code, module, test file, or screen exists. It is complete only when it has been proven working end to end in the running product, on both apps where applicable, with the evidence stated. Earlier audits that marked phases "CLOSED" on the basis of code plus unit/contract tests are recorded below as "claimed closed, not re-verified" — not as complete.

---

## Part 0 — The original 16 phases, fully preserved

Status wording: "claimed closed" means an earlier audit declared it closed from code and tests; it has not been re-verified as working in the live product and is therefore NOT counted complete here.

1. **Phase 1 — One Unified Agent Runtime Pipeline.** Earlier audit itself says NOT closed (13 closed, 8 partial, 9 open of 30). Remaining open sections go into roadmap stage 1.
2. **Phase 2 — Project Brain.** Claimed closed (38/38). Master spec Section 42 still shows real gaps (unified graph, API-to-frontend links, proposed-edit impact). Roadmap stage 2.
3. **Phase 3 — Tool Intelligence Platform.** Claimed closed (45/45), with stated limits: local MCP not network-reachable, sandbox is timeout-only, verification is plausibility-only, no CLI execution. Those limits are carried into stages 4A and 5.
4. **Phase 4 — Autonomous Research Engine.** Claimed closed (39/39); processes already-fetched results, does not itself run concurrent live research. Re-verification in stage 1.
5. **Phase 5 — Multi-Agent Collaboration Platform.** Claimed closed (39/39); agent checks are static/keyword analysis. Extended by stages 4A and 14.
6. **Phase 6 — Persistent Project Memory 2.0.** Claimed closed (43/43). Feeds stage 3.
7. **Phase 7 — Verification & Self-Healing Platform.** NOT closed (26 of 39; Sections 2, 21, 22, 31-39 open). Live UI-clicking verification does not exist. Stage 1 plus stage 8 (browser automation provides real clicking).
8. **Phase 8 — Deployment & Workspace Intelligence.** Claimed 42/43 (Section 21 open). Vercel connector still missing — stage 11.
9. **Phase 9 — Continuous Learning & Evolution Engine.** PAUSED, not started. Stage 3.
10. **Phase 10 — Enterprise & Platform Infrastructure.** Not started. Stage 12.
11. **Phase 11 — Human Experience & Interaction Intelligence.** Not started. Stage 4 (visibility) and stage 1 (conversation quality).
12. **Phase 12 — Reasoning & Decision Intelligence (59 sections).** Not audited, not complete. A real deliberation engine exists (candidates, critique, vetoes, budgets, traces, deterministic fallback) and is the canonical decision authority — this covers parts of Sections 1, 2, 23-26, 28, 30, 32, 39, 44, 47-48 at code level only. The other sections (goal decomposition, constraint solver, assumption management, hypothesis testing, causal/counterfactual/analogical reasoning, reasoning and decision memory, audit log, accuracy and adversarial tests, parity, final audit) are open. Dedicated roadmap stage 2A.
13. **Phase 13 — Workflow & Automation Engine.** Not started. Stage 9.
14. **Phase 14 — General Intelligence Platform.** Not started (goal modules exist only as partial substrate). Stage 10.
15. **Phase 15 — Autonomous Business Platform.** Not started. Stage 13.
16. **Phase 16 — Digital Employee Platform.** Not started. Stage 14.

Also still open and preserved: the **Real Chat Quality Sprint** (user reported live chat still feels scripted; secondary reply paths not yet filtered) — stage 1.

---

## Part 0B — Non-negotiable requirements preserved explicitly

- **Genuine conversational AI with working Chat, Plan, and Build.** Code for all three modes exists, but the user's own live verdict is that chat still feels scripted and the quality sprint is open. Status: NOT complete. Must be proven in the live app, not by tests alone. Stage 1.
- **Automatic installation and integration of OpenCode and Claude Code.** Zero code exists. The product must detect, install, update, and connect both engines itself (through the companion) — manual setup instructions do not satisfy this. Stages 5, 6, 7.
- **Packaged, extensible Agents, Skills, and MCPs.** Registries exist but contain built-in entries only; a search for install/import/package mechanisms for agents, skills, or MCP servers returned nothing. Status: NOT built. Ships with a packaged default set and lets users add, install, enable, disable, and share new ones. Stage 4A.
- **Direct OpenRouter and OmniRoute connections.** OpenRouter code exists but must be re-verified live; OmniRoute has zero code. Stage 11 (OpenRouter re-verification also in stage 1).
- **One shared project and one shared sandbox across all coding engines.** Not built. The built-in engine, OpenCode, and Claude Code must all work on the same project files, same history, same checkpoints, and the same sandbox — never separate copies. Stage 6 establishes it; stage 7 must join it, not create a second one.
- **Reasoning & Decision Intelligence (Phase 12).** Stage 2A; the deliberation engine remains the decision authority.

---

## Part 1 — What exists today (evidence-backed)

### Code exists (NOT counted complete — end-to-end live verification still required)

- **The brain, conversation, and intent understanding (Sections 2, 11)** — real conversational engine with intent classification, Persian / Finglish / English handling, and ambiguity resolution. Evidence: the reasoning core's understanding and clarification modules.
- **Chat, Plan, and Build modes (Section 12)** — three modes with a router and a test suite that locks routing. NOT complete: the user reports live chat still feels scripted, and the chat quality sprint is open.
- **The ten-stage runtime pipeline (Section 41)** — this is genuinely built and is the strongest match in the whole document. The stage list in the runtime coordinator is exactly: intake, sanity gate, planning, scheduling, execution, tool use, verification, save, memory update, learning. Runs are started, each stage is recorded, stage order is verified, and a run can be formatted for display. Stale runs left over from an interruption are reconciled rather than dropped (Section 41.3), and only the sanity gate and verification stages are allowed to hold a run — which is the approval hold in Section 41.1 stage 7.
- **Memory and continuity (Section 22)** — persistent project memory, a canonical memory layer, memory lifecycle, and stored reasoning patterns. Projects resume across sessions.
- **Agents (Sections 15, 24)** — agent definitions, an orchestrator, task graphs with terminal states, shared agent memory, consensus, and verification.
- **Skills (Section 16)** — a real skill registry where skills call actual production code rather than returning text. The deploy skill genuinely reads real deployment history; a test asserts this.
- **MCP support (Section 17)** — MCP server registry and tool invocation, with honest messaging where a server is local-only and a browser cannot reach it.
- **Model providers, free-first (Sections 13.1, 13.5, 13.6, 14)** — OpenRouter, a gateway-routed provider set, and a free fallback that is never removed by any routing gate. A learning point records provider failures once so chat and build never learn different lessons. Dead models are quarantined; a provider that structurally cannot work from a browser is gated rather than deleted.
- **Live sandbox and preview (Sections 9, 10)** — a real bundler, a sandboxed preview frame, a runtime error reporter, and a hidden smoke-test frame that runs every build. On top of that there is a real in-browser Node sandbox that installs dependencies and runs server projects, with an honest capability message when the browser cannot support it.
- **Built-in coding tools, verification, recovery (Sections 25, 23)** — parser recovery with bounded same-provider retries, honest terminal failure messages that never tell the user to retry or simplify, self-debug that diagnoses before patching, regression checking, and checkpoints with compare and restore.
- **Resource budgets (Section 41.2, budget control)** — a multi-dimensional budget system covering files touched, tool calls, elapsed time, and context items, with tiered limits, mid-run stop, and an audit log proving the stop was safe.
- **Project import (Section 8, partial form)** — projects can be imported from a zip archive.
- **GitHub and Supabase connections (Section 18, partial)** — real GitHub token and user connection with publish-to-Pages, and Supabase URL and key connection used for real job storage.
- **Mobile development (Section 26)** — a working Expo companion app mirroring the studio.
- **Deployment (Section 18 partial, Section 29)** — GitHub Pages and self-hosted server publishing, with deployment history, a deployment planner, and release management.
- **A real desktop companion already exists** — the project already ships a companion install command and a token-based connection to it. The companion does CORS relay, publish-to-own-domain, Docker sandbox runs, and media downloads. This is the single most important fact in this analysis, and it changes the whole roadmap.

### Partially built

- **Project Brain (Section 42)** — a world model exists that detects external systems from package manifests and maps which files use them, and can report the impact of an external change. A dependency graph exists that extracts import relationships and even database table access. An architecture model classifies files into layers. What is missing from Section 42 is the unified graph that also covers API endpoints paired with the frontend calls that consume them, shared types across the stack, and the web/backend/mobile relationship. Architecture recognition in plain language (Section 42.2) is not exposed to the user. Change-impact analysis exists for external dependencies but not for an arbitrary proposed edit. Duplicate and dead-code detection (Section 42.4) does exist inside the workspace recommendations. Context slicing (Section 42.6) is partly served by the resource manager's context budget.
- **Local AI models (Section 13.4)** — Ollama setup instructions and discovery exist, but this has never been verified against a real running install.
- **Long-horizon goals (Section 45)** — goal definition, persistence, ownership, and completion verification exist. Multi-week sequencing, cross-goal resource allocation, trade-off analysis, and autonomous continuation do not.
- **Continuous learning (Section 43)** — reasoning patterns are stored and provider failures are learned from, which is real outcome-driven behaviour change. But there is no single engine that records engine/model/agent/skill choice, duration, retries, and user acceptance per run, and no way to answer "why did you choose this" from history. Section 43.1, 43.2, 43.3, and 43.4 are not properly closed.
- **Approval and safety (Section 30)** — a sanity gate and verification hold exist, there is a tool audit log, and consequential operations are gated. A user-configurable approval rules surface and autonomy level does not exist.
- **Task queue (Section 41.2)** — there is a prompt queue and task dependency ordering inside agent task graphs, but not a first-class cross-task queue with priority, scheduled start times, and safe parallelism.

### Not built at all

Each of these was searched for across the entire source tree and returned nothing:

- **Installable desktop application (Sections 3, 38)** — no Electron, no Tauri, no installer. The product is a browser studio plus an Expo app plus a Node companion script.
- **OpenCode and Claude Code (Sections 4, 5.2, 5.3, 6, 7, 33, 34)** — zero references anywhere. The engine manager, automatic and manual engine selection, cost-aware engine mode, the shared-project guarantee across three engines, and both worked examples are entirely absent. The specification calls the shared-project requirement one of the most important in the document.
- **OmniRoute (Section 13.2)** — no integration.
- **Vercel connector (Section 18)** — named as a required platform connection; not present as a connector.
- **Local file access (Section 19)** and **full computer control: screen, mouse, keyboard, desktop apps (Sections 20, 35)** — nothing. No screen capture, no input synthesis, no permission manager for local paths.
- **Browser automation (Section 21)** — no Playwright or equivalent.
- **Workflow and automation engine (Section 44)** — no workflow definitions, no scheduled triggers, no event/webhook triggers, no background workflow runs, no run history.
- **Enterprise infrastructure (Section 46)** — no organizations, teams, users, roles, permissions, or multi-tenant isolation. No plugin SDK, no marketplace, no API gateway or outbound webhooks, no distributed execution.
- **Autonomous business platform (Section 47)** — no CRM, marketing, finance, invoicing, support, contracts, logistics, HR, or analytics capability.
- **Digital employee platform (Section 48)** — no role definitions, no inter-role delegation, no role performance evaluation.

---

## Part 2 — Honest summary of the gap

Of the 50 sections: roughly 20 have substantial code, 9 have partial code, and 21 have none. Zero are counted complete under the completion rule until verified end to end in the live product. Of the 16 original phases: none is counted complete; 6 are claimed closed by earlier audits pending re-verification, 2 are admittedly unfinished, and 8 (including Reasoning & Decision Intelligence) are not started or not audited.

But the count understates the problem. The centre of gravity of the specification is an installable desktop application that installs and coordinates three coding engines and controls the computer. What exists is a browser studio with one engine. That is not a backlog — it is a different product shape. The specification anticipates exactly this and answers it directly: where a browser runtime cannot implement a desktop function, build the real companion component rather than pretending. The project has already started down that road, because a working companion with a token, a Docker sandbox, and a relay already exists. The roadmap below is built entirely around growing that companion instead of rebuilding anything.

---

## Part 3 — How the missing pieces attach to what already works

No working system needs to be replaced. Every missing capability has a natural attachment point that already exists:

- The ten-stage pipeline is already the single funnel every task passes through. Workflows, long-horizon goal steps, and business tasks all become new kinds of intake into that same pipeline rather than parallel systems. This is exactly what Section 41 demands and it is the reason the rest of the plan is affordable.
- The skill registry already wraps real production code behind a uniform interface. Business-domain capabilities and workflow step types become new registry entries, not a new subsystem.
- The agent system already has orchestration, task graphs, shared memory, and consensus. Digital-employee roles are an organizing layer over those agents, exactly as the specification says in Section 48.1 and 48.6 — not a new brain.
- The provider layer already has a router, a failure-learning point, and a free fallback. OmniRoute and additional providers become new entries behind the existing router.
- The companion already has a token, a relay, and a Docker sandbox. Engine installation, local file access, computer control, and browser automation all become new authorized endpoints on the companion, with the studio as the interface.
- The world model, dependency graph, and architecture model are the three-quarters-finished base of the Project Brain. They get unified and extended, not rewritten.
- The memory layer already records what happened. The learning engine reads from it rather than duplicating it.
- Checkpoints, budgets, the sanity gate, the audit log, and the honest-failure rules become the safety substrate that every new layer inherits automatically.

---

## Part 4 — What can run inside Rork and what cannot

**Can be built here, in the browser studio and the Expo app:**
Project Brain completion; the learning and evolution engine; the workflow engine's definitions, scheduling logic, run history, pause and resume; long-horizon goal management; the organization, roles, and permissions model; the plugin SDK contract and marketplace surface; all business-domain capability logic and reporting; the digital-employee role layer; OmniRoute and additional providers; the Vercel connector; engine selection UI and cost-aware mode; pipeline visibility; approval rules and autonomy levels.

**Requires the desktop companion, which already exists and must be extended:**
Installing and running OpenCode and Claude Code; the native execution harness running real commands and processes; access to real local files and folders with a permission manager; screen observation; mouse and keyboard control; desktop application interaction; browser automation; always-on background workflow execution; distributed or offloaded heavy builds.

**Requires an external service:**
Inbound webhooks and the public API gateway need a reachable endpoint. The project already has a Cloudflare functions area, which is the natural home.

**Cannot be verified from inside this environment at all:**
Anything touching a real Ollama install, a real OpenCode install, real screen or input control, or a real desktop OS. Those must be proven on the user's own machine.

---

## Part 5 — Roadmap, full scope preserved

Each stage is independently useful and leaves the product working. No stage deletes a requirement.

1. **Finish the current baseline.** Close the known failing tests, wire the remaining clarification call sites, and close the mobile parity gaps. Also: finish the Real Chat Quality Sprint until Chat, Plan, and Build are proven genuinely conversational in the live app; close Phase 1's and Phase 7's open sections; re-verify the "claimed closed" phases (2-6, 8) and the OpenRouter connection live, downgrading any that fail.
2. **Complete the Project Brain (Section 42).** Unify the world model, dependency graph, and architecture model into one project graph; add API-to-frontend and cross-stack links; expose plain-language architecture recognition and proposed-change impact analysis to the user.
2A. **Reasoning & Decision Intelligence (Phase 12, all 59 sections).** Audit every section against the existing deliberation engine, then build the missing ones — goal decomposition, constraint solving, assumptions, hypothesis testing, causal/counterfactual/analogical reasoning, reasoning and decision memory, audit log, human decision gates, fast/deep path selection — with accuracy, adversarial, stress, failure-injection, and parity tests, and prove every real decision in the running app goes through it.
3. **Build the learning and evolution engine (Section 43, Phase 9).** Record every pipeline run's choices and outcome, detect patterns, feed adjusted preferences back into the model router and engine selection, and make "why did you choose this" answerable from real history.
4. **Complete the pipeline surface (Sections 41.2, 41.4, 30).** A real task queue with priority, dependencies, scheduling, and parallelism; user-visible stage-by-stage progress; configurable approval rules and autonomy levels (with Phase 11 human-experience work).
4A. **Packaged and extensible Agents, Skills, and MCPs.** A packaged default set shipped with the product, plus a real package format and install/enable/disable/update flow for user-added agents, skills, and MCP servers, all running through the same pipeline, budgets, and safety gates.
5. **Grow the companion into the native execution harness (Sections 4.3, 19).** Authorized local file access with a permission manager, real command and process execution, and a clean contract between studio and companion. This is the hinge for everything that follows.
6. **Engine manager and OpenCode (Sections 4.1, 4.4, 5.2, 6, 7, 34).** Automatically install, detect, update, launch, and route to OpenCode through the companion; one shared project AND one shared sandbox for every engine, with conflict handling; automatic, manual, and cost-aware selection.
7. **Claude Code (Sections 4.2, 5.3, 33).** The second external engine, automatically installed and joined to the same shared project and sandbox, completing the three-engine requirement.
8. **Computer control and browser automation (Sections 20, 21, 35).** Screen observation, mouse, keyboard, desktop interaction, and browser workflows — all through the companion, all behind explicit per-capability permission and the existing approval gate.
9. **Workflow and automation engine (Section 44).** Definitions, manual, scheduled, and event triggers, background execution, pause, resume, crash recovery, run history, and the safety rules for consequential steps.
10. **Long-horizon goal management (Section 45).** Multi-week planning, cross-goal resource allocation, trade-off analysis, autonomous continuation within the configured autonomy level.
11. **Remaining providers and connectors (Sections 13.2, 13.3, 13.4, 18).** OmniRoute, additional providers, verified local models, and the Vercel connector.
12. **Enterprise infrastructure (Section 46).** Organizations, teams, users, role-based permissions, tenant isolation in the data model, plugin SDK, marketplace surface, API gateway and webhooks, distributed execution.
13. **Autonomous business platform (Section 47).** All eight business domains, grounded in real connected systems, with explicit authorization for consequential actions and plain-language reporting.
14. **Digital employee platform (Section 48).** Roles over the existing agents, delegation, collaboration, reporting, performance evaluation, and full user oversight.
15. **Installable desktop application (Sections 3, 38).** Package the studio and companion into one installed product with a real installer, first-run setup, and update flow. Placed last deliberately: by this point everything it needs to host already exists and works.

---

## Part 6 — Rules that hold across every stage

- Nothing already working gets deleted or replaced.
- No button that only prints success. No simulated engine output. No fabricated provider, tool, computer action, workflow run, learning result, or business outcome.
- Every new layer routes through the existing ten-stage pipeline and inherits its budgets, sanity gate, verification, approval hold, audit log, and honest-failure rules.
- Consequential actions always require explicit authorization, including inside automated workflows and when performed by a digital employee.
- Anything that cannot be proven from inside this environment is reported as unverified rather than claimed as done.
- Code, modules, tests, or screens existing is never evidence of completion; only live end-to-end proof is.
- All 16 original phases and every requirement in Part 0B stay in scope; none may be merged away, shortened, or dropped.
