/**
 * AUN2 Project Brain phase (mobile) — Section 28: Cross-Service Understanding.
 *
 * Reasons about the CURRENT app's files as one connected system spanning
 * roles, rather than a claim of a cross-repo graph across sibling apps
 * (expo/web/functions each build their OWN project index from their OWN
 * files — no cross-repo file access exists here, stated honestly as the
 * bound). Combines three already-real models — `architectureModel.ts`'s
 * roles, `apiIntelligence.ts`'s endpoints, `serviceIntelligence.ts`'s
 * external services — into real cross-boundary edges: which
 * frontend/UI files call which backend endpoints, and which backend/service
 * files call which external services.
 */
import type { ArchitectureModel } from "@/lib/architectureModel";
import { roleOf } from "@/lib/architectureModel";
import type { ApiModel } from "@/lib/apiIntelligence";
import type { ServiceModel } from "@/lib/serviceIntelligence";

export interface CrossServiceEdge {
  from: string;
  to: string;
  kind: "frontend-calls-backend" | "backend-calls-external";
}

export interface CrossServiceModel {
  edges: CrossServiceEdge[];
}

/**
 * Section 28 — real cross-boundary edges derived from three already-built
 * models (never recomputed): a frontend file calling an endpoint whose
 * definer is a backend file, and any file (of any role) calling a known
 * external service.
 */
export function buildCrossServiceModel(architecture: ArchitectureModel, api: ApiModel, services: ServiceModel): CrossServiceModel {
  const edges: CrossServiceEdge[] = [];

  for (const endpoint of api.endpoints) {
    for (const caller of endpoint.calledFrom) {
      const callerRole = roleOf(architecture, caller);
      for (const definer of endpoint.definedIn) {
        const definerRole = roleOf(architecture, definer);
        if (callerRole === "frontend" && (definerRole === "backend" || definerRole === "external")) {
          edges.push({ from: caller, to: definer, kind: "frontend-calls-backend" });
        }
      }
    }
  }

  for (const service of services.services) {
    for (const file of service.definedIn) {
      const role = roleOf(architecture, file);
      if (role === "backend" || role === "external") {
        edges.push({ from: file, to: service.name, kind: "backend-calls-external" });
      }
    }
  }

  return { edges: edges.slice(0, 60) };
}

export function formatCrossServiceModel(model: CrossServiceModel): string {
  if (model.edges.length === 0) return "";
  return model.edges.map((e) => `- ${e.from} → ${e.to} (${e.kind === "frontend-calls-backend" ? "UI calls backend" : "backend uses external service"})`).join("\n");
}
