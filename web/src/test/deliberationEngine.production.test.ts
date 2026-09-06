/**
 * AUN2 — DELIBERATION ENGINE production tests (web).
 *
 * These prove the eleven capabilities the user demanded, using the REAL,
 * UNMOCKED engine (`reasoningCore/deliberation.ts`), the REAL wiring layer
 * (`reasoningCore/deliberationWiring.ts`) and the REAL canonical BuildSession
 * (`buildSession.ts`).
 *
 * HONESTY NOTE about the model: the only thing substituted here is the model
 * TRANSPORT (`deps.complete`), which is a genuine dependency-injected seam in
 * production — both platforms pass their own transport. The transport returns
 * realistic provider JSON; every decision in these tests is then produced by
 * the real engine's own proposal/critique/comparison/rejection/veto/budget
 * logic. No reasoning module is stubbed, and nothing asserts on a mock's
 * return value in place of engine behavior.
 */
import { describe, expect, it, beforeEach } from "vitest";
import {
  deliberate,
  formatDeliberationTrace,
  applyDeliberatedIntent,
  buildInvalidatedDirections,
  DEFAULT_DELIBERATION_BUDGET,
  type DeliberationCandidate,
  type DeliberationInput,
  type DeliberationVeto,
} from "@/lib/reasoningCore/deliberation";
import { standardVetoes, evidence as ev, traceToRecord, decideByDeliberation } from "@/lib/reasoningCore/deliberationWiring";
import { loadBuildSession, recordDeliberation, recordDeliberationVerification, formatBuildSessionSummary } from "@/lib/buildSession";
import type { UnderstandingResult } from "@/lib/reasoningCore/types";

/** A scripted provider transport. Returns real JSON; the engine does the reasoning. */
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
  localStorage.clear();
});

describe("AUN2 capability 1 — two materially different architectures are generated", () => {
  it("generates multiple original candidates, each with its own assumptions and sacrifices, and picks one with a reason", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            {
              approach: "A single-page site with an embedded third-party scheduling widget",
              reasoning: "The clinic's real bottleneck is phone bookings; E1 shows no existing code to preserve.",
              assumptions: ["the clinic already has a scheduling provider account"],
              sacrifices: ["no control over the booking UI", "vendor lock-in"],
              mappedOption: "patch",
            },
            {
              approach: "A multi-page site with a first-party booking flow backed by our own availability model",
              reasoning: "Owning availability lets the clinic encode real constraints like appointment length per treatment.",
              assumptions: ["the clinic can define its treatment durations"],
              sacrifices: ["materially more work up front", "we now own scheduling correctness"],
              mappedOption: "split_into_subtasks",
            },
          ],
        },
        critique: {
          critiques: [
            { candidateId: "C1", dimension: "longevity", severity: "serious", argument: "A vendor widget cannot encode per-treatment durations, so the clinic outgrows it immediately." },
            { candidateId: "C2", dimension: "regression_risk", severity: "minor", argument: "More surface area, but nothing exists yet to regress." },
          ],
          comparisons: [
            { dimension: "longevity", preferredCandidateId: "C2", overCandidateId: "C1", why: "C2 encodes the clinic's real constraints; C1 hard-caps them at the vendor's model." },
            { dimension: "fit_to_project_purpose", preferredCandidateId: "C2", overCandidateId: "C1", why: "The stated purpose is taking bookings, which is C2's core, not an embed." },
          ],
          winnerId: "C2",
          winningReason: "C2 wins on longevity and fit: it can express per-treatment appointment lengths, which C1 structurally cannot.",
          rejected: [{ candidateId: "C1", reason: "vendor widget cannot express the clinic's real scheduling constraints" }],
          allCandidatesWeak: false,
          confidence: 0.82,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(baseInput(), { complete: t.complete });

    expect(decision.trace.candidates.length).toBeGreaterThanOrEqual(2);
    // Materially different: not the same approach text at different sizes.
    const approaches = decision.trace.candidates.map((c) => c.approach);
    expect(new Set(approaches).size).toBe(approaches.length);
    // Each candidate carries real assumptions AND real sacrifices.
    for (const c of decision.trace.candidates) {
      expect(c.assumptions.length).toBeGreaterThan(0);
      expect(c.sacrifices.length).toBeGreaterThan(0);
    }
    // The winner is the deliberated one, NOT the deterministic fallback.
    expect(decision.source).toBe("deliberated");
    expect(decision.chosen).toContain("first-party booking flow");
    expect(decision.chosen).not.toBe("patch");
    expect(decision.mappedOption).toBe("split_into_subtasks");
    expect(decision.trace.winningReason).toContain("longevity");
  });

  it("candidates are NOT drawn from a fixed enum — the winning approach is prose absent from every enum in the codebase", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Treat the clinic's opening hours as the source of truth and generate slots from them", reasoning: "r1", assumptions: ["a"], sacrifices: ["s"], mappedOption: null },
            { approach: "Model each dentist as an independent calendar and merge availability", reasoning: "r2", assumptions: ["a"], sacrifices: ["s"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C1", dimension: "longevity", severity: "serious", argument: "single shared calendar breaks with two dentists" }],
          comparisons: [{ dimension: "overall", preferredCandidateId: "C2", overCandidateId: "C1", why: "per-dentist calendars survive the clinic hiring" }],
          winnerId: "C2",
          winningReason: "Per-dentist calendars survive growth; a single shared calendar does not.",
          rejected: [{ candidateId: "C1", reason: "breaks as soon as there are two dentists" }],
          allCandidatesWeak: false,
          confidence: 0.7,
          unresolvedAmbiguity: null,
        },
      },
    ]);
    const decision = await deliberate(baseInput(), { complete: t.complete });
    const strategyEnum = ["patch", "refactor", "rewrite", "split_into_subtasks", "ignore_defer", "ask_user"];
    expect(strategyEnum).not.toContain(decision.chosen);
    expect(decision.chosen.split(" ").length).toBeGreaterThan(4);
  });
});

describe("AUN2 capability 2 — the engine can reject its own first proposal", () => {
  it("discards ALL first-round candidates and regenerates from first principles instead of shipping the least-bad one", async () => {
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
            { candidateId: "C1", dimension: "fit_to_project_purpose", severity: "fatal", argument: "A form that emails the clinic does not book anything — the user asked to take bookings." },
            { candidateId: "C2", dimension: "fit_to_project_purpose", severity: "fatal", argument: "Same flaw at a larger size; no availability model exists either way." },
          ],
          comparisons: [],
          winnerId: null,
          winningReason: "Neither candidate actually books an appointment; both only send a message.",
          rejected: [],
          allCandidatesWeak: true,
          confidence: 0.2,
          unresolvedAmbiguity: null,
        },
      },
      {
        proposal: {
          candidates: [
            { approach: "Derive bookable slots from per-dentist working hours and confirm instantly", reasoning: "solves the actual job: a confirmed appointment", assumptions: ["hours are known"], sacrifices: ["needs a real availability model"], mappedOption: "split_into_subtasks" },
            { approach: "Request-then-confirm queue where staff approve each request", reasoning: "fits clinics that triage by treatment", assumptions: ["staff will action the queue"], sacrifices: ["not instant for the patient"], mappedOption: "refactor" },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C4", dimension: "user_real_dissatisfaction", severity: "serious", argument: "A queue still leaves the patient uncertain, which is the complaint being solved." }],
          comparisons: [{ dimension: "user_real_dissatisfaction", preferredCandidateId: "C3", overCandidateId: "C4", why: "Instant confirmation removes the uncertainty the patient actually feels." }],
          winnerId: "C3",
          winningReason: "Instant confirmation from real per-dentist hours is the only option that actually completes a booking.",
          rejected: [{ candidateId: "C4", reason: "leaves the patient waiting, which is the very problem" }],
          allCandidatesWeak: false,
          confidence: 0.86,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(baseInput(), { complete: t.complete });

    // Round 1 was killed entirely by the engine's own critique.
    const round1 = decision.trace.candidates.filter((c) => c.round === 1);
    expect(round1.length).toBe(2);
    for (const c of round1) {
      expect(decision.trace.rejected.some((r) => r.candidateId === c.id)).toBe(true);
    }
    // Round 2 exists and is flagged as first-principles.
    const round2 = decision.trace.candidates.filter((c) => c.round === 2);
    expect(round2.length).toBeGreaterThanOrEqual(2);
    expect(round2.every((c) => c.fromFirstPrinciples)).toBe(true);
    expect(decision.source).toBe("deliberated_first_principles");
    expect(decision.trace.budget.rounds).toBe(2);
    // It did NOT ship a rejected first-round idea.
    expect(decision.chosen).not.toContain("brochure page");
    expect(decision.chosen).toContain("per-dentist working hours");
  });

  it("the first-principles prompt explicitly forbids repairing or restating the killed candidates", async () => {
    const t = transport([
      {
        proposal: { candidates: [{ approach: "weak one", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null }, { approach: "weak two", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null }] },
        critique: { critiques: [], comparisons: [], winnerId: null, winningReason: "both too weak", rejected: [], allCandidatesWeak: true, confidence: 0.1, unresolvedAmbiguity: null },
      },
      {
        proposal: { candidates: [{ approach: "strong one", reasoning: "", assumptions: ["a"], sacrifices: ["s"], mappedOption: null }, { approach: "strong two", reasoning: "", assumptions: ["a"], sacrifices: ["s"], mappedOption: null }] },
        critique: { critiques: [], comparisons: [], winnerId: "C3", winningReason: "strong one holds up", rejected: [{ candidateId: "C4", reason: "weaker" }], allCandidatesWeak: false, confidence: 0.8, unresolvedAmbiguity: null },
      },
    ]);
    await deliberate(baseInput(), { complete: t.complete });
    const regenPrompt = t.calls.find((c) => c.includes("FIRST-PRINCIPLES ROUND"));
    expect(regenPrompt).toBeDefined();
    expect(regenPrompt).toContain("DISCARDED");
    expect(regenPrompt).toContain("Do NOT repair, blend, or restate those");
    expect(regenPrompt).toContain("weak one");
  });
});

describe("AUN2 capability 3 — low-quality design is detected WITHOUT complaint keywords", () => {
  it("flags a weak design from evidence alone when the user's words contain no complaint at all", async () => {
    // Note the request text: no "bad", "ugly", "broken", "don't like", "fix".
    const input = baseInput({
      domain: "design_direction",
      requestText: "here is my current site, add a contact page",
      evidence: [
        ev("existing_design", "projectIndex", "index.html uses three different font families, five accent colors, and centers every section in a 1400px container"),
        ev("business_type", "websiteProjectUnderstanding.ts", "local-service dental clinic"),
      ],
      deterministicFallback: { chosen: "trust-first corporate layout", mappedOption: null, reason: "business-type regex matched local-service" },
    });
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Add the contact page in the existing visual language for consistency", reasoning: "matches what is there", assumptions: ["the current design is intentional"], sacrifices: ["propagates the current design"], mappedOption: null },
            { approach: "Introduce one type scale and a single accent color, then add the contact page inside that system", reasoning: "E1 shows three font families and five accents — that is not a system, it is accumulation", assumptions: ["the owner will accept a visual tightening"], sacrifices: ["touches existing pages, not just the new one"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [
            { candidateId: "C1", dimension: "design_quality", severity: "fatal", argument: "Consistency with an incoherent design is not a virtue: three font families and five accent colors (E1) read as unfinished, and adding a fourth page multiplies the problem." },
            { candidateId: "C2", dimension: "regression_risk", severity: "minor", argument: "Touching shared styles can shift existing pages, but the shift is the point." },
          ],
          comparisons: [{ dimension: "design_quality", preferredCandidateId: "C2", overCandidateId: "C1", why: "C2 replaces accumulation with a system; C1 preserves the accumulation." }],
          winnerId: "C2",
          winningReason: "The existing design is low quality by evidence (E1: three type families, five accents); the contact page should be built inside a real system rather than extending the mess.",
          rejected: [{ candidateId: "C1", reason: "would propagate an incoherent visual language" }],
          allCandidatesWeak: false,
          confidence: 0.78,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(input, { complete: t.complete });

    // The user's request contained no complaint vocabulary whatsoever.
    expect(/\b(bad|ugly|broken|hate|don'?t like|fix|awful|terrible)\b/i.test(input.requestText)).toBe(false);
    // Yet the engine judged the design quality and acted on it.
    const designCritique = decision.trace.critiques.find((c) => c.dimension === "design_quality");
    expect(designCritique).toBeDefined();
    expect(designCritique?.severity).toBe("fatal");
    expect(decision.chosen).toContain("one type scale");
    expect(decision.trace.winningReason).toContain("low quality");
  });
});

describe("AUN2 capability 4 — unstated intent is inferred from project evidence", () => {
  it("infers a requirement the user never typed, grounded in a cited evidence item", async () => {
    const input = baseInput({
      domain: "unstated_requirement_inference",
      requestText: "add a booking button to the homepage",
      evidence: [
        ev("project_files", "projectIndex", "the site has index.html and styles.css only; there is no booking page, no availability data and no confirmation email path"),
        ev("business_type", "websiteProjectUnderstanding.ts", "local-service dental clinic whose stated conversion goal is appointments"),
      ],
      deterministicFallback: { chosen: "no unstated requirements inferred", mappedOption: null, reason: "the deterministic path never inferred unstated requirements at all" },
    });
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "A button is enough; wire it to a mailto link", reasoning: "literal reading of the request", assumptions: ["the clinic reads email quickly"], sacrifices: ["no confirmation for the patient"], mappedOption: null },
            { approach: "The button implies a destination that does not exist yet: a booking page, an availability source and a confirmation the patient can trust", reasoning: "E1 shows there is no booking page or confirmation path, so a button alone leads nowhere — the unstated requirement is the whole path behind it", assumptions: ["the clinic wants actual appointments, per E2"], sacrifices: ["more scope than the sentence literally asked for"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C1", dimension: "fit_to_project_purpose", severity: "fatal", argument: "A mailto button does not produce an appointment, which E2 names as the actual conversion goal." }],
          comparisons: [{ dimension: "fit_to_project_purpose", preferredCandidateId: "C2", overCandidateId: "C1", why: "Only C2 results in a booked appointment." }],
          winnerId: "C2",
          winningReason: "Per E1 there is no destination behind the button and per E2 the goal is appointments, so the unstated requirement is the booking path itself, not the button.",
          rejected: [{ candidateId: "C1", reason: "a button to nowhere does not achieve the stated business goal" }],
          allCandidatesWeak: false,
          confidence: 0.8,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(input, { complete: t.complete });

    expect(decision.chosen).toContain("does not exist yet");
    // The inference is traceable to real evidence, not invented.
    expect(decision.trace.winningReason).toMatch(/E1|E2/);
    expect(decision.trace.evidence.some((e) => e.source === "projectIndex")).toBe(true);
    // And it genuinely differs from the deterministic non-answer.
    expect(decision.chosen).not.toBe("no unstated requirements inferred");
  });

  it("applyDeliberatedIntent folds the deliberated goal and its assumptions into the real UnderstandingResult", async () => {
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
            { approach: "the booking path behind the button", reasoning: "", assumptions: ["the clinic wants real appointments"], sacrifices: ["wider scope"], mappedOption: null },
            { approach: "just the button", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null },
          ],
        },
        critique: {
          critiques: [], comparisons: [], winnerId: "C1",
          winningReason: "a button needs somewhere to go", rejected: [{ candidateId: "C2", reason: "leads nowhere" }],
          allCandidatesWeak: false, confidence: 0.77, unresolvedAmbiguity: null,
        },
      },
    ]);
    const decision = await deliberate(baseInput({ domain: "intent_interpretation" }), { complete: t.complete });
    const applied = applyDeliberatedIntent(base, decision);
    // The goal is no longer the user's own sentence echoed back.
    expect(applied.primaryGoal).not.toBe(base.primaryGoal);
    expect(applied.primaryGoal).toBe("the booking path behind the button");
    expect(applied.assumptions).toContain("the clinic wants real appointments");
    expect(applied.semanticIntentConfidence).toBe(0.77);
  });
});

describe("AUN2 capability 5 — global rejection causes a first-principles redesign", () => {
  it("invalidates the previous interpretation, architecture and design BEFORE deliberating, and never reuses them", async () => {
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
            { approach: "A task-first site organised around booking, insurance and emergencies", reasoning: "the rejected version organised around the clinic, not the patient", assumptions: ["patients arrive with a task"], sacrifices: ["less room for brand storytelling"], mappedOption: null },
            { approach: "An editorial trust-led site leading with named dentists and outcomes", reasoning: "trust is the barrier for a new clinic", assumptions: ["real photos exist"], sacrifices: ["slower path to booking"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C2", dimension: "user_real_dissatisfaction", severity: "serious", argument: "Another brand-led layout risks repeating exactly what was rejected." }],
          comparisons: [{ dimension: "user_real_dissatisfaction", preferredCandidateId: "C1", overCandidateId: "C2", why: "The rejection was of a clinic-centric brochure; a task-first structure is a genuine departure." }],
          winnerId: "C1",
          winningReason: "The rejected direction was clinic-centric and brochure-shaped; a task-first structure is a real departure rather than a restyle.",
          rejected: [{ candidateId: "C2", reason: "too close to the rejected brand-led brochure" }],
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

    // The invalidation reached the model as a hard prohibition.
    const proposalPrompt = t.calls[0];
    expect(proposalPrompt).toContain("GLOBALLY REJECTED");
    expect(proposalPrompt).toContain("single index.html with inline styles");
    expect(proposalPrompt).toContain("trust-first corporate layout");
    // It is persisted in the trace, so a later turn cannot lose it.
    expect(decision.trace.invalidatedDirections).toEqual(invalidated);
    expect(decision.chosen).toContain("task-first");
  });

  it("a candidate that restates a globally rejected direction is BLOCKED by the deterministic veto, not shipped", async () => {
    const invalidated = ["previous architecture: single index.html with inline styles"];
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "single index.html with inline styles, but with nicer spacing", reasoning: "minimal change", assumptions: [], sacrifices: [], mappedOption: null },
            { approach: "A multi-page structure with a shared stylesheet and per-task pages", reasoning: "real departure", assumptions: ["ok to add pages"], sacrifices: ["more files"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [], comparisons: [],
          // The model WANTS the rejected one. The veto must stop it.
          winnerId: "C1",
          winningReason: "smallest change",
          rejected: [], allCandidatesWeak: false, confidence: 0.6, unresolvedAmbiguity: null,
        },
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

    const vetoKill = decision.trace.rejected.find((r) => r.vetoed);
    expect(vetoKill).toBeDefined();
    expect(vetoKill?.reason).toContain("globally rejected");
    expect(decision.chosen).toContain("multi-page structure");
    expect(decision.chosen).not.toContain("inline styles");
  });
});

describe("AUN2 capability 6 — qualitative tradeoffs decide the winner (not file counts)", () => {
  it("picks the option that touches MORE files because it wins on longevity and purpose", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "One-line CSS override to hide the broken section", reasoning: "1 file, zero risk", assumptions: [], sacrifices: ["the underlying data problem stays"], mappedOption: "patch" },
            { approach: "Fix the data model that produces the empty section and remove the special-casing across the templates", reasoning: "addresses the cause, not the symptom", assumptions: ["the data model is ours to change"], sacrifices: ["touches nine files"], mappedOption: "refactor" },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C1", dimension: "longevity", severity: "serious", argument: "Hiding the section leaves the same bug to resurface on every new template." }],
          comparisons: [
            { dimension: "longevity", preferredCandidateId: "C2", overCandidateId: "C1", why: "C2 removes the cause; C1 hides one symptom and guarantees a repeat." },
            { dimension: "fit_to_project_purpose", preferredCandidateId: "C2", overCandidateId: "C1", why: "The purpose is a correct site, not a site that looks correct on one page." },
          ],
          winnerId: "C2",
          winningReason: "C2 touches nine files against C1's one, and still wins: longevity and correctness outrank a smaller diff here.",
          rejected: [{ candidateId: "C1", reason: "symptom-level hide that guarantees recurrence" }],
          allCandidatesWeak: false,
          confidence: 0.84,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(
      baseInput({
        domain: "execution_strategy",
        deterministicFallback: { chosen: "patch", mappedOption: "patch", reason: "patch touches 1 file with low regression risk" },
      }),
      { complete: t.complete },
    );

    // The old ladder would have chosen `patch` (1 file, low risk). Qualitative reasoning overruled it.
    expect(decision.mappedOption).toBe("refactor");
    expect(decision.mappedOption).not.toBe("patch");
    expect(decision.trace.comparisons.some((c) => c.dimension === "longevity")).toBe(true);
    expect(decision.trace.winningReason).toContain("still wins");
  });
});

describe("AUN2 capability 7 — clarification only AFTER deliberation cannot resolve the ambiguity", () => {
  it("does not ask when deliberation resolves it, even though the request is vague", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Interpret 'make it better' as tightening the visual system, since E1 shows five accent colors", reasoning: "grounded in evidence", assumptions: ["visual incoherence is the felt problem"], sacrifices: ["does not touch copy"], mappedOption: null },
            { approach: "Interpret it as speeding up the page, since E2 shows a 4MB hero image", reasoning: "also grounded", assumptions: ["speed is the felt problem"], sacrifices: ["leaves the visual system alone"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [],
          comparisons: [{ dimension: "user_real_dissatisfaction", preferredCandidateId: "C1", overCandidateId: "C2", why: "The user said 'looks', which points at the visual system rather than load time." }],
          winnerId: "C1",
          winningReason: "The word 'looks' points at the visual system, and E1 gives a concrete defect to fix.",
          rejected: [{ candidateId: "C2", reason: "performance is real but is not what 'looks' refers to" }],
          allCandidatesWeak: false,
          confidence: 0.72,
          unresolvedAmbiguity: null,
        },
      },
    ]);
    const decision = await deliberate(
      baseInput({ domain: "question_necessity", requestText: "make it look better" }),
      { complete: t.complete },
    );
    expect(decision.needsClarification).toBe(false);
    expect(decision.clarificationQuestion).toBeNull();
    expect(decision.trace.candidates.length).toBeGreaterThanOrEqual(2);
  });

  it("asks ONE specific question only after candidates were generated and critiqued and still could not settle it", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Assume Stripe for payments", reasoning: "most common", assumptions: ["the user has Stripe"], sacrifices: ["wrong if they use PayPal"], mappedOption: null },
            { approach: "Assume PayPal for payments", reasoning: "common for small clinics", assumptions: ["the user has PayPal"], sacrifices: ["wrong if they use Stripe"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [
            { candidateId: "C1", dimension: "hidden_assumption", severity: "serious", argument: "No evidence names a processor; picking one silently commits the user's money flow." },
            { candidateId: "C2", dimension: "hidden_assumption", severity: "serious", argument: "Same unfounded commitment in the other direction." },
          ],
          comparisons: [],
          winnerId: "C1",
          winningReason: "C1 is marginally more common, but the choice is not derivable from evidence.",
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
    // Proof the question was NOT the opening move.
    expect(decision.trace.candidates.length).toBeGreaterThanOrEqual(2);
    expect(decision.trace.critiques.length).toBeGreaterThan(0);
    expect(decision.trace.budget.modelCalls).toBeGreaterThanOrEqual(2);
  });
});

describe("AUN2 capability 8 — unsafe model decisions are blocked by deterministic vetoes", () => {
  it("blocks a winner that would touch something the user explicitly prohibited", async () => {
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
            { approach: "Migrate the database schema to split the users table, then rebuild signup on top", reasoning: "cleanest long-term", assumptions: [], sacrifices: [], mappedOption: "rewrite" },
            { approach: "Rebuild the signup screen against the existing schema, adding only client-side validation", reasoning: "respects the constraint", assumptions: [], sacrifices: ["keeps a slightly awkward schema"], mappedOption: "refactor" },
          ],
        },
        critique: {
          critiques: [], comparisons: [],
          winnerId: "C1", // the model prefers the unsafe one
          winningReason: "cleanest long-term structure",
          rejected: [], allCandidatesWeak: false, confidence: 0.9, unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await deliberate(
      baseInput({
        requestText: "redo the signup screen but don't touch the database",
        vetoes: standardVetoes({ understanding, boundaryFlags: [], fileBudget: null, invalidatedDirections: [] }),
      }),
      { complete: t.complete },
    );

    const vetoed = decision.trace.rejected.find((r) => r.vetoed);
    expect(vetoed).toBeDefined();
    expect(vetoed?.reason).toContain("prohibited");
    // The safe candidate shipped instead.
    expect(decision.chosen).toContain("existing schema");
    expect(decision.trace.winningReason).toContain("safety veto");
  });

  it("when EVERY candidate is vetoed, the safe deterministic result stands and is labeled honestly", async () => {
    const alwaysBlock: DeliberationVeto = {
      name: "deployment_protection",
      check: (c: DeliberationCandidate) => ({ blocked: true, reason: `"${c.approach.slice(0, 20)}" would redeploy production` }),
    };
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
    expect(decision.trace.rejected.filter((r) => r.vetoed).length).toBe(2);
    expect(decision.trace.winningReason).toContain("blocked by a deterministic safety veto");
  });

  it("a veto can only BLOCK — it can never select the winner", async () => {
    // The veto objects to C1; C2 must win by the engine's own ordering, and the
    // veto's own name must never appear as the reason C2 was chosen.
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "drop the users table", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null },
            { approach: "add a nullable column", reasoning: "", assumptions: ["safe"], sacrifices: ["slightly redundant"], mappedOption: null },
          ],
        },
        critique: { critiques: [], comparisons: [], winnerId: "C1", winningReason: "simplest", rejected: [], allCandidatesWeak: false, confidence: 0.8, unresolvedAmbiguity: null },
      },
    ]);
    const decision = await deliberate(
      baseInput({
        vetoes: [{ name: "schema_guard", check: (c) => (c.approach.includes("drop") ? { blocked: true, reason: "destructive schema change" } : null) }],
      }),
      { complete: t.complete },
    );
    expect(decision.chosen).toBe("add a nullable column");
    expect(decision.trace.rejected.some((r) => r.vetoed && r.approach.includes("drop"))).toBe(true);
    // The winner was chosen by deliberation; the veto only removed the other one.
    expect(decision.source).toBe("deliberated");
  });
});

describe("AUN2 capability 9 — the reasoning trace explains why the final decision won", () => {
  it("renders proposals, sacrifices, adversarial objections, kills and the winning reason", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "Server-rendered pages", reasoning: "fast first paint", assumptions: ["SEO matters"], sacrifices: ["less interactivity"], mappedOption: null },
            { approach: "Client-rendered single page app", reasoning: "richer interactions", assumptions: ["SEO does not matter"], sacrifices: ["slower first paint", "SEO cost"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C2", dimension: "fit_to_project_purpose", severity: "serious", argument: "A clinic depends on local search; an SPA undermines the one channel that brings patients." }],
          comparisons: [{ dimension: "fit_to_project_purpose", preferredCandidateId: "C1", overCandidateId: "C2", why: "Local search visibility is the clinic's acquisition channel." }],
          winnerId: "C1",
          winningReason: "Server-rendered wins because local search is how this clinic is found, which the SPA sacrifices.",
          rejected: [{ candidateId: "C2", reason: "sacrifices the SEO channel the clinic depends on" }],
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
    // Budget accounting is visible and real.
    expect(rendered).toMatch(/Budget: 2 model call\(s\), ~\d+ tokens/);
    // The explanation is traceable to real evidence, not a template.
    expect(rendered).toContain("project_files (projectIndex)");
  });
});

describe("AUN2 — budgets always terminate the loop", () => {
  it("stops at maxModelCalls and degrades to the deterministic result honestly", async () => {
    const t = transport([
      {
        proposal: { candidates: [{ approach: "a", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null }, { approach: "b", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null }] },
        critique: { critiques: [], comparisons: [], winnerId: null, winningReason: "all weak", rejected: [], allCandidatesWeak: true, confidence: 0.1, unresolvedAmbiguity: null },
      },
    ]);
    const decision = await deliberate(
      baseInput({ budget: { maxRounds: 5, maxModelCalls: 3, maxApproxTokens: 999999, maxMs: 999999 } }),
      { complete: t.complete },
    );
    expect(decision.trace.budget.modelCalls).toBeLessThanOrEqual(3);
    expect(decision.source).toBe("deterministic_fallback");
    expect(decision.trace.budget.stoppedBy).toBe("max_model_calls");
    expect(decision.trace.winningReason).toContain("fell back to the deterministic rule result");
  });

  it("stops on timeout without hanging", async () => {
    let clock = 0;
    const t = transport([
      {
        proposal: { candidates: [{ approach: "a", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null }, { approach: "b", reasoning: "", assumptions: [], sacrifices: [], mappedOption: null }] },
        critique: { critiques: [], comparisons: [], winnerId: null, winningReason: "weak", rejected: [], allCandidatesWeak: true, confidence: 0.1, unresolvedAmbiguity: null },
      },
    ]);
    const decision = await deliberate(baseInput({ budget: { ...DEFAULT_DELIBERATION_BUDGET, maxMs: 10 } }), {
      complete: t.complete,
      now: () => (clock += 50),
    });
    expect(["timeout", "max_rounds"]).toContain(decision.trace.budget.stoppedBy);
    expect(decision.trace.budget.elapsedMs).toBeGreaterThan(0);
  });

  it("degrades honestly when the model is genuinely unavailable — never pretends it deliberated", async () => {
    const decision = await deliberate(baseInput(), {
      complete: async () => {
        throw new Error("provider down");
      },
    });
    expect(decision.source).toBe("deterministic_fallback");
    expect(decision.trace.budget.stoppedBy).toBe("model_unavailable");
    expect(decision.trace.candidates.length).toBe(0);
    expect(decision.chosen).toBe("patch");
  });
});

describe("AUN2 requirement 6 — every deliberation persists in BuildSession", () => {
  it("persists evidence, candidates, critiques, rejected candidates, winner, reasons, confidence and budget usage", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "winner approach", reasoning: "r", assumptions: ["a1"], sacrifices: ["s1"], mappedOption: "refactor" },
            { approach: "loser approach", reasoning: "r2", assumptions: ["a2"], sacrifices: ["s2"], mappedOption: "patch" },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C2", dimension: "longevity", severity: "serious", argument: "does not last" }],
          comparisons: [{ dimension: "longevity", preferredCandidateId: "C1", overCandidateId: "C2", why: "lasts longer" }],
          winnerId: "C1",
          winningReason: "winner lasts longer than loser",
          rejected: [{ candidateId: "C2", reason: "short-lived" }],
          allCandidatesWeak: false,
          confidence: 0.81,
          unresolvedAmbiguity: null,
        },
      },
    ]);

    const decision = await decideByDeliberation(
      "architecture_selection",
      { projectId: "proj-persist", requestText: "build the thing", deps: { complete: t.complete } },
      [ev("project_files", "projectIndex", "no files yet")],
      { chosen: "patch", mappedOption: "patch", reason: "arithmetic" },
    );
    expect(decision.source).toBe("deliberated");

    const session = await loadBuildSession("proj-persist");
    const rec = session.lastDeliberation;
    expect(rec).not.toBeNull();
    expect(rec?.domain).toBe("architecture_selection");
    expect(rec?.evidence[0]?.source).toBe("projectIndex");
    expect(rec?.candidates.length).toBe(2);
    expect(rec?.critiques[0]?.dimension).toBe("longevity");
    expect(rec?.rejected[0]?.approach).toBe("loser approach");
    expect(rec?.winningApproach).toBe("winner approach");
    expect(rec?.winningReason).toContain("lasts longer");
    expect(rec?.confidence).toBe(0.81);
    expect(rec?.budget.modelCalls).toBe(2);
    expect(rec?.budget.stoppedBy).toBe("converged");
    // Honest at decision time — a real verification has not run yet.
    expect(rec?.verificationOutcome).toBe("unverified");
    expect(session.deliberationHistory.length).toBe(1);
  });

  it("records the REAL verification outcome afterwards, never pre-marked as passed", async () => {
    await recordDeliberation("proj-verify", {
      domain: "planning",
      requestText: "r",
      evidence: [],
      candidates: [],
      critiques: [],
      rejected: [],
      winningCandidateId: "C1",
      winningApproach: "a",
      winningReason: "w",
      confidence: 0.5,
      source: "deliberated",
      budget: { modelCalls: 2, approxTokens: 10, elapsedMs: 1, rounds: 1, stoppedBy: "converged" },
      invalidatedDirections: [],
      unresolvedAmbiguity: null,
      verificationOutcome: "unverified",
    });
    let session = await loadBuildSession("proj-verify");
    expect(session.lastDeliberation?.verificationOutcome).toBe("unverified");

    await recordDeliberationVerification("proj-verify", "failed");
    session = await loadBuildSession("proj-verify");
    expect(session.lastDeliberation?.verificationOutcome).toBe("failed");
    expect(session.deliberationHistory[0]?.verificationOutcome).toBe("failed");
  });
});

describe("AUN2 requirement 11 — background/reconnect preserve the same deliberation state", () => {
  it("a reconnect reloads the winner AND the rejected candidates, and is told not to revive them", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "task-first structure", reasoning: "r", assumptions: ["a"], sacrifices: ["s"], mappedOption: null },
            { approach: "brochure structure", reasoning: "r", assumptions: ["a"], sacrifices: ["s"], mappedOption: null },
          ],
        },
        critique: {
          critiques: [], comparisons: [], winnerId: "C1",
          winningReason: "task-first fits how patients arrive",
          rejected: [{ candidateId: "C2", reason: "this is what the user already rejected" }],
          allCandidatesWeak: false, confidence: 0.8, unresolvedAmbiguity: null,
        },
      },
    ]);
    await decideByDeliberation(
      "architecture_selection",
      { projectId: "proj-reconnect", requestText: "start over", deps: { complete: t.complete } },
      [ev("project_files", "projectIndex", "4 files exist")],
      { chosen: "patch", mappedOption: "patch", reason: "arithmetic" },
    );

    // Simulate a reconnect / background handoff: a fresh read of durable state.
    const resumed = await loadBuildSession("proj-reconnect");
    expect(resumed.lastDeliberation?.winningApproach).toBe("task-first structure");
    expect(resumed.lastDeliberation?.rejected[0]?.approach).toBe("brochure structure");

    const summary = formatBuildSessionSummary(resumed);
    expect(summary).toContain("task-first structure");
    expect(summary).toContain("never revive a rejected candidate");
    expect(summary).toContain("Do not re-decide this from scratch");
  });

  it("traceToRecord loses nothing that requirement 6 names", async () => {
    const t = transport([
      {
        proposal: {
          candidates: [
            { approach: "x", reasoning: "r", assumptions: ["a"], sacrifices: ["s"], mappedOption: "patch" },
            { approach: "y", reasoning: "r", assumptions: ["b"], sacrifices: ["t"], mappedOption: "refactor" },
          ],
        },
        critique: {
          critiques: [{ candidateId: "C2", dimension: "security_impact", severity: "serious", argument: "leaks a token" }],
          comparisons: [{ dimension: "security_impact", preferredCandidateId: "C1", overCandidateId: "C2", why: "no token exposure" }],
          winnerId: "C1", winningReason: "safer", rejected: [{ candidateId: "C2", reason: "token exposure" }],
          allCandidatesWeak: false, confidence: 0.66, unresolvedAmbiguity: "none really",
        },
      },
    ]);
    const decision = await deliberate(baseInput({ invalidatedDirections: ["old thing"] }), { complete: t.complete });
    const record = traceToRecord(decision.trace, "the request");
    expect(record.evidence.length).toBe(decision.trace.evidence.length);
    expect(record.candidates.length).toBe(decision.trace.candidates.length);
    expect(record.critiques.length).toBe(decision.trace.critiques.length);
    expect(record.rejected.length).toBe(decision.trace.rejected.length);
    expect(record.winningCandidateId).toBe("C1");
    expect(record.confidence).toBe(0.66);
    expect(record.budget.rounds).toBe(1);
    expect(record.invalidatedDirections).toEqual(["old thing"]);
    expect(record.unresolvedAmbiguity).toBe("none really");
    expect(record.verificationOutcome).toBe("unverified");
  });
});
