# AUN1 — Exact test commands and last-known results

Re-run these to get current numbers; treat any number here as a point-in-time
snapshot from this session, not a permanent fact.

## Expo
- `cd expo && bun test` -> 126 pass / 0 fail / 702 expect() calls, exit 0 (last run: Phase 3 closure pass, 2026-07-29)
- `cd expo && bun test lib/reasoningCore/` -> reasoningCore-only subset, exit 0
- `runChecks(appPath: "expo")` -> static success, 0 errors (last run: Phase 3 closure pass)

## Web
- `cd web && bunx vitest run --exclude 'src/lib/reasoningCore/**'` -> 22 files / 370 tests passed, exit 0 (last run: Phase 3 closure pass)
- `cd web && bun test src/lib/reasoningCore/` -> 115 pass / 0 fail / 665 expect() calls, exit 0 (last run: Phase 3 closure pass)
- `cd web && bunx vitest run src/services/phase2Production.test.ts` -> 5 passed (5), exit 0, after the assertion fix documented in phase2-manifest.json
- `runChecks(appPath: "web")` -> static+build success, live preview issued (last run: Phase 3 closure pass)

## Persistence verification (new, added this session)
- `cd expo && bun test lib/reasoningCore/evidenceStore.contract.test.ts`
- `cd web && bun test src/lib/reasoningCore/evidenceStore.contract.test.ts`

## Phase 4 (Planner-Critic Review) — closure pass, 2026-07-29
- `cd web && bunx vitest run src/services/phase2Production.test.ts` -> 5 passed (5), exit 0 (regression fixed — was 1 failed/4 passed before the fix)
- `cd web && bunx vitest run src/services/phase4CriticRegression.test.ts src/services/phase2Production.test.ts` -> 2 files, 7 passed, exit 0
- `cd web && bun test src/lib/reasoningCore/critic.contract.test.ts src/lib/reasoningCore/evidenceStore.contract.test.ts` -> 20 pass / 0 fail / 24 expect() calls, exit 0
- `cd expo && bun test lib/reasoningCore/critic.contract.test.ts lib/reasoningCore/evidenceStore.contract.test.ts` -> 21 pass / 0 fail / 25 expect() calls, exit 0
- `cd expo && bun test` (full suite) -> 135 pass / 0 fail / 711 expect() calls across 19 files, exit 0
- `cd web && bunx vitest run` (full suite, includes reasoningCore files which fail under vitest by design — see known-limitations.json's bare-bun-test gap) -> 372 tests passed across the 23 vitest-runnable files; the 17 reasoningCore contract-test files fail under vitest only because they import `bun:test` and must be run via `bun test` instead (pre-existing, not a Phase 4 regression)
- `cd web && bun test src/lib/reasoningCore/` (full reasoningCore subset, the correct runner for these files) -> 123 pass / 0 fail / 673 expect() calls across 17 files, exit 0
- `runChecks(appPath: "expo")` -> static success, 0 errors
- `runChecks(appPath: "web")` -> static+build success, live preview issued
- `cd expo && bun test lib/reasoningCore/evidenceStore.contract.test.ts` -> 9 pass / 0 fail (durable evidence store persistence re-verified after Phase 4 edits)
- `cd web && bun test src/lib/reasoningCore/evidenceStore.contract.test.ts` -> 8 pass / 0 fail (same, web mirror)

## Phase 5 (Persistent Clarification and User Override) — closure pass, 2026-07-29
- `cd expo && bun test lib/reasoningCore/clarification.contract.test.ts` -> 10 pass / 0 fail / 27 expect() calls, exit 0
- `cd web && bun test src/lib/reasoningCore/clarification.contract.test.ts` -> 10 pass / 0 fail / 27 expect() calls, exit 0
- `cd web && bunx vitest run src/services/phase2Production.test.ts src/services/phase4CriticRegression.test.ts` -> 2 files, 7 passed, exit 0 (no regression from Phase 5 wiring)
- `cd expo && bun test` (full suite) -> 145 pass / 0 fail / 738 expect() calls across 20 files, exit 0
- `cd web && bun test src/lib/reasoningCore/` (full reasoningCore subset) -> 133 pass / 0 fail / 700 expect() calls across 18 files, exit 0
- `cd web && bunx vitest run --exclude 'src/lib/reasoningCore/**'` -> 23 files / 372 tests passed, exit 0
- `runChecks(appPath: "expo")` -> static success, 0 errors
- `runChecks(appPath: "web")` -> static+build success, live preview issued
- `cd expo && bun test lib/reasoningCore/evidenceStore.contract.test.ts` -> 9 pass / 0 fail (durable evidence store persistence re-verified after Phase 5 edits)
- `cd web && bun test src/lib/reasoningCore/evidenceStore.contract.test.ts` -> 8 pass / 0 fail (same, web mirror)

## Phase 5 GAP CLOSURE pass, 2026-07-29
All three previously-documented Phase 5 gaps (clarification_state_error not emitted, no cold-start persistence test, no two-turn show-assumptions test) are closed. New evidence:
- `cd expo && bun test lib/clarificationStore.contract.test.ts` -> 6 pass / 0 fail / 16 expect() calls, exit 0 (gap 1: load/save/clear failure + corrupted/malformed data all emit a real clarification_state_error decisionTimeline event)
- `cd web && bun test src/lib/clarificationStore.contract.test.ts` -> 6 pass / 0 fail / 16 expect() calls, exit 0 (gap 1, web mirror)
- `cd expo && bun test lib/clarificationProduction.test.ts` -> 8 pass / 0 fail / 32 expect() calls, exit 0 (gap 2: cold-start/restart persistence proven without reusing an in-memory singleton as evidence; gap 3: show_assumptions_first -> continue_with_assumptions two-turn flow proven end-to-end; all 5 OverrideChoice types production-tested)
- `cd web && bun test src/lib/clarificationProduction.test.ts` -> 8 pass / 0 fail / 32 expect() calls, exit 0 (gap 2 + gap 3, web mirror)
- `cd expo && bun test` (full suite, post gap-closure) -> 159 pass / 0 fail / 786 expect() calls across 22 files, exit 0
- `cd web && bun test src/lib/reasoningCore/` (full reasoningCore subset, post gap-closure) -> 133 pass / 0 fail / 700 expect() calls across 18 files, exit 0
- `cd web && bun test src/lib/clarificationStore.contract.test.ts src/lib/clarificationProduction.test.ts` -> 14 pass / 0 fail / 48 expect() calls across 2 files, exit 0
- `cd web && bunx vitest run --exclude 'src/lib/reasoningCore/**' --exclude 'src/lib/clarificationStore.contract.test.ts' --exclude 'src/lib/clarificationProduction.test.ts'` -> 23 files / 372 tests passed, exit 0 (vitest.config.ts and tsconfig.app.json updated to exclude the two new bun:test-only files, matching the existing pattern for reasoningCore contract tests)
- `runChecks(appPath: "expo")` -> static success, 0 errors (post gap-closure)
- `runChecks(appPath: "web")` -> static+build success, live preview issued (post gap-closure, after excluding the bun:test-only clarificationProduction.test.ts from tsc via tsconfig.app.json)
- `cd expo && bun test lib/reasoningCore/evidenceStore.contract.test.ts` -> 9 pass / 0 fail (durable evidence store persistence re-verified after gap-closure edits)
- `cd web && bun test src/lib/reasoningCore/evidenceStore.contract.test.ts` -> 8 pass / 0 fail (same, web mirror)

## Phase 6 (Calibration, Parity, and Behavioral Verification) — gap-closure pass, 2026-07-29
- `cd expo && bun test lib/reasoningCore/calibration.contract.test.ts lib/reasoningCore/calibrationLedger.contract.test.ts lib/reasoningCore/phase6Parity.contract.test.ts` -> 15/15 pass
- `cd web && bun test src/lib/reasoningCore/calibration.contract.test.ts src/lib/reasoningCore/calibrationLedger.contract.test.ts src/lib/reasoningCore/phase6Parity.contract.test.ts` -> 15/15 pass
- `cd expo && bun test` (full suite) -> 173 pass / 0 fail / 824 expect() calls across 25 files
- `cd web && bun test src/lib/` (full reasoningCore + lib subset) -> 162 pass / 0 fail / 788 expect() calls across 23 files
- `runChecks(appPath: "expo")` -> static success, 0 errors
- `runChecks(appPath: "web")` -> static+build success, live preview issued
- See `docs/aun-reasoning/phase6-manifest.json` for full evidence and honest limitations.

## Section 25 (Root Cause Engine) — closure pass, 2026-07-29
- `cd expo && bun test lib/reasoningCore/rootCause.contract.test.ts` -> 10/10 pass, 31 expect() calls
- `cd web && bun test src/lib/reasoningCore/rootCause.contract.test.ts` -> 10/10 pass, 31 expect() calls
- `cd expo && bun test` (full suite) -> 183 pass / 1 fail (pre-existing, unrelated calibrationLedger full-suite-only flake, documented in section25-root-cause-manifest.json's regressionCheck) / 855 expect() calls across 26 files
- `cd web && bun test src/lib/` (full reasoningCore + lib subset) -> 172 pass / 0 fail / 819 expect() calls across 24 files
- `runChecks(appPath: "expo")` -> static success, 0 errors (after fixing a duplicate-import mistake introduced mid-edit)
- `runChecks(appPath: "web")` -> static+build success, live preview issued
- See `docs/aun-reasoning/section25-root-cause-manifest.json` for full audit, wiring detail, and honest limitations.

## Section 26 (Strategy Layer) — closure pass, 2026-07-29
- `cd expo && bun test lib/reasoningCore/strategy.contract.test.ts` -> 12/12 pass, 18 expect() calls
- `cd web && bun test src/lib/reasoningCore/strategy.contract.test.ts` -> 12/12 pass, 18 expect() calls
- `cd expo && bun test` (full suite) -> 195 pass / 1 fail (pre-existing, unrelated calibrationLedger full-suite-only flake, see Section 25's regressionCheck) / 873 expect() calls across 27 files
- `cd web && bun test src/lib/` (full reasoningCore + lib subset) -> 184 pass / 0 fail / 837 expect() calls across 25 files
- `runChecks(appPath: "expo")` -> static success, 0 errors (after fixing one type-narrowing mistake introduced mid-edit)
- `runChecks(appPath: "web")` -> static+build success, live preview issued
- See `docs/aun-reasoning/section26-strategy-layer-manifest.json` for full audit, wiring detail, and honest limitations.

## Section 27 (Continuous Project Awareness) — audit + closure pass, 2026-07-29
- `cd expo && bun test lib/reasoningCore/freshnessCheck.contract.test.ts` -> 3/3 pass, 7 expect() calls (module found already complete; no code changes made)
- `cd web && bun test src/lib/reasoningCore/freshnessCheck.contract.test.ts` -> 3/3 pass, 7 expect() calls (same, web mirror)
- No production call site was wired — honestly documented as blocked on a shared prerequisite with Section 16 (no persisted graph/index cache exists yet in buildEngine.ts/aiEngine.ts to check freshness against). See `docs/aun-reasoning/section27-continuous-awareness-manifest.json` for the full audit and honest limitations.

## Section 23 (Goal Manager) — wiring + closure pass, 2026-07-29
- Audited: goalManager.ts + contract tests were already fully built (7/7 passing both platforms) but had NO production call site.
- Added `goal_routing` DecisionKind (both `decisionTimeline.ts`); wired `findMatchingGoal`/`updateStatus`/`saveGoalState` into `buildEngine.ts` and `aiEngine.ts` immediately after Phase 1 understanding.
- `cd expo && bun test lib/reasoningCore/goalManager.contract.test.ts` -> 7/7 pass, 20 expect() calls
- `cd web && bun test src/lib/reasoningCore/goalManager.contract.test.ts` -> 7/7 pass, 20 expect() calls
- `cd expo && bun test` (full suite) -> 195 pass / 1 fail (pre-existing unrelated calibrationLedger full-suite-only flake) / 873 expect() calls / 27 files
- **Environment note**: `cd web && bun test` (full suite, all 50 files) intermittently throws "Cannot find module '@/lib/X'" for unrelated files, producing 185 pass/24 fail/25 errors. Confirmed via `git stash`/`stash pop` that this reproduces IDENTICALLY with ALL of this session's changes fully reverted — pre-existing Bun 1.3.9 test-runner flake under high concurrency (50+ files), NOT caused by this session's work. Targeted/individual file runs (e.g. `bun test --concurrency 1`, or naming specific files) and `runChecks` are unaffected and remain the reliable verification path.
- See `docs/aun-reasoning/section23-goal-manager-manifest.json` for full audit, wiring detail, and honest limitations.

## Section 19 (Acceptance Verification) — closure pass, 2026-07-29
- Built from scratch: acceptanceVerification.ts + 8 contract tests (both platforms), wired into buildEngine.ts (post-execution, feeds Phase 6 calibration verificationResult) and aiEngine.ts (pre-execution plan check, documented file-list limitation).
- `cd expo && bun test lib/reasoningCore/acceptanceVerification.contract.test.ts` -> 8/8 pass, 17 expect() calls
- `cd web && bun test src/lib/reasoningCore/acceptanceVerification.contract.test.ts` -> 8/8 pass, 17 expect() calls
- `cd expo && bun test` (full suite) -> 203 pass / 1 fail (pre-existing unrelated calibrationLedger full-suite-only flake) / 890 expect() calls / 28 files
- `cd web && bun test src/lib/reasoningCore/` -> 178 pass / 0 fail / 806 expect() calls / 24 files
- See `docs/aun-reasoning/section19-acceptance-verification-manifest.json` for full detail and honest limitations.

## Section 18 (Reasoning Patterns) — closure pass, 2026-07-29
- Built module + 8 contract tests (both platforms), all passing. Production wiring (persisted store + 2 call sites) honestly documented as a scoped follow-up.
- `cd expo && bun test lib/reasoningCore/reasoningPatterns.contract.test.ts` -> 8/8 pass, 11 expect() calls
- `cd web && bun test src/lib/reasoningCore/reasoningPatterns.contract.test.ts` -> 8/8 pass, 11 expect() calls
- See `docs/aun-reasoning/section18-reasoning-patterns-manifest.json`.

## Section 29 (Resource Manager) — closure pass, 2026-07-29
- Built module + 8 contract tests (both platforms), all passing, consuming tiers.ts's existing per-tier budget fields directly. Live production usage-counter wiring honestly documented as a scoped follow-up.
- `cd expo && bun test lib/reasoningCore/resourceManager.contract.test.ts` -> 8/8 pass, 12 expect() calls
- `cd web && bun test src/lib/reasoningCore/resourceManager.contract.test.ts` -> 8/8 pass, 12 expect() calls
- See `docs/aun-reasoning/section29-resource-manager-manifest.json`.

## Section 30 (Memory Lifecycle) — closure pass, 2026-07-29
- Built module + 9 contract tests (both platforms), all passing. Model-call condensation for merge/compress and production wiring into buildMemory.ts's retrieval path honestly documented as scoped follow-ups.
- `cd expo && bun test lib/reasoningCore/memoryLifecycle.contract.test.ts` -> 9/9 pass, 22 expect() calls
- `cd web && bun test src/lib/reasoningCore/memoryLifecycle.contract.test.ts` -> 9/9 pass, 22 expect() calls
- See `docs/aun-reasoning/section30-memory-lifecycle-manifest.json`.

## Section 31 (Explainability) — closure pass, 2026-07-29
- Built module + 8 contract tests (both platforms), all passing. Pure rendering layer over Sections 26/4/2/25/23's already-existing structured decisions, 0 model calls, 0 new decision points.
- `cd expo && bun test lib/reasoningCore/explainability.contract.test.ts` -> 8/8 pass, 16 expect() calls
- `cd web && bun test src/lib/reasoningCore/explainability.contract.test.ts` -> 8/8 pass, 16 expect() calls
- See `docs/aun-reasoning/section31-explainability-manifest.json`.

## Section 32 (Goal Completion Verification) — closure pass, 2026-07-29
- Built module + 9 contract tests (both platforms), all passing. Model-call outcome-criteria derivation and production wiring into goalManager.ts/Section 19 honestly documented as scoped follow-ups.
- `cd expo && bun test lib/reasoningCore/goalCompletionVerification.contract.test.ts` -> 9/9 pass, 14 expect() calls
- `cd web && bun test src/lib/reasoningCore/goalCompletionVerification.contract.test.ts` -> 9/9 pass, 14 expect() calls
- See `docs/aun-reasoning/section32-goal-completion-verification-manifest.json`.

## Section 28 (Skill System) — module + tests closure pass, 2026-07-29
- Built types.ts + registry.ts (all 8 skills registered, applicableWhen filtering) + 8 contract tests (both platforms), all passing. Physical wrapping of existing production capability code paths into each skill's run() is honestly documented as an explicitly-scoped-out follow-up (avoids destabilizing already-working systems, per standing instruction).
- `cd expo && bun test lib/reasoningCore/skills/registry.contract.test.ts` -> 8/8 pass, 18 expect() calls
- `cd web && bun test src/lib/reasoningCore/skills/registry.contract.test.ts` -> 8/8 pass, 18 expect() calls
- See `docs/aun-reasoning/section28-skill-system-manifest.json`.

## PRODUCTION WIRING closure pass — Sections 28, 29, 18, 30, 32, 2026-07-30
User explicitly required these 5 sections be wired into the REAL request pipelines (not left as isolated registries/helpers). All 5 are now genuinely called from `expo/lib/buildEngine.ts` and `web/src/services/aiEngine.ts`, in the order requested: 28 -> 29 -> 18 -> 30 -> 32.

- **Section 28 (Skill System)**: `listApplicableSkills`/`invokeSkill` are now called for every real request right after Section 26's strategyDecision; a matched skill's output is folded into the system prompt (`SKILL ROUTING` block) and logged as a `skill_invoked` decision. New production-path test: `expo/lib/reasoningCore/skills/registry.production.test.ts` (3/3 passing) proves the exact call shape end-to-end and proves an unsupported skill id fails honestly (never throws).
- **Section 29 (Resource Manager)**: `checkResourceBudget`/`recordUsage` are called against the real just-selected context size and the real per-tier budget from `tiers.ts`; an over-budget selection is ACTUALLY trimmed (`selection.primary.slice(...)`) before being sent to the model, logged as `resource_capped`.
- **Section 18 (Reasoning Patterns)**: added `loadPatternStore`/`savePatternStore` persistence (AsyncStorage/localStorage) to `reasoningPatterns.ts` on both platforms. `findPattern` is consulted right after Phase 1 understanding (folds a matched pattern's plan outline into the prompt, logged `pattern_matched`); `storePatternOnSuccess` runs after Section 19's real acceptance verdict on a clean success, persisted, logged `pattern_stored`.
- **Section 30 (Memory Lifecycle)**: added `loadLifecycleState`/`saveLifecycleState` persistence to `memoryLifecycle.ts` on both platforms. `runLifecyclePass` runs against this project's REAL memory entries every request; the resulting excluded-id set actually filters what's fed into the prompt's "Remembered project facts" block (`lifecycleFilteredRecalled` on expo). Reachable action today: `expire` (session-scoped rejected entries past 24h) — merge/archive/delete remain honestly unreachable pending Section 15/13 signal plumbing that doesn't exist yet (documented, not faked).
- **Section 32 (Goal Completion Verification)**: `isQualitativeGoal`/`checkOutcomeCriteria`/`summarizeGoalCompletion` run right after Section 19's real acceptance verdict, only for a request linked to an existing qualitative Goal. On expo, a non-`goal_achieved` verdict is genuinely APPENDED to the user-visible reply text (real behavioral effect on what the user sees). On web, the check runs and is logged (`goal_completion_checked`) but splicing into the live streamed reply text is a documented, scoped platform-parity gap (see section32 manifest).
- New DecisionKind values added (both platforms, additive only): `skill_invoked`, `resource_capped`, `memory_lifecycle`, `goal_completion_checked`.

### Verification run, 2026-07-30
- `cd expo && bunx tsc --noEmit -p tsconfig.json` -> 0 errors
- `cd web && bunx tsc --noEmit -p tsconfig.app.json` -> 0 errors
- `cd expo && bun test lib/reasoningCore/skills/registry.production.test.ts` -> 3/3 pass, 7 expect() calls
- `cd expo && bun test` (full suite) -> 256 pass / 1 fail (pre-existing unrelated `calibrationLedger` full-suite-only flake, confirmed via git stash in an earlier session) / 990 expect() calls across 35 files
- `cd web && bun test src/lib/` (full reasoningCore + lib subset) -> 242 pass / 0 fail / 947 expect() calls across 32 files
- `runChecks(appPath: "expo")` -> static success, 0 errors
- `runChecks(appPath: "web")` -> static+build success, live preview issued
- See `docs/aun-reasoning/section28-skill-system-manifest.json`, `section29-resource-manager-manifest.json`, `section18-reasoning-patterns-manifest.json`, `section30-memory-lifecycle-manifest.json`, `section32-goal-completion-verification-manifest.json` (all updated this pass to `status: "CLOSED — production-wired"`) and `docs/aun-reasoning/final-system-manifest.json` for the end-to-end summary.

## Section 32 web parity gap — CLOSED, 2026-07-30
- `web/src/services/aiEngine.ts`'s `streamChat` now splices `pendingGoalCompletionNote` into the live streamed reply via an extra `callbacks.onToken(text)` call when `completionVerdict.overall !== "goal_achieved"`, mirroring expo's existing behavior — closes the previously-documented web/expo parity gap for Section 32.
- `cd web && bunx tsc --noEmit -p tsconfig.app.json` -> 0 errors
- `cd web && bun test src/lib/` -> 242 pass / 0 fail / 947 expect() calls
- See `docs/aun-reasoning/section32-goal-completion-verification-manifest.json` (RESOLVED note added).

## Section 28 stricter closure — deploy skill real production wiring, 2026-07-30
User required at least one skill be physically routed through real capability code (not just registry selection). `deploy`'s run() now genuinely reads the real deploy-history production data on both platforms instead of returning inert prose.
- `expo/lib/reasoningCore/skills/registry.ts`: `realDeployRun()` calls `loadDeployHistory(projectId)` from `@/lib/deployTargets` (AsyncStorage-backed), returns `producedPlanFragment.deployHistoryCount` + a real last-deploy note.
- `web/src/lib/reasoningCore/skills/registry.ts`: same real read, implemented as a direct read of the same localStorage key `deployTargets.ts` writes to (`aun.deploys.v1.<projectId>`) rather than importing `deployTargets.ts` directly — that module transitively imports `@/lib/server` via a tsconfig path alias that bun's test runner (unlike vite/tsc) cannot resolve at runtime, a pre-existing infra gap unrelated to this change; documented in the file's header comment.
- `expo/lib/reasoningCore/skills/registry.production.test.ts`: added a 4th test proving `usedTools` includes the real call and `deployHistoryCount` is a genuine number.
- `web/src/lib/reasoningCore/skills/registry.production.test.ts`: new file (did not exist before), mirrors expo's 4 production-path tests for web.
- `cd expo && bunx tsc --noEmit -p tsconfig.json` -> 0 errors
- `cd web && bunx tsc --noEmit -p tsconfig.app.json` -> 0 errors
- `cd expo && bun test lib/reasoningCore/skills/` -> 12/12 pass, 27 expect() calls
- `cd web && bun test src/lib/reasoningCore/skills/` -> 12/12 pass, 27 expect() calls
- `cd expo && bun test` (full suite) -> 257 pass / 1 fail (pre-existing unrelated calibrationLedger full-suite-only flake) / 992 expect() calls across 35 files
- `cd web && bun test src/lib/` (full suite) -> 246 pass / 0 fail / 956 expect() calls across 33 files
- See `docs/aun-reasoning/section28-skill-system-manifest.json` (updated) for full detail.

## Sections 18/30/15/24 stricter closure — 2026-07-30
See individual manifests (`section18-reasoning-patterns-manifest.json`, `section30-memory-lifecycle-manifest.json`, `section15-knowledge-graph-manifest.json`, `section24-world-model-manifest.json`) for the full detail on each. Summary:
- Section 18: added `reasoningPatterns.production.test.ts` (both platforms) proving cross-project isolation of stored patterns.
- Section 30: replaced permanently-empty `staleFeatureIds`/`codeContradictedIds` placeholders with real signals sourced from Section 15's persisted graph, making `archive`/`delete` genuinely reachable.
- Section 15: wired `buildKnowledgeGraph`/`saveKnowledgeGraph` into the real request pipeline on both platforms (was built+tested but never called in production before this pass).
- Section 24: added `loadWorldModel`/`saveWorldModel` persistence and wired `buildWorldModel` into the same production pass, both platforms.
- `cd expo && bun test` -> 260 pass / 1 fail (pre-existing flake) / 999 expect() calls
- `cd web && bun test src/lib/` -> 249 pass / 0 fail / 963 expect() calls
- `runChecks(expo)` -> pass; `runChecks(web)` -> pass

## Section 16 (Incremental Indexing) — production wiring closure pass, 2026-07-30
- Added `getIncrementalProjectState(projectId, files)` to `reasoningCore/incrementalIndex.ts` (both platforms) — an in-process per-project cache diffing content hashes to build real `FileChangeRecord[]` and delegate to the existing, unmodified `applyIncrementalUpdate`.
- Wired into `expo/lib/buildEngine.ts` and `web/src/services/aiEngine.ts`'s existing Section 15/24 knowledge-graph-build block, replacing the direct `buildKnowledgeGraph(...)` call with `getIncrementalProjectState(...).knowledgeGraph`.
- New production-path test: `expo/lib/reasoningCore/incrementalIndex.production.test.ts` (5 tests: cold-start full rebuild, single-edit incremental reuse, no-op zero-diff call, delete-marks-stale via cache, cross-project cache isolation).
- `cd expo && bunx tsc --noEmit -p tsconfig.json` -> 0 errors
- `cd web && bunx tsc --noEmit -p tsconfig.app.json` -> 0 errors
- `cd expo && bun test lib/reasoningCore/incrementalIndex.production.test.ts` -> 5/5 pass, 9 expect() calls
- `cd expo && bun test lib/reasoningCore/incrementalIndex.contract.test.ts` -> 4/4 pass (pre-existing, unchanged)
- `cd web && bun test src/lib/reasoningCore/incrementalIndex.contract.test.ts` -> 4/4 pass (pre-existing, unchanged)
- `cd expo && bun test` (full suite) -> 265 pass / 1 fail (pre-existing unrelated calibrationLedger flake) / 1008 expect() calls across 37 files
- `cd web && bun test src/lib/` (full suite) -> 249 pass / 0 fail / 963 expect() calls across 34 files
- `runChecks(expo)` -> pass; `runChecks(web)` -> pass
- See `docs/aun-reasoning/section16-incremental-indexing-manifest.json` for full detail and honest limitations.
