/**
 * Personal agent runner (Phase 19) — a ReAct-style loop (reason → act → observe)
 * implemented natively for the browser: the agent thinks, calls tools
 * (web search, Gmail, Calendar), observes results, and produces a final answer.
 */

import type { AgentToolId, PersonalAgent } from "@/lib/agents";
import { appendRunLog } from "@/lib/agents";
import {
  calendarCreateEvent,
  calendarListEvents,
  gmailListRecent,
  gmailSend,
  googleConnected,
} from "@/lib/google";
import type { ProviderSelection } from "@/lib/providers";
import { endpointForSelection } from "@/lib/providers";
import { execServiceTool, isServiceTool, serviceToolDefs } from "@/lib/services";

const TOOLKIT_URL: string =
  (import.meta.env.EXPO_PUBLIC_TOOLKIT_URL as string | undefined) ?? "https://toolkit.rork.com";

/** Delegated-auth marker — the Rork runtime swaps it for a real token in the browser. */
const TOOLKIT_AUTH: string =
  (import.meta.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY as string | undefined) ?? "rork_web_delegated_auth";

const MAX_ITERATIONS = 6;

interface ToolDef {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  };
}

function toolDefsFor(tools: AgentToolId[]): ToolDef[] {
  const defs: ToolDef[] = [];
  const google = googleConnected();
  if (tools.includes("web_search")) {
    defs.push({
      type: "function",
      function: {
        name: "web_search",
        description: "Search the live web. Returns titles, urls and highlights.",
        parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
      },
    });
  }
  if (tools.includes("gmail_read") && google) {
    defs.push({
      type: "function",
      function: {
        name: "gmail_list_recent",
        description: "List the user's recent Gmail messages. Optional Gmail search query (e.g. 'is:unread').",
        parameters: { type: "object", properties: { query: { type: "string" } } },
      },
    });
  }
  if (tools.includes("gmail_send") && google) {
    defs.push({
      type: "function",
      function: {
        name: "gmail_send",
        description: "Send an email from the user's Gmail account.",
        parameters: {
          type: "object",
          properties: { to: { type: "string" }, subject: { type: "string" }, body: { type: "string" } },
          required: ["to", "subject", "body"],
        },
      },
    });
  }
  if (tools.includes("calendar_read") && google) {
    defs.push({
      type: "function",
      function: {
        name: "calendar_list_events",
        description: "List the user's upcoming Google Calendar events for the next N days (default 7).",
        parameters: { type: "object", properties: { days: { type: "number" } } },
      },
    });
  }
  if (tools.includes("calendar_write") && google) {
    defs.push({
      type: "function",
      function: {
        name: "calendar_create_event",
        description: "Create a Google Calendar event. Times are ISO strings.",
        parameters: {
          type: "object",
          properties: {
            title: { type: "string" },
            start_iso: { type: "string" },
            end_iso: { type: "string" },
            description: { type: "string" },
          },
          required: ["title", "start_iso", "end_iso"],
        },
      },
    });
  }
  // Connected services (Phase 20) — every enabled service is also an agent tool.
  defs.push(...(serviceToolDefs() as ToolDef[]));
  return defs;
}

async function webSearch(query: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(`${TOOLKIT_URL}/v2/exa/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOOLKIT_AUTH}` },
    signal,
    body: JSON.stringify({ query, type: "fast", numResults: 5, contents: { highlights: true } }),
  });
  if (!res.ok) return `search failed (${res.status})`;
  const data = (await res.json()) as { results?: { title?: string; url: string; highlights?: string[] }[] };
  return (data.results ?? [])
    .map((r) => `- ${r.title ?? r.url} (${r.url}): ${(r.highlights ?? []).join(" ")}`)
    .join("\n")
    .slice(0, 4000);
}

async function execTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
  switch (name) {
    case "web_search":
      return webSearch(String(args.query ?? ""), signal);
    case "gmail_list_recent":
      return gmailListRecent(args.query ? String(args.query) : undefined);
    case "gmail_send":
      return gmailSend(String(args.to ?? ""), String(args.subject ?? ""), String(args.body ?? ""));
    case "calendar_list_events":
      return calendarListEvents(typeof args.days === "number" ? args.days : 7);
    case "calendar_create_event":
      return calendarCreateEvent(
        String(args.title ?? ""),
        String(args.start_iso ?? ""),
        String(args.end_iso ?? ""),
        args.description ? String(args.description) : undefined,
      );
    default:
      if (isServiceTool(name)) return execServiceTool(name, args, signal);
      return `unknown tool: ${name}`;
  }
}

interface ChatMsg {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

export interface AgentRunResult {
  result: string;
  steps: string[];
  error?: string;
}

/**
 * Runs an agent once (ReAct loop). Progress steps stream through onStep.
 * The run is logged to the agent's activity feed regardless of outcome.
 */
export async function runAgent(
  agent: PersonalAgent,
  trigger: "manual" | "scheduled",
  onStep?: (step: string) => void,
  signal?: AbortSignal,
): Promise<AgentRunResult> {
  const endpoint = endpointForSelection(agent.provider as ProviderSelection);
  const tools = toolDefsFor(agent.tools);
  const steps: string[] = [];
  const note = (s: string) => {
    steps.push(s);
    onStep?.(s);
  };

  const system = [
    `You are "${agent.name}", a personal AI agent inside AUN Deep Mind.`,
    `Your job: ${agent.instructions || "help the user"}`,
    `Today is ${new Date().toString()}.`,
    "Work step by step (ReAct): decide if you need a tool, call it, observe, repeat. When you have enough information, write your final answer — concise, well-structured, actionable. Answer in the language the instructions are written in.",
    tools.length === 0 ? "You have no tools available this run — answer from reasoning alone and say what tools would have helped." : "",
  ]
    .filter(Boolean)
    .join("\n");

  const messages: ChatMsg[] = [
    { role: "system", content: system },
    { role: "user", content: "Do your job now and report back." },
  ];

  try {
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      note(i === 0 ? `Thinking (${endpoint.label})…` : `Reasoning step ${i + 1}…`);
      const res = await fetch(endpoint.url, {
        method: "POST",
        headers: endpoint.headers,
        signal,
        body: JSON.stringify({
          model: endpoint.model,
          max_tokens: 2000,
          messages,
          ...(tools.length > 0 ? { tools } : {}),
        }),
      });
      if (!res.ok) throw new Error(`AI call failed (${res.status})`);
      const data = (await res.json()) as {
        choices?: { message?: { content?: string | null; tool_calls?: ChatMsg["tool_calls"] } }[];
      };
      const msg = data.choices?.[0]?.message;
      if (!msg) throw new Error("empty AI response");

      const toolCalls = msg.tool_calls ?? [];
      if (toolCalls.length === 0) {
        const result = (msg.content ?? "").trim() || "(the agent produced no output)";
        appendRunLog(agent.id, { at: Date.now(), trigger, steps, result });
        return { result, steps };
      }

      messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: toolCalls });
      for (const tc of toolCalls) {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
        } catch {
          // tolerate malformed args
        }
        const argPreview = Object.values(args).map(String).join(", ").slice(0, 60);
        note(`Tool: ${tc.function.name}${argPreview ? ` (${argPreview})` : ""}`);
        let output: string;
        try {
          output = await execTool(tc.function.name, args, signal);
        } catch (err) {
          output = `Tool error: ${(err as Error).message}`;
          note(`⚠ ${tc.function.name} failed: ${(err as Error).message.slice(0, 80)}`);
        }
        messages.push({ role: "tool", content: output.slice(0, 8000), tool_call_id: tc.id });
      }
    }
    // Ran out of iterations — ask for a final answer without tools.
    note("Wrapping up…");
    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: endpoint.headers,
      signal,
      body: JSON.stringify({
        model: endpoint.model,
        max_tokens: 1500,
        messages: [...messages, { role: "user", content: "Stop using tools. Give your final report now." }],
      }),
    });
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const result = data.choices?.[0]?.message?.content?.trim() ?? "(no final answer)";
    appendRunLog(agent.id, { at: Date.now(), trigger, steps, result });
    return { result, steps };
  } catch (err) {
    const error = (err as Error).message;
    appendRunLog(agent.id, { at: Date.now(), trigger, steps, result: "", error });
    return { result: "", steps, error };
  }
}
