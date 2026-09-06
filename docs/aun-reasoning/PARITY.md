# AUN1 reasoningCore — Web/Expo Parity Contract

`REASONING_CORE_VERSION = "1.0.0"` (exported from both `expo/lib/reasoningCore/types.ts`
and `web/src/lib/reasoningCore/types.ts` — identical value, checked by
`phase6Parity.contract.test.ts` on both platforms).

## What "parity" means here

Every deterministic (0-model-call) reasoningCore module — `confidence.ts`,
`sufficiency.ts`, `tiers.ts`, `understanding.ts`'s `fastSignals()`,
`requirementChecklist.ts`, `dependencyGraph.ts`, `critic.ts`'s rubric logic,
`clarification.ts`, `calibration.ts` — must produce byte-identical output on
web and Expo given the same input. This is enforced two ways:

1. **Source parity**: the two platform copies of a deterministic module are
   identical except for import paths and platform-labeling comments. Verified
   by `phase6Parity.contract.test.ts`, which reads both files, strips
   import lines and platform-labeling comment lines, and diffs the rest.
2. **Behavioral parity**: `phase2Parity.contract.test.ts` (pre-existing, Phase 2/6)
   already runs the same golden fixtures through both platforms'
   `understanding.ts`/`confidence.ts`/`requirementChecklist.ts` and asserts
   identical output. This is the model-independent behavioral half of the
   contract for the model-calling parts of Phase 1 (same action given the
   same model response), per the plan's explicit non-goal of byte-identical
   model text.

## Non-deterministic / platform-specific exceptions (documented, not silent)

- `clarificationStore.ts`, `decisionTimeline.ts`: persistence adapters
  (AsyncStorage vs localStorage) are intentionally platform-specific — their
  *behavior contract* (same event kinds, same graceful-degradation rule) is
  parity-checked instead of their source.
- `understanding.ts`'s model-calling branch and `critic.ts`'s `invokeAgent()`
  call: behavioral parity only (see above), never byte-identical model text.

## How to re-verify

- `cd expo && bun test lib/reasoningCore/phase6Parity.contract.test.ts`
- `cd web && bun test src/lib/reasoningCore/phase6Parity.contract.test.ts`
- `cd expo && bun test lib/reasoningCore/phase2Parity.contract.test.ts`
- `cd web && bun test src/lib/reasoningCore/phase2Parity.contract.test.ts`

Any future edit to a deterministic reasoningCore module must be applied to
**both** platform copies in the same change, or this parity test fails.
