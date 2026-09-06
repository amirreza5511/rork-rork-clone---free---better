import { describe, test, expect } from "bun:test";
import { verifyFileFunctionality, formatFunctionalReport } from "@/lib/functionalVerification";

describe("Critical Reliability Sprint — Priority 2 — functionalVerification", () => {
  test("flags an empty onPress handler as broken", () => {
    const report = verifyFileFunctionality("app/x.tsx", `<Pressable onPress={() => {}} />`, ["app/x.tsx"]);
    expect(report.findings.some((f) => f.severity === "error")).toBe(true);
  });

  test("does not flag a real onPress handler", () => {
    const report = verifyFileFunctionality("app/x.tsx", `<Pressable onPress={handleSubmit} />`, ["app/x.tsx"]);
    expect(report.findings.length).toBe(0);
    expect(report.interactiveCount).toBe(1);
  });

  test("flags navigation to a nonexistent route", () => {
    const report = verifyFileFunctionality("app/x.tsx", `router.push("/totally/fake/route")`, ["app/x.tsx", "app/home.tsx"]);
    expect(report.findings.some((f) => f.element === "navigation")).toBe(true);
  });

  test("does not flag navigation to a real route", () => {
    const report = verifyFileFunctionality("app/x.tsx", `router.push("/home")`, ["app/x.tsx", "app/home.tsx"]);
    expect(report.findings.length).toBe(0);
  });

  test("flags a Modal with no close path", () => {
    const report = verifyFileFunctionality("app/x.tsx", `<Modal visible={open}></Modal>`, ["app/x.tsx"]);
    expect(report.findings.some((f) => f.element === "Modal")).toBe(true);
  });

  test("formatFunctionalReport summarizes clean scans honestly", () => {
    const clean = verifyFileFunctionality("app/x.tsx", `<Pressable onPress={handleSubmit} />`, ["app/x.tsx"]);
    expect(formatFunctionalReport([clean])).toContain("no wiring problems found");
  });
});
