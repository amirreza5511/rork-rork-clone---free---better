/**
 * Pins the remote self-update contract between the browser and the companion
 * (v6 /update endpoint) — web/src/lib/server.ts pure decision rules.
 *
 * Why these rules matter:
 *  - the source gate mirrors the companion's own /update validation, so the
 *    browser never pushes an error page / truncated download over a live server
 *  - a 404 from /update means the RUNNING companion predates v6 — remote update
 *    is architecturally impossible there and the message must say so honestly
 *  - only a LATER startedAt proves the restart — no measurement, no claim
 */
import { describe, expect, it } from "vitest";
import { looksLikeCompanionSource, restartVerdict, updatePushOutcome } from "@/lib/server";

const MARKER = "AUN Deep Mind — server companion";

describe("companion v6 remote update — source gate (mirror of /update validation)", () => {
  it("accepts a real companion source (marker + realistic size)", () => {
    const src = `/** ${MARKER} */\n` + "x".repeat(6000);
    expect(looksLikeCompanionSource(src)).toBe(true);
  });

  it("rejects a short file even when it carries the marker (truncated download)", () => {
    expect(looksLikeCompanionSource(`/** ${MARKER} */`)).toBe(false);
  });

  it("rejects a large file without the marker (error page / wrong file)", () => {
    expect(looksLikeCompanionSource("<html>404 not found</html>" + "x".repeat(9000))).toBe(false);
  });

  it("rejects empty source", () => {
    expect(looksLikeCompanionSource("")).toBe(false);
  });
});

describe("companion v6 remote update — push outcome mapping", () => {
  it("200 → restarting (the companion wrote the file and is restarting)", () => {
    expect(updatePushOutcome(200)).toBe("restarting");
  });

  it("404 → server-too-old (v3–v5 has no /update endpoint — the honest hard wall)", () => {
    expect(updatePushOutcome(404)).toBe("server-too-old");
  });

  it("401 → bad-token", () => {
    expect(updatePushOutcome(401)).toBe("bad-token");
  });

  it("400 → refused (companion's own validation rejected the source)", () => {
    expect(updatePushOutcome(400)).toBe("refused");
  });

  it("anything else → failed (500, 502, 0…)", () => {
    expect(updatePushOutcome(500)).toBe("failed");
    expect(updatePushOutcome(502)).toBe("failed");
    expect(updatePushOutcome(0)).toBe("failed");
  });
});

describe("companion v6 remote update — restart proof (no measurement = no claim)", () => {
  it("later startedAt proves the restart", () => {
    expect(restartVerdict(1000, 2000)).toBe("updated");
  });

  it("same startedAt = same process — NOT restarted, never claimed as success", () => {
    expect(restartVerdict(1000, 1000)).toBe("not-restarted");
  });

  it("earlier startedAt (clock weirdness) is NOT proof", () => {
    expect(restartVerdict(2000, 1000)).toBe("not-restarted");
  });

  it("no health after the push → unconfirmed, never success", () => {
    expect(restartVerdict(1000, undefined)).toBe("unconfirmed");
  });

  it("v3 before-health without startedAt can never PROVE a restart → unconfirmed", () => {
    expect(restartVerdict(undefined, 2000)).toBe("unconfirmed");
  });
});
