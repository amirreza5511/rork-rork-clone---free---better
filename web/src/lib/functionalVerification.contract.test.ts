import { describe, test, expect } from "vitest";
import { verifyFileFunctionality, formatFunctionalReport } from "@/lib/functionalVerification";

describe("Critical Reliability Sprint — Priority 2 — functionalVerification (web)", () => {
  test("flags an empty onClick handler as broken", () => {
    const report = verifyFileFunctionality("src/x.tsx", `<button onClick={() => {}} />`, ["src/x.tsx"]);
    expect(report.findings.some((f) => f.severity === "error")).toBe(true);
  });

  test("does not flag a real onClick handler", () => {
    const report = verifyFileFunctionality("src/x.tsx", `<button onClick={handleSubmit} />`, ["src/x.tsx"]);
    expect(report.findings.length).toBe(0);
    expect(report.interactiveCount).toBe(1);
  });

  test("flags navigation to a nonexistent route", () => {
    const report = verifyFileFunctionality("src/x.tsx", `navigate("/totally/fake/route")`, ["src/x.tsx", "src/pages/Home.tsx"]);
    expect(report.findings.some((f) => f.element === "navigation")).toBe(true);
  });

  test("does not flag navigation to a real route", () => {
    const report = verifyFileFunctionality("src/x.tsx", `<Link to="/Home" />`, ["src/x.tsx", "src/pages/Home.tsx"]);
    expect(report.findings.length).toBe(0);
  });

  test("flags a Dialog with no onOpenChange", () => {
    const report = verifyFileFunctionality("src/x.tsx", `<Dialog open={open}></Dialog>`, ["src/x.tsx"]);
    expect(report.findings.some((f) => f.element === "Dialog")).toBe(true);
  });

  test("formatFunctionalReport summarizes clean scans honestly", () => {
    const clean = verifyFileFunctionality("src/x.tsx", `<button onClick={handleSubmit} />`, ["src/x.tsx"]);
    expect(formatFunctionalReport([clean])).toContain("no wiring problems found");
  });
});
