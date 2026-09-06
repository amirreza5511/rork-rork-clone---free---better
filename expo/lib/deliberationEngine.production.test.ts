/**
 * AUN2 — DELIBERATION ENGINE production tests (mobile parity).
 *
 * Mirrors web/src/test/deliberationEngine.production.test.ts capability for
 * capability, proving Expo/Web parity for the canonical decision authority.
 *
 * Real engine (`reasoningCore/deliberation.ts`), real wiring layer
 * (`reasoningCore/deliberationWiring.ts`), real canonical BuildSession —
 * nothing mocked except AsyncStorage, which has no React Native runtime here,
 * and the model TRANSPORT (`deps.complete`), which is a genuine
 * dependency-injected seam in production on both platforms.
 */

import { describe, expect, test, mock, beforeEach } from "bun:test";

const store = new Map<string, string>();
mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: async (k: string) => {
      store.delete(k);
    },
  },
}));

import {
  deliberate,
  formatDeliberationTrace,
  applyDeliberatedIntent,
  buildInvalidatedDirections,
  ALL_CRITIQUE_DIMENSIONS,
  ALL_DELIBERATION_DOMAINS,
  type DeliberationInput,
  type DeliberationVeto,
} from "@/lib/reasoningCore/deliberation";
import { standardVetoes, evidence as ev, traceToRecord, decideByDeliberation } from "@/lib/reasoningCore/deliberationWiring";
import { loadBuildSession, formatBuildSessionSummary, recordDeliberationVerification } from "@/lib/buildSession";
import type { UnderstandingResult } from "@/lib/reasoningCore/types";

function transport(script: { proposal: unknown; critique: unknown }[]): {
  complete: (prompt: string) => Promise<string>;
  calls: string[];
} {
  const calls: string[] = [];
  let round = 0;
  return {
    calls,
    complete: async (prompt: string) => {
      calls.push(prompt);
      const isProposal = prompt.includes("MATERIALLY DIFFERENT candidate approaches");
      const step = script[Math.min(round, script.length - 1)];
      if (isProposal) return JSON.stringify(step.proposal);
      round += 1;
      return JSON.stringify(step.critique);
    },
  };
}

function baseInput(overrides: Partial<DeliberationInput> = {}): DeliberationInput {
  return {
    domain: "architecture_selection",
    requestText: "build me a booking site for my dental clinic",
    evidence: [ev("project_files", "projectIndex", "the project has no files yet — this is a first build")],
    invalidatedDirections: [],
    vetoes: [],
    deterministicFallback: { chosen: "patch", mappedOption: "patch", reason: "file-count arithmetic said 1 file" },
    ...overrides,
  };
}

beforeEach(() => {
  store.clear();
});

describe("AUN2 mobile parity — the engine owns every major decision domain", () => {
  test("all eleven required decision domains exist as first-class engine domains", () => {
    expect(ALL_DELIBERATION_DOMAINS).toEqual([
      "intent_interpretation",
      "unstated_requirement_inference",
      "question_necessity",
      "planning",
      "architecture_selection",
      "design_direction",
      "execution_strategy",
      "rejection_handling",
      "agent_selection",
      "tool_selection",
      "response_planning",
    ]);
  });

  test("the six rubrics critic.ts left permanently stubbed are now real qualitative critique dimensions", () => {
    for (const stubbed of ["regression_risk", "security_impact", "schema_migration_risk", "dependency_order", "api_compatibility", "deployment_impact"]) {
      expect(ALL_CRITIQUE_DIMENSIONS).toContain(stubbed as (typeof ALL_CRITIQUE_DIMENSIONS)[number]);
    }
  });
});

describe("AUN2 mobile capability 1 — two materially different architectures", () => {
  test("generates multiple original candidates with assumptions and sacrifices, and overrules the deterministic answer", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            {
              approach: "A single-page site with an embedded third-party scheduling widget",
              reasoning: "E1 shows no existing code to preserve.",
              assumptions: ["the clinic already has a scheduling provider account"],
              sacrifices: ["no control over the booking UI", "vendor lock-in"],
              mappedOption: "patch",
            },
            {
              approach: "A multi-page site with a first-party booking flow backed by our own availability model",
              reasoning: "Owning availability lets the clinic encode per-treatment appointment lengths.",
              assumptions: ["the clinic can define treatment durations"],
              sacrifices: ["materially more work up front"],
              mappedOption: "split_into_subtasks",
            },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C1", dimension: "longevity", severity: "serious", argument: "A vendor widget cannot encode per-treatment durations." }],
          comparisons: [{ dimension: "longevity", preferredCandidateId: "C2", overCandidateId: "C1", why: "C2 encodes real constraints; C1 caps them at the vendor's model." }],
          winnerId: "C2",
          winningReason: "C2 wins on longevity and fit: it expresses per-treatment appointment lengths, which C1 structurally cannot.",
          rejected: [{ candidateId: "C1", reason: "vendor widget cannot express the clinic's scheduling constraints" }],
          allCandidatesWeak: false,
          confidence: 0.82,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(baseInput(), { complete: t.complete });

    expect(decision.trace.candidates.length).toBeGreaterThanOrEqual(2);
    const approaches = decision.trace.candidates.map((c) => c.approach);
    expect(new Set(approaches).size).toBe(approaches.length);
    for (const c of decision.trace.candidates) {
      expect(c.assumptions.length).toBeGreaterThan(0);
      expect(c.sacrifices.length).toBeGreaterThan(0);
    }
    expect(decision.source).toBe("deliberated");
    expect(decision.chosen).toContain("first-party booking flow");
    expect(decision.chosen).not.toBe("patch");
    expect(decision.mappedOption).toBe("split_into_subtasks");
  });

  test("the winning approach is original prose, not a value from any production enum", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Treat opening hours as the source of truth and generate slots from them", reasoning: "r", assumptions: ["a"], sacrifices: ["s"], mappedOption: null },
            { approach: "Model each dentist as an independent calendar and merge availability", reasoning: "r", assumptions: ["a"], sacrifices: ["s"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C1", dimension: "longevity", severity: "serious", argument: "one shared calendar breaks with two dentists" }],
          comparisons: [{ dimension: "overall", preferredCandidateId: "C2", overCandidateId: "C1", why: "per-dentist calendars survive hiring" }],
          winnerId: "C2",
          winningReason: "Per-dentist calendars survive growth.",
          rejected: [{ candidateId: "C1", reason: "breaks with two dentists" }],
          allCandidatesWeak: false,
          confidence: 0.7,
          unresolvedAmbiguity: null,
        },
      },
    ]);
    const decision = await deliberate(baseInput(), { complete: t.complete });
    expect(["patch", "refactor", "rewrite", "split_into_subtasks", "ignore_defer", "ask_user"]).not.toContain(decision.chosen);
    expect(decision.chosen.split(" ").length).toBeGreaterThan(4);
  });
});

describe("AUN2 mobile capability 2 — the engine rejects its own first proposal", () => {
  test("discards every first-round candidate and regenerates from first principles", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Bolt a booking form onto the existing brochure page", reasoning: "cheapest", assumptions: [], sacrifices: [], mappedOption: "patch" },
            { approach: "Add a slightly bigger booking form to the same brochure page", reasoning: "still cheap", assumptions: [], sacrifices: [], mappedOption: "patch" },
          ],
        },
        critique: {
          critiques: [
            { candidateId: "C1", dimension: "fit_to_project_purpose", severity: "fatal", argument: "A form that emails the clinic does not book anything." },
            { candidateId: "C2", dimension: "fit_to_project_purpose", severity: "fatal", argument: "Same flaw at a larger size." },
          ],
          comparisons: [],
          winnerId: null,
          winningReason: "Neither candidate actually books an appointment.",
          rejected: [],
          allCandidatesWeak: true,
          confidence: 0.2,
          unresolvedAmbiguity: null,
        },
      },
      {
        proposal: {
          candidates: [
            { approach: "Derive bookable slots from per-dentist working hours and confirm instantly", reasoning: "completes the real job", assumptions: ["hours are known"], sacrifices: ["needs an availability model"], mappedOption: "split_into_subtasks" },
            { approach: "Request-then-confirm queue where staff approve each request", reasoning: "fits triage clinics", assumptions: ["staff action the queue"], sacrifices: ["not instant"], mappedOption: "refactor" },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C4", dimension: "user_real_dissatisfaction", severity: "serious", argument: "A queue leaves the patient uncertain." }],
          comparisons: [{ dimension: "user_real_dissatisfaction", preferredCandidateId: "C3", overCandidateId: "C4", why: "Instant confirmation removes the uncertainty." }],
          winnerId: "C3",
          winningReason: "Instant confirmation from real per-dentist hours actually completes a booking.",
          rejected: [{ candidateId: "C4", reason: "leaves the patient waiting" }],
          allCandidatesWeak: false,
          confidence: 0.86,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(baseInput(), { complete: t.complete });

    const round1 = decision.trace.candidates.filter((c) => c.round === 1);
    expect(round1.length).toBe(2);
    for (const c of round1) {
      expect(decision.trace.rejected.some((r) => r.candidateId === c.id)).toBe(true);
    }
    const round2 = decision.trace.candidates.filter((c) => c.round === 2);
    expect(round2.every((c) => c.fromFirstPrinciples)).toBe(true);
    expect(decision.source).toBe("deliberated_first_principles");
    expect(decision.chosen).not.toContain("brochure page");

    const regenPrompt = t.calls.find((c) => c.includes("FIRST-PRINCIPLES ROUND"));
    expect(regenPrompt).toBeDefined();
    expect(regenPrompt).toContain("Do NOT repair, blend, or restate those");
  });
});

describe("AUN2 mobile capability 3 — low-quality design detected without complaint keywords", () => {
  test("judges design quality from evidence when the request contains no complaint at all", async () => {
    const input = baseInput({
      domain: "design_direction",
      requestText: "here is my current site, add a contact page",
      evidence: [ev("existing_design", "projectIndex", "index.html uses three font families and five accent colors")],
      deterministicFallback: { chosen: "trust-first corporate layout", mappedOption: null, reason: "business-type regex matched local-service" },
    });
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Add the contact page in the existing visual language", reasoning: "consistency", assumptions: ["the design is intentional"], sacrifices: ["propagates the current design"], mappedOption: null },
            { approach: "Introduce one type scale and a single accent color, then add the contact page inside that system", reasoning: "E1 shows accumulation, not a system", assumptions: ["owner accepts tightening"], sacrifices: ["touches existing pages"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C1", dimension: "design_quality", severity: "fatal", argument: "Consistency with an incoherent design is not a virtue: three font families and five accents (E1) read as unfinished." }],
          comparisons: [{ dimension: "design_quality", preferredCandidateId: "C2", overCandidateId: "C1", why: "C2 replaces accumulation with a system." }],
          winnerId: "C2",
          winningReason: "The existing design is low quality by evidence (E1), so the new page belongs inside a real system.",
          rejected: [{ candidateId: "C1", reason: "would propagate an incoherent visual language" }],
          allCandidatesWeak: false,
          confidence: 0.78,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(input, { complete: t.complete });

    expect(/\b(bad|ugly|broken|hate|don'?t like|fix|awful|terrible)\b/i.test(input.requestText)).toBe(false);
    const designCritique = decision.trace.critiques.find((c) => c.dimension === "design_quality");
    expect(designCritique?.severity).toBe("fatal");
    expect(decision.chosen).toContain("one type scale");
    expect(decision.trace.winningReason).toContain("low quality");
  });
});

describe("AUN2 mobile capability 4 — unstated intent inferred from project evidence", () => {
  test("infers the requirement behind the request and folds it into the real UnderstandingResult", async () => {
    const base: UnderstandingResult = {
      normalizedRequest: "add a booking button to the homepage",
      primaryGoal: "add a booking button to the homepage",
      requestedDeliverables: ["add a booking button to the homepage"],
      explicitConstraints: [],
      prohibitedChanges: [],
      affectedPlatforms: ["both"],
      likelyProjectAreas: [],
      ambiguities: [],
      assumptions: [],
      requiresClarification: false,
      clarificationQuestion: null,
      semanticIntentConfidence: 0.4,
      source: "fast_path",
    };
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "A button is enough; wire it to a mailto link", reasoning: "literal reading", assumptions: ["the clinic reads email"], sacrifices: ["no confirmation"], mappedOption: null },
            { approach: "The button implies a destination that does not exist yet: a booking page, an availability source and a confirmation", reasoning: "E1 shows no booking page or confirmation path", assumptions: ["the clinic wants appointments"], sacrifices: ["more scope than literally asked"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C1", dimension: "fit_to_project_purpose", severity: "fatal", argument: "A mailto button does not produce an appointment." }],
          comparisons: [{ dimension: "fit_to_project_purpose", preferredCandidateId: "C2", overCandidateId: "C1", why: "Only C2 results in a booked appointment." }],
          winnerId: "C2",
          winningReason: "Per E1 there is no destination behind the button, so the unstated requirement is the booking path itself.",
          rejected: [{ candidateId: "C1", reason: "a button to nowhere" }],
          allCandidatesWeak: false,
          confidence: 0.8,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(
      baseInput({
        domain: "unstated_requirement_inference",
        requestText: "add a booking button to the homepage",
        evidence: [ev("project_files", "projectIndex", "index.html and styles.css only; no booking page, no availability data")],
        deterministicFallback: { chosen: "no unstated requirements inferred", mappedOption: null, reason: "the deterministic path never inferred unstated requirements" },
      }),
      { complete: t.complete },
    );

    expect(decision.chosen).toContain("does not exist yet");
    expect(decision.trace.winningReason).toMatch(/E1/);
    expect(decision.chosen).not.toBe("no unstated requirements inferred");

    const applied = applyDeliberatedIntent(base, decision);
    expect(applied.primaryGoal).not.toBe(base.primaryGoal);
    expect(applied.assumptions.some((a) => a.includes("appointments"))).toBe(true);
  });
});

describe("AUN2 mobile capability 5 — global rejection causes first-principles redesign", () => {
  test("invalidates interpretation, architecture and design before deliberating again", async () => {
    const invalidated = buildInvalidatedDirections({
      interpretation: "a brochure site that lists services",
      architectureSummary: "single index.html with inline styles",
      designDirection: "trust-first corporate layout",
      previouslyRejected: ["previously rejected design: teal gradient hero"],
    });
    expect(invalidated.length).toBe(4);

    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "A task-first site organised around booking, insurance and emergencies", reasoning: "the rejected version was clinic-centric", assumptions: ["patients arrive with a task"], sacrifices: ["less brand storytelling"], mappedOption: null },
            { approach: "An editorial trust-led site leading with named dentists", reasoning: "trust is the barrier", assumptions: ["real photos exist"], sacrifices: ["slower path to booking"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C2", dimension: "user_real_dissatisfaction", severity: "serious", argument: "Another brand-led layout risks repeating what was rejected." }],
          comparisons: [{ dimension: "user_real_dissatisfaction", preferredCandidateId: "C1", overCandidateId: "C2", why: "A task-first structure is a genuine departure." }],
          winnerId: "C1",
          winningReason: "The rejected direction was clinic-centric and brochure-shaped; task-first is a real departure rather than a restyle.",
          rejected: [{ candidateId: "C2", reason: "too close to the rejected brochure" }],
          allCandidatesWeak: false,
          confidence: 0.8,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(
      baseInput({
        domain: "rejection_handling",
        requestText: "I don't like any of this, start over",
        invalidatedDirections: invalidated,
        vetoes: standardVetoes({ understanding: null, boundaryFlags: [], fileBudget: null, invalidatedDirections: invalidated }),
      }),
      { complete: t.complete },
    );

    expect(t.calls[0]).toContain("GLOBALLY REJECTED");
    expect(t.calls[0]).toContain("single index.html with inline styles");
    expect(decision.trace.invalidatedDirections).toEqual(invalidated);
    expect(decision.chosen).toContain("task-first");
  });

  test("a candidate restating a globally rejected direction is blocked by the veto", async () => {
    const invalidated = ["previous architecture: single index.html with inline styles"];
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "single index.html with inline styles, but with nicer spacing", reasoning: "minimal", assumptions: [], sacrifices: [], mappedOption: null },
            { approach: "A multi-page structure with a shared stylesheet and per-task pages", reasoning: "real departure", assumptions: ["ok to add pages"], sacrifices: ["more files"], mappedOption: null },
          ],
        },
        critique: { critiques: [], comparisons: [], winnerId: "C1", winningReason: "smallest change", rejected: [], allCandidatesWeak: false, confidence: 0.6, unresolvedAmbiguity: null },
      },
    ]);
    const decision = await deliberate(
      baseInput({
        domain: "rejection_handling",
        invalidatedDirections: invalidated,
        vetoes: standardVetoes({ understanding: null, boundaryFlags: [], fileBudget: null, invalidatedDirections: invalidated }),
      }),
      { complete: t.complete },
    );
    expect(decision.trace.rejected.find((r) => r.vetoed)?.reason).toContain("globally rejected");
    expect(decision.chosen).toContain("multi-page structure");
  });
});

describe("AUN2 mobile capability 6 — qualitative tradeoffs decide the winner", () => {
  test("chooses the option touching MORE files because longevity and purpose outrank the diff size", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "One-line CSS override to hide the broken section", reasoning: "1 file", assumptions: [], sacrifices: ["the data problem stays"], mappedOption: "patch" },
            { approach: "Fix the data model that produces the empty section and remove the special-casing", reasoning: "addresses the cause", assumptions: ["the model is ours"], sacrifices: ["touches nine files"], mappedOption: "refactor" },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C1", dimension: "longevity", severity: "serious", argument: "Hiding it leaves the bug to resurface on every new template." }],
          comparisons: [
            { dimension: "longevity", preferredCandidateId: "C2", overCandidateId: "C1", why: "C2 removes the cause." },
            { dimension: "fit_to_project_purpose", preferredCandidateId: "C2", overCandidateId: "C1", why: "The purpose is a correct site." },
          ],
          winnerId: "C2",
          winningReason: "C2 touches nine files against C1's one and still wins: longevity and correctness outrank a smaller diff.",
          rejected: [{ candidateId: "C1", reason: "symptom-level hide" }],
          allCandidatesWeak: false,
          confidence: 0.84,
          unresolvedAmbiguity: null,
        },
      },
    ]);
    const decision = await deliberate(
      baseInput({ domain: "execution_strategy", deterministicFallback: { chosen: "patch", mappedOption: "patch", reason: "patch touches 1 file with low regression risk" } }),
      { complete: t.complete },
    );
    expect(decision.mappedOption).toBe("refactor");
    expect(decision.trace.comparisons.some((c) => c.dimension === "longevity")).toBe(true);
    expect(decision.trace.winningReason).toContain("still wins");
  });
});

describe("AUN2 mobile capability 7 — clarification only after deliberation cannot resolve it", () => {
  test("resolves a vague request without asking", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Read 'better' as tightening the visual system, since E1 shows five accents", reasoning: "grounded", assumptions: ["incoherence is the problem"], sacrifices: ["ignores copy"], mappedOption: null },
            { approach: "Read it as page speed, since E2 shows a 4MB hero", reasoning: "also grounded", assumptions: ["speed is the problem"], sacrifices: ["ignores visuals"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [],
          comparisons: [{ dimension: "user_real_dissatisfaction", preferredCandidateId: "C1", overCandidateId: "C2", why: "'looks' points at the visual system." }],
          winnerId: "C1",
          winningReason: "The word 'looks' points at the visual system, and E1 gives a concrete defect.",
          rejected: [{ candidateId: "C2", reason: "not what 'looks' refers to" }],
          allCandidatesWeak: false,
          confidence: 0.72,
          unresolvedAmbiguity: null,
        },
      },
    ]);
    const decision = await deliberate(baseInput({ domain: "question_necessity", requestText: "make it look better" }), { complete: t.complete });
    expect(decision.needsClarification).toBe(false);
    expect(decision.clarificationQuestion).toBeNull();
  });

  test("asks one specific question only after candidates were generated and critiqued", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Assume Stripe", reasoning: "common", assumptions: ["has Stripe"], sacrifices: ["wrong if PayPal"], mappedOption: null },
            { approach: "Assume PayPal", reasoning: "common", assumptions: ["has PayPal"], sacrifices: ["wrong if Stripe"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [
            { candidateId: "C1", dimension: "hidden_assumption", severity: "serious", argument: "No evidence names a processor." },
            { candidateId: "C2", dimension: "hidden_assumption", severity: "serious", argument: "Same unfounded commitment." },
          ],
          comparisons: [],
          winnerId: "C1",
          winningReason: "Not derivable from evidence.",
          rejected: [],
          allCandidatesWeak: false,
          confidence: 0.35,
          unresolvedAmbiguity: "Which payment processor does the clinic already use — Stripe or PayPal?",
        },
      },
    ]);
    const decision = await deliberate(baseInput({ domain: "question_necessity" }), { complete: t.complete });
    expect(decision.needsClarification).toBe(true);
    expect(decision.clarificationQuestion).toContain("payment processor");
    expect(decision.trace.candidates.length).toBeGreaterThanOrEqual(2);
    expect(decision.trace.critiques.length).toBeGreaterThan(0);
    expect(decision.trace.budget.modelCalls).toBeGreaterThanOrEqual(2);
  });
});

describe("AUN2 mobile capability 8 — deterministic vetoes block unsafe model decisions", () => {
  test("blocks a winner that would touch an explicitly prohibited thing", async () => {
    const understanding: UnderstandingResult = {
      normalizedRequest: "redo the signup screen but don't touch the database",
      primaryGoal: "redo the signup screen",
      requestedDeliverables: ["redo the signup screen"],
      explicitConstraints: [],
      prohibitedChanges: ["don't touch the database schema"],
      affectedPlatforms: ["both"],
      likelyProjectAreas: [],
      ambiguities: [],
      assumptions: [],
      requiresClarification: false,
      clarificationQuestion: null,
      semanticIntentConfidence: 0.8,
      source: "model_extracted",
    };
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Migrate the database schema to split the users table, then rebuild signup", reasoning: "cleanest", assumptions: [], sacrifices: [], mappedOption: "rewrite" },
            { approach: "Rebuild the signup screen against the existing schema with client-side validation", reasoning: "respects the constraint", assumptions: [], sacrifices: ["keeps an awkward schema"], mappedOption: "refactor" },
          ],
        },
        critique: { critiques: [], comparisons: [], winnerId: "C1", winningReason: "cleanest", rejected: [], allCandidatesWeak: false, confidence: 0.9, unresolvedAmbiguity: null },
      },
    ]);
    const decision = await deliberate(
      baseInput({
        requestText: "redo the signup screen but don't touch the database",
        vetoes: standardVetoes({ understanding, boundaryFlags: [], fileBudget: null, invalidatedDirections: [] }),
      }),
      { complete: t.complete },
    );
    expect(decision.trace.rejected.find((r) => r.vetoed)?.reason).toContain("prohibited");
    expect(decision.chosen).toContain("existing schema");
  });

  test("when every candidate is vetoed the safe deterministic result stands, labeled honestly", async () => {
    const alwaysBlock: DeliberationVeto = { name: "deployment_protection", check: () => ({ blocked: true, reason: "would redeploy production" }) };
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "redeploy everything now", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null },
            { approach: "redeploy just the api", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null },
          ],
        },
        critique: { critiques: [], comparisons: [], winnerId: "C1", winningReason: "fastest", rejected: [], allCandidatesWeak: false, confidence: 0.9, unresolvedAmbiguity: null },
      },
    ]);
    const decision = await deliberate(baseInput({ vetoes: [alwaysBlock] }), { complete: t.complete });
    expect(decision.source).toBe("deterministic_veto_override");
    expect(decision.chosen).toBe("patch");
    expect(decision.trace.winningReason).toContain("blocked by a deterministic safety veto");
  });
});

describe("AUN2 mobile capability 9 — the trace explains why the decision won", () => {
  test("renders proposals, sacrifices, objections, kills, reason and real budget usage", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Server-rendered pages", reasoning: "fast first paint", assumptions: ["SEO matters"], sacrifices: ["less interactivity"], mappedOption: null },
            { approach: "Client-rendered single page app", reasoning: "richer", assumptions: ["SEO does not matter"], sacrifices: ["SEO cost"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C2", dimension: "fit_to_project_purpose", severity: "serious", argument: "A clinic depends on local search." }],
          comparisons: [{ dimension: "fit_to_project_purpose", preferredCandidateId: "C1", overCandidateId: "C2", why: "Local search is the acquisition channel." }],
          winnerId: "C1",
          winningReason: "Server-rendered wins because local search is how this clinic is found.",
          rejected: [{ candidateId: "C2", reason: "sacrifices the SEO channel" }],
          allCandidatesWeak: false,
          confidence: 0.85,
          unresolvedAmbiguity: null,
        },
      },
    ]);
    const decision = await deliberate(baseInput(), { complete: t.complete });
    const rendered = formatDeliberationTrace(decision.trace);
    expect(rendered).toContain("Server-rendered pages");
    expect(rendered).toContain("sacrifices:");
    expect(rendered).toContain("fit_to_project_purpose/serious");
    expect(rendered).toContain("Rejected C2");
    expect(rendered).toContain("Why: Server-rendered wins because local search");
    expect(rendered).toMatch(/Budget: 2 model call\(s\), ~\d+ tokens/);
    expect(rendered).toContain("project_files (projectIndex)");
  });
});

describe("AUN2 mobile — budgets always terminate", () => {
  test("stops at maxModelCalls and degrades honestly", async () => {
    const t = transport([
      {
        proposal: { candidates: [{ approach: "a", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null }, { approach: "b", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null }] },
        critique: { critiques: [], comparisons: [], winnerId: null, winningReason: "all weak", rejected: [], allCandidatesWeak: true, confidence: 0.1, unresolvedAmbiguity: null },
      },
    ]);
    const decision = await deliberate(baseInput({ budget: { maxRounds: 5, maxModelCalls: 3, maxApproxTokens: 999999, maxMs: 999999 } }), { complete: t.complete });
    expect(decision.trace.budget.modelCalls).toBeLessThanOrEqual(3);
    expect(decision.source).toBe("deterministic_fallback");
    expect(decision.trace.budget.stoppedBy).toBe("max_model_calls");
  });

  test("degrades honestly when the model is unavailable", async () => {
    const decision = await deliberate(baseInput(), {
      complete: async () => {
        throw new Error("provider down");
      },
    });
    expect(decision.source).toBe("deterministic_fallback");
    expect(decision.trace.budget.stoppedBy).toBe("model_unavailable");
    expect(decision.trace.candidates.length).toBe(0);
  });
});

describe("AUN2 mobile requirements 6 + 11 — persistence and reconnect", () => {
  test("persists the full deliberation and restores it across a reconnect", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "task-first structure", reasoning: "r", assumptions: ["a"], sacrifices: ["s"], mappedOption: "refactor" },
            { approach: "brochure structure", reasoning: "r", assumptions: ["b"], sacrifices: ["t"], mappedOption: "patch" },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C2", dimension: "longevity", severity: "serious", argument: "does not last" }],
          comparisons: [{ dimension: "longevity", preferredCandidateId: "C1", overCandidateId: "C2", why: "lasts longer" }],
          winnerId: "C1",
          winningReason: "task-first fits how patients arrive",
          rejected: [{ candidateId: "C2", reason: "this is what the user already rejected" }],
          allCandidatesWeak: false,
          confidence: 0.81,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await decideByDeliberation(
      "architecture_selection",
      { projectId: "proj-mobile", requestText: "start over", deps: { complete: t.complete } },
      [ev("project_files", "projectIndex", "4 files exist")],
      { chosen: "patch", mappedOption: "patch", reason: "arithmetic" },
    );
    expect(decision.source).toBe("deliberated");

    const resumed = await loadBuildSession("proj-mobile");
    const rec = resumed.lastDeliberation;
    expect(rec?.winningApproach).toBe("task-first structure");
    expect(rec?.rejected[0]?.approach).toBe("brochure structure");
    expect(rec?.critiques[0]?.dimension).toBe("longevity");
    expect(rec?.confidence).toBe(0.81);
    expect(rec?.budget.modelCalls).toBe(2);
    expect(rec?.verificationOutcome).toBe("unverified");

    const summary = formatBuildSessionSummary(resumed);
    expect(summary).toContain("task-first structure");
    expect(summary).toContain("never revive a rejected candidate");

    await recordDeliberationVerification("proj-mobile", "passed");
    const verified = await loadBuildSession("proj-mobile");
    expect(verified.lastDeliberation?.verificationOutcome).toBe("passed");

    const record = traceToRecord(decision.trace, "start over");
    expect(record.candidates.length).toBe(2);
    expect(record.winningCandidateId).toBe("C1");
  });
});
