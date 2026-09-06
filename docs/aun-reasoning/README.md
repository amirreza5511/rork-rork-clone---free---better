# AUN1 Reasoning Evidence Store (durable)

This directory is the single durable, tracked evidence location for the AUN1 plan
(`.rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md`).

`.rork/aun1/` was used earlier in this project and was found missing from disk on
two separate occasions despite being written — it is NOT part of either app's
tracked source tree (`expo/`, `web/`) and must never be used again for manifests,
evidence snapshots, golden fixtures, checkpoints, or phase reports. This folder
(`docs/aun-reasoning/`) replaces it as the one shared durable location for all
current and future phases.

## Files
- `phase1-manifest.json` — Phase 1 (Semantic Understanding) evidence, regenerated
- `phase2-manifest.json` — Phase 2 (Evidence-Based Confidence) evidence, regenerated
- `phase3-manifest.json` — Phase 3 (Sufficiency + Re-check Loop) evidence, regenerated
- `phase4-manifest.json` — Phase 4 (Planner-Critic Review) evidence, written live as Phase 4 is implemented
- `parity-golden.json` — Web/Expo deterministic parity fixture results, regenerated
- `known-limitations.json` — consolidated, cross-phase list of honest known limitations
- `test-commands.md` — exact commands + exit codes + result counts for every suite run against this plan

## Regenerated data disclosure
Every manifest below marked `"regenerated": true` was reconstructed from this
session's live command output and direct source reads (call-site audits, `bun
test`/`vitest` runs, `runChecks`), NOT from prior conversation text and NOT from
memory of values that could no longer be independently re-verified. Where an
exact original number could not be independently re-derived, the field is
explicitly marked `"exactValueUnavailable": true` rather than guessed.

## Persistence verification
Both platforms carry a contract test that asserts every file listed above
physically exists on disk:
- `expo/lib/reasoningCore/evidenceStore.contract.test.ts`
- `web/src/lib/reasoningCore/evidenceStore.contract.test.ts`

These run as part of each platform's normal `bun test`/`runChecks` cycle, so a
future missing-evidence-store regression fails the build instead of going
unnoticed.
