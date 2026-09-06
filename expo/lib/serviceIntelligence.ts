/**
 * AUN2 Project Brain phase (mobile) — Section 9: Service Intelligence.
 *
 * Unlike `architectureModel.ts`'s "external" role bucket (a coarse
 * path/content keyword flag on whole FILES), this builds a real per-service
 * capability model: it scans raw file content for known external-service
 * signatures (Supabase, Stripe, OpenAI, Firebase, AWS, Resend, Twilio,
 * SendGrid, ElevenLabs, RevenueCat, MCP/Rork toolkit) and links each
 * detected service to every file that references it AND that file's real
 * exported function names — a genuine "what does this integration actually
 * DO" signal, not just "this file touches something external".
 *
 * Deliberately a fixed, stated keyword list, not a full package-manifest
 * parser — a service used without any of these literal signatures (e.g. a
 * hand-rolled fetch to an unbranded REST API) won't be recognized here;
 * that is API Intelligence's (Section 6) job instead. Zero added AI calls,
 * never throws. Mirrors web/src/lib/serviceIntelligence.ts.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex } from "@/lib/projectIndex";

export interface ServiceEntry {
  name: string;
  definedIn: string[];
  /** Real exported function names from the files that reference this service. */
  capabilities: string[];
}

export interface ServiceModel {
  services: ServiceEntry[];
}

const SERVICE_KEYWORDS: Record<string, RegExp> = {
  Supabase: /supabase/i,
  Stripe: /\bstripe\b/i,
  OpenAI: /\bopenai\b/i,
  Firebase: /\bfirebase\b/i,
  AWS: /\baws-sdk\b|\bs3\./i,
  Resend: /\bresend\b/i,
  Twilio: /\btwilio\b/i,
  SendGrid: /sendgrid/i,
  ElevenLabs: /elevenlabs/i,
  RevenueCat: /revenuecat/i,
  "MCP / Rork Toolkit": /\bmcp\b|rork.?toolkit/i,
  Cloudflare: /wrangler|cloudflare/i,
};

/**
 * Section 9 — builds the real per-service model by scanning raw file
 * content for known integration signatures, then attaching each matching
 * file's real exported function names (from the already-built Section 2
 * index, not recomputed) as that service's capabilities.
 */
export function buildServiceModel(files: ProjectFile[], index: ProjectIndex): ServiceModel {
  const grouped = new Map<string, ServiceEntry>();
  for (const file of files) {
    let matchedServices: string[] = [];
    try {
      matchedServices = Object.entries(SERVICE_KEYWORDS)
        .filter(([, re]) => re.test(file.content))
        .map(([name]) => name);
    } catch {
      continue;
    }
    if (matchedServices.length === 0) continue;
    const exports = index.files[file.path]?.exports ?? [];
    for (const name of matchedServices) {
      let entry = grouped.get(name);
      if (!entry) {
        entry = { name, definedIn: [], capabilities: [] };
        grouped.set(name, entry);
      }
      if (!entry.definedIn.includes(file.path)) entry.definedIn.push(file.path);
      for (const exp of exports) {
        if (!entry.capabilities.includes(exp)) entry.capabilities.push(exp);
      }
    }
  }
  const services = Array.from(grouped.values()).sort((a, b) => b.definedIn.length - a.definedIn.length);
  return { services: services.slice(0, 30) };
}

/** Compact prompt block, mirrors the other Project Brain modules' style. */
export function formatServiceModel(model: ServiceModel): string {
  if (model.services.length === 0) return "";
  return model.services
    .map((s) => {
      const caps = s.capabilities.length > 0 ? ` — capabilities: ${s.capabilities.slice(0, 8).join(", ")}${s.capabilities.length > 8 ? ", …" : ""}` : "";
      return `- ${s.name} (used in: ${s.definedIn.slice(0, 5).join(", ")}${s.definedIn.length > 5 ? ", …" : ""})${caps}`;
    })
    .join("\n");
}
