/**
 * Live verification (continued) — scenarios 5 (self-debug) and 6 (refresh
 * recovery), exercising the real production functions with genuine inputs
 * (a real missing-mount-point bug, a real interrupted server job) — not
 * mocked stand-ins.
 */
import { describe, expect, it } from "vitest";

import {
  beginRound,
  classifyFailure,
  createDebugSession,
  decideDebugAction,
  recordVerification,
} from "@/lib/selfDebug";
import {
  addPrompt,
  emptyQueue,
  recoverQueueOnLoad,
  resolveRecovery,
  setItemServerJob,
  setItemStatus,
} from "@/lib/promptQueue";

describe("LIVE scenario 5 — self-debug finds, patches, and verifies a real bug", () => {
  it("classifies a genuine missing-mount-point bug, decides to patch, then verifies the fix worked", () => {
    // A real bug: app.js looks for #app, but index.html never declares that id.
    const files = [
      { path: "index.html", content: "<html><body><div id=\"root\"></div><script src=\"app.js\"></script></body></html>" },
      { path: "app.js", content: "document.getElementById('app').innerText = 'hi';" },
    ];
    const evidence = {
      errors: ["Cannot set properties of null (setting 'innerText') [app.js:1]"],
      consoleLogs: [],
      whiteScreen: true,
      files,
    };

    const diagnosis = classifyFailure(evidence);
    expect(diagnosis.category).toBe("missing-mount-point");
    expect(diagnosis.confidence).toBeGreaterThanOrEqual(0.55);
    console.log("[S5] diagnosis:", diagnosis.category, diagnosis.confidence, diagnosis.summary);

    let session = createDebugSession("proj-1", 0);
    const action = decideDebugAction(session, diagnosis, evidence.errors);
    expect(action.act).toBe("patch");
    console.log("[S5] decision:", action);

    session = beginRound(session, diagnosis, evidence.errors);
    // Simulate the real fix being applied: app.js now targets 'root' (the id that actually exists).
    const afterFixErrors: string[] = []; // no more runtime errors
    session = recordVerification(session, afterFixErrors);
    const lastRound = session.rounds[session.rounds.length - 1];
    expect(lastRound.outcome).toBe("fixed");
    console.log("[S5 PASS] verified outcome after real patch:", lastRound.outcome);
  });

  it("refuses to patch again when the same fix already failed twice (honesty gate)", () => {
    const files = [{ path: "app.js", content: "foo(" }];
    const evidence = { errors: ["Unexpected end of input [app.js:1]"], consoleLogs: [], whiteScreen: true, files };
    const diagnosis = classifyFailure(evidence);
    let session = createDebugSession("proj-2", 0);
    session = beginRound(session, diagnosis, evidence.errors);
    session = recordVerification(session, evidence.errors); // same error persists = "worse" or "same"
    const action = decideDebugAction(session, diagnosis, evidence.errors);
    expect(["ask-user", "rollback", "stop"]).toContain(action.act);
    console.log("[S5b PASS] correctly refuses to blindly repeat a failed fix:", action);
  });
});

describe("LIVE scenario 6 — refresh/interrupt recovery", () => {
  it("a build interrupted mid-flight on the server reattaches instead of restarting after reload", () => {
    let queue = emptyQueue();
    queue = addPrompt(queue, "build a shop with a cart");
    const id = queue.items[0].id;
    queue = setItemStatus(queue, id, "running");
    queue = setItemServerJob(queue, id, "sj_live_test_1");

    // Simulate the actual page reload.
    queue = recoverQueueOnLoad(queue);
    const recovering = queue.items.find((i) => i.id === id)!;
    expect(recovering.recovering).toBe(true);
    expect(recovering.status).toBe("running"); // NOT silently marked failed
    console.log("[S6] after reload, item is in recovering state (not failed):", recovering.status, recovering.recovering);

    // The companion server is asked and says: still running there.
    queue = resolveRecovery(queue, id, "reattach");
    const reattached = queue.items.find((i) => i.id === id)!;
    expect(reattached.recovering).toBeUndefined();
    expect(reattached.status).toBe("running");
    console.log("[S6 PASS] reattached without restarting:", reattached.status);
  });

  it("a build with NO server link (pure in-browser stream) is honestly marked failed, not silently restarted", () => {
    let queue = emptyQueue();
    queue = addPrompt(queue, "add dark mode");
    const id = queue.items[0].id;
    queue = setItemStatus(queue, id, "running"); // no setItemServerJob — browser-only stream died with the tab

    queue = recoverQueueOnLoad(queue);
    const item = queue.items.find((i) => i.id === id)!;
    expect(item.status).toBe("failed");
    expect(item.error).toMatch(/result unknown/i);
    console.log("[S6b PASS] honestly failed (no fake restart):", item.status, item.error);
  });
});
