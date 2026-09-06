/**
 * Service connection hub (Phase 20) — one place to connect many services.
 * Each connected service becomes BOTH an agent/build tool AND is exposed to
 * generated apps via the prompt block.
 *
 * Honest CORS note: some services (Notion, NewsAPI, Twilio, SendGrid) block
 * direct browser calls. Those cards are marked "needs edge function" — the key
 * is stored and passed to generated apps / a copy-paste Supabase Edge Function,
 * but AUN never fakes a working in-browser call for them.
 */

import { relayFetch, serverConfigured } from "@/lib/server";

const STORAGE_KEY = "aun.services.v1";

export interface ServiceKeys {
  telegramToken: string;
  telegramChatId: string;
  discordWebhook: string;
  unsplashKey: string;
  tmdbKey: string;
  airtableKey: string;
  airtableBase: string;
  airtableTable: string;
  notionKey: string;
  newsapiKey: string;
  twilioSid: string;
  twilioToken: string;
  twilioFrom: string;
  sendgridKey: string;
  /** Disabled no-key tool ids (all enabled by default) */
  disabledFree: string[];
}

const EMPTY: ServiceKeys = {
  telegramToken: "",
  telegramChatId: "",
  discordWebhook: "",
  unsplashKey: "",
  tmdbKey: "",
  airtableKey: "",
  airtableBase: "",
  airtableTable: "",
  notionKey: "",
  newsapiKey: "",
  twilioSid: "",
  twilioToken: "",
  twilioFrom: "",
  sendgridKey: "",
  disabledFree: [],
};

export function loadServices(): ServiceKeys {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<ServiceKeys>) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

export function saveServices(s: ServiceKeys): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch (err) {
    console.error("[services] persist failed", err);
  }
}

/* ------------------------------------------------------------------ */
/* Tool definitions                                                    */
/* ------------------------------------------------------------------ */

export interface ServiceToolDef {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  };
}

const FREE_TOOLS: ServiceToolDef[] = [
  {
    type: "function",
    function: {
      name: "get_weather",
      description: "Current weather + 3-day forecast for any city (free, Open-Meteo).",
      parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
    },
  },
  {
    type: "function",
    function: {
      name: "wikipedia_lookup",
      description: "Look up a topic on Wikipedia and get a factual summary.",
      parameters: { type: "object", properties: { topic: { type: "string" } }, required: ["topic"] },
    },
  },
  {
    type: "function",
    function: {
      name: "crypto_prices",
      description: "Live crypto prices in USD (free, CoinGecko). Comma-separated ids, e.g. 'bitcoin,ethereum,solana'.",
      parameters: { type: "object", properties: { coins: { type: "string" } }, required: ["coins"] },
    },
  },
  {
    type: "function",
    function: {
      name: "currency_convert",
      description: "Convert between currencies at today's rate (free, Frankfurter). e.g. amount=100 from=USD to=EUR.",
      parameters: {
        type: "object",
        properties: { amount: { type: "number" }, from: { type: "string" }, to: { type: "string" } },
        required: ["amount", "from", "to"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "translate_text",
      description: "Free translation (MyMemory). Language pair like 'en|fa' or 'fa|en'.",
      parameters: {
        type: "object",
        properties: { text: { type: "string" }, langpair: { type: "string", description: "e.g. en|fa" } },
        required: ["text", "langpair"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_repo_info",
      description: "Public GitHub repo info: description, stars, language, last update, topics. owner/repo format.",
      parameters: { type: "object", properties: { repo: { type: "string", description: "owner/repo" } }, required: ["repo"] },
    },
  },
];

/** Tool ids of the always-free (no key) tools, for the enable/disable toggles. */
export const FREE_TOOL_IDS: string[] = FREE_TOOLS.map((t) => t.function.name);

export const FREE_TOOL_LABELS: Record<string, string> = {
  get_weather: "Weather (Open-Meteo)",
  wikipedia_lookup: "Wikipedia",
  crypto_prices: "Crypto prices (CoinGecko)",
  currency_convert: "Currency rates (Frankfurter)",
  translate_text: "Translation (MyMemory)",
  github_repo_info: "GitHub public data",
};

/** All service tools currently usable, based on stored keys + toggles. */
export function serviceToolDefs(): ServiceToolDef[] {
  const s = loadServices();
  const defs: ServiceToolDef[] = FREE_TOOLS.filter((t) => !s.disabledFree.includes(t.function.name));

  if (s.telegramToken && s.telegramChatId) {
    defs.push({
      type: "function",
      function: {
        name: "telegram_send",
        description: "Send a message to the user's own Telegram (their bot/chat). Great for notifications and reports.",
        parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
      },
    });
  }
  if (s.discordWebhook) {
    defs.push({
      type: "function",
      function: {
        name: "discord_send",
        description: "Post a message to the user's Discord channel via their webhook.",
        parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
      },
    });
  }
  if (s.unsplashKey) {
    defs.push({
      type: "function",
      function: {
        name: "unsplash_search",
        description: "Search Unsplash for beautiful high-quality photos. Returns direct image URLs. English queries.",
        parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
      },
    });
  }
  if (s.tmdbKey) {
    defs.push({
      type: "function",
      function: {
        name: "tmdb_search",
        description: "Search TMDB for movies/TV shows: titles, ratings, overviews, poster URLs.",
        parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
      },
    });
  }
  if (s.airtableKey && s.airtableBase && s.airtableTable) {
    defs.push({
      type: "function",
      function: {
        name: "airtable_list",
        description: "List records from the user's connected Airtable table (up to 20).",
        parameters: { type: "object", properties: { max: { type: "number" } } },
      },
    });
  }
  // CORS-blocked services become real tools only when the user's companion
  // server relay is connected — never faked in-browser.
  if (serverConfigured()) {
    if (s.notionKey) {
      defs.push({
        type: "function",
        function: {
          name: "notion_search",
          description: "Search the user's Notion workspace (pages/databases) via their server relay.",
          parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
        },
      });
    }
    if (s.newsapiKey) {
      defs.push({
        type: "function",
        function: {
          name: "news_headlines",
          description: "Latest news headlines (NewsAPI via the user's server relay). Optional topic query.",
          parameters: { type: "object", properties: { query: { type: "string" } } },
        },
      });
    }
    if (s.twilioSid && s.twilioToken && s.twilioFrom) {
      defs.push({
        type: "function",
        function: {
          name: "twilio_sms",
          description: "Send a real SMS via the user's Twilio account (through their server relay). Use E.164 numbers.",
          parameters: {
            type: "object",
            properties: { to: { type: "string", description: "+491701234567" }, text: { type: "string" } },
            required: ["to", "text"],
          },
        },
      });
    }
    if (s.sendgridKey) {
      defs.push({
        type: "function",
        function: {
          name: "sendgrid_email",
          description: "Send an email via the user's SendGrid account (through their server relay).",
          parameters: {
            type: "object",
            properties: { to: { type: "string" }, from: { type: "string" }, subject: { type: "string" }, text: { type: "string" } },
            required: ["to", "from", "subject", "text"],
          },
        },
      });
    }
  }
  return defs;
}

/* ------------------------------------------------------------------ */
/* Execution                                                           */
/* ------------------------------------------------------------------ */

const SERVICE_TOOL_NAMES = new Set([
  ...FREE_TOOL_IDS,
  "telegram_send",
  "discord_send",
  "unsplash_search",
  "tmdb_search",
  "airtable_list",
  "notion_search",
  "news_headlines",
  "twilio_sms",
  "sendgrid_email",
]);

export function isServiceTool(name: string): boolean {
  return SERVICE_TOOL_NAMES.has(name);
}

async function getJson<T>(url: string, signal?: AbortSignal, headers?: Record<string, string>): Promise<T> {
  const res = await fetch(url, { signal, headers });
  if (!res.ok) throw new Error(`request failed (${res.status})`);
  return (await res.json()) as T;
}

/** Executes a service tool. Throws when the tool name is not a service tool. */
export async function execServiceTool(
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<string> {
  const s = loadServices();
  switch (name) {
    case "get_weather": {
      const city = String(args.city ?? "");
      const geo = await getJson<{ results?: { latitude: number; longitude: number; name: string; country?: string }[] }>(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`,
        signal,
      );
      const loc = geo.results?.[0];
      if (!loc) return `City "${city}" not found.`;
      const wx = await getJson<{
        current?: { temperature_2m?: number; wind_speed_10m?: number; relative_humidity_2m?: number };
        daily?: { time?: string[]; temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[] };
      }>(
        `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&timezone=auto`,
        signal,
      );
      const days = (wx.daily?.time ?? [])
        .map((d, i) => `${d}: ${wx.daily?.temperature_2m_min?.[i]}–${wx.daily?.temperature_2m_max?.[i]}°C, rain ${wx.daily?.precipitation_probability_max?.[i]}%`)
        .join("\n");
      return `${loc.name}${loc.country ? `, ${loc.country}` : ""}: now ${wx.current?.temperature_2m}°C, humidity ${wx.current?.relative_humidity_2m}%, wind ${wx.current?.wind_speed_10m} km/h\n${days}`;
    }
    case "wikipedia_lookup": {
      const topic = String(args.topic ?? "");
      const data = await getJson<{ title?: string; extract?: string; content_urls?: { desktop?: { page?: string } } }>(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic.replace(/ /g, "_"))}`,
        signal,
      );
      return data.extract ? `${data.title}: ${data.extract}\n${data.content_urls?.desktop?.page ?? ""}` : "No article found.";
    }
    case "crypto_prices": {
      const coins = String(args.coins ?? "bitcoin").toLowerCase().replace(/\s/g, "");
      const data = await getJson<Record<string, { usd?: number; usd_24h_change?: number }>>(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coins)}&vs_currencies=usd&include_24hr_change=true`,
        signal,
      );
      const lines = Object.entries(data).map(
        ([id, v]) => `- ${id}: $${v.usd?.toLocaleString()} (${(v.usd_24h_change ?? 0) >= 0 ? "+" : ""}${(v.usd_24h_change ?? 0).toFixed(2)}% 24h)`,
      );
      return lines.length > 0 ? lines.join("\n") : "No prices — check coin ids (e.g. bitcoin, ethereum).";
    }
    case "currency_convert": {
      const amount = Number(args.amount ?? 1);
      const from = String(args.from ?? "USD").toUpperCase();
      const to = String(args.to ?? "EUR").toUpperCase();
      const data = await getJson<{ rates?: Record<string, number> }>(
        `https://api.frankfurter.app/latest?amount=${amount}&from=${from}&to=${to}`,
        signal,
      );
      const rate = data.rates?.[to];
      return rate !== undefined ? `${amount} ${from} = ${rate} ${to} (today's rate)` : `Conversion ${from}→${to} not available.`;
    }
    case "translate_text": {
      const text = String(args.text ?? "");
      const langpair = String(args.langpair ?? "en|fa");
      const data = await getJson<{ responseData?: { translatedText?: string } }>(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 500))}&langpair=${encodeURIComponent(langpair)}`,
        signal,
      );
      return data.responseData?.translatedText ?? "Translation failed.";
    }
    case "github_repo_info": {
      const repo = String(args.repo ?? "");
      const data = await getJson<{
        full_name?: string; description?: string; stargazers_count?: number; language?: string;
        pushed_at?: string; topics?: string[]; html_url?: string; license?: { name?: string };
      }>(`https://api.github.com/repos/${repo}`, signal, { Accept: "application/vnd.github+json" });
      return `${data.full_name}: ${data.description ?? "(no description)"}\n⭐ ${data.stargazers_count} · ${data.language ?? "?"} · updated ${data.pushed_at?.slice(0, 10)} · ${data.license?.name ?? "no license"}\nTopics: ${(data.topics ?? []).join(", ") || "—"}\n${data.html_url}`;
    }
    case "telegram_send": {
      const res = await fetch(`https://api.telegram.org/bot${s.telegramToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({ chat_id: s.telegramChatId, text: String(args.text ?? "").slice(0, 4000) }),
      });
      const data = (await res.json()) as { ok?: boolean; description?: string };
      return data.ok ? "Message sent to Telegram." : `Telegram error: ${data.description ?? res.status}`;
    }
    case "discord_send": {
      const res = await fetch(s.discordWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({ content: String(args.text ?? "").slice(0, 1900) }),
      });
      return res.ok ? "Message posted to Discord." : `Discord webhook error (${res.status})`;
    }
    case "unsplash_search": {
      const data = await getJson<{ results?: { description?: string; urls?: { regular?: string }; user?: { name?: string } }[] }>(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(String(args.query ?? ""))}&per_page=6`,
        signal,
        { Authorization: `Client-ID ${s.unsplashKey}` },
      );
      const results = (data.results ?? []).filter((r) => r.urls?.regular);
      if (results.length === 0) return "No photos found.";
      return results.map((r) => `- ${r.urls?.regular} (${r.description ?? "photo"} by ${r.user?.name ?? "?"})`).join("\n");
    }
    case "tmdb_search": {
      const data = await getJson<{ results?: { title?: string; name?: string; overview?: string; vote_average?: number; poster_path?: string | null; release_date?: string }[] }>(
        `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(String(args.query ?? ""))}&api_key=${s.tmdbKey}`,
        signal,
      );
      const results = (data.results ?? []).slice(0, 5);
      if (results.length === 0) return "Nothing found on TMDB.";
      return results
        .map((r) => `- ${r.title ?? r.name} (${r.release_date?.slice(0, 4) ?? "?"}, ★${r.vote_average?.toFixed(1)})${r.poster_path ? ` poster: https://image.tmdb.org/t/p/w500${r.poster_path}` : ""}\n  ${(r.overview ?? "").slice(0, 150)}`)
        .join("\n");
    }
    case "airtable_list": {
      const max = typeof args.max === "number" ? Math.min(args.max, 20) : 20;
      const data = await getJson<{ records?: { fields?: Record<string, unknown> }[] }>(
        `https://api.airtable.com/v0/${s.airtableBase}/${encodeURIComponent(s.airtableTable)}?maxRecords=${max}`,
        signal,
        { Authorization: `Bearer ${s.airtableKey}` },
      );
      const records = data.records ?? [];
      if (records.length === 0) return "Table is empty.";
      return records.map((r, i) => `${i + 1}. ${JSON.stringify(r.fields).slice(0, 200)}`).join("\n");
    }
    case "notion_search": {
      const { status, text } = await relayFetch(
        "https://api.notion.com/v1/search",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${s.notionKey}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
          body: JSON.stringify({ query: String(args.query ?? ""), page_size: 5 }),
        },
        signal,
      );
      if (status !== 200) return `Notion error (${status}): ${text.slice(0, 200)}`;
      const data = JSON.parse(text) as { results?: { object?: string; url?: string; properties?: Record<string, unknown> }[] };
      const items = data.results ?? [];
      return items.length === 0 ? "Nothing found in Notion." : items.map((r, i) => `${i + 1}. [${r.object}] ${r.url ?? ""}`).join("\n");
    }
    case "news_headlines": {
      const q = String(args.query ?? "");
      const url = q
        ? `https://newsapi.org/v2/everything?q=${encodeURIComponent(q)}&pageSize=6&sortBy=publishedAt`
        : "https://newsapi.org/v2/top-headlines?language=en&pageSize=6";
      const { status, text } = await relayFetch(url, { method: "GET", headers: { "X-Api-Key": s.newsapiKey } }, signal);
      if (status !== 200) return `NewsAPI error (${status}): ${text.slice(0, 200)}`;
      const data = JSON.parse(text) as { articles?: { title?: string; source?: { name?: string }; url?: string }[] };
      return (data.articles ?? []).map((a) => `- ${a.title} (${a.source?.name})\n  ${a.url}`).join("\n") || "No headlines.";
    }
    case "twilio_sms": {
      const params = new URLSearchParams({ To: String(args.to ?? ""), From: s.twilioFrom, Body: String(args.text ?? "").slice(0, 1500) });
      const { status, text } = await relayFetch(
        `https://api.twilio.com/2010-04-01/Accounts/${s.twilioSid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${btoa(`${s.twilioSid}:${s.twilioToken}`)}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: params.toString(),
        },
        signal,
      );
      return status < 300 ? "SMS sent via Twilio." : `Twilio error (${status}): ${text.slice(0, 200)}`;
    }
    case "sendgrid_email": {
      const { status, text } = await relayFetch(
        "https://api.sendgrid.com/v3/mail/send",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${s.sendgridKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: String(args.to ?? "") }] }],
            from: { email: String(args.from ?? "") },
            subject: String(args.subject ?? "").slice(0, 200),
            content: [{ type: "text/plain", value: String(args.text ?? "").slice(0, 5000) }],
          }),
        },
        signal,
      );
      return status < 300 ? "Email sent via SendGrid." : `SendGrid error (${status}): ${text.slice(0, 200)}`;
    }
    default:
      throw new Error(`not a service tool: ${name}`);
  }
}

/* ------------------------------------------------------------------ */
/* Prompt block for generated apps                                     */
/* ------------------------------------------------------------------ */

/**
 * Extra system-prompt block: tells the builder which connected services
 * generated apps may use (with keys inlined — apps run privately on the
 * user's own device / their own published link).
 */
export function servicesPromptBlock(): string {
  const s = loadServices();
  const lines: string[] = [];
  const enabledFree = FREE_TOOL_IDS.filter((id) => !s.disabledFree.includes(id));
  if (enabledFree.length > 0) {
    lines.push(
      "Free no-key APIs generated apps may call directly from the browser (CORS-friendly): Open-Meteo weather (api.open-meteo.com + geocoding-api.open-meteo.com), Wikipedia REST (en.wikipedia.org/api/rest_v1), CoinGecko prices (api.coingecko.com), Frankfurter currency (api.frankfurter.app), MyMemory translation (api.mymemory.translated.net), GitHub public API (api.github.com). Also: YouTube iframe embeds and RSS via rss2json.com work without keys.",
    );
  }
  if (s.telegramToken && s.telegramChatId) lines.push(`Telegram bot connected — apps may send notifications: POST https://api.telegram.org/bot${s.telegramToken}/sendMessage with chat_id "${s.telegramChatId}".`);
  if (s.discordWebhook) lines.push(`Discord webhook connected — apps may post messages: POST ${s.discordWebhook} with {content}.`);
  if (s.unsplashKey) lines.push(`Unsplash connected — apps may search photos with header Authorization: Client-ID ${s.unsplashKey}.`);
  if (s.tmdbKey) lines.push(`TMDB connected — apps may use api.themoviedb.org/3 with api_key=${s.tmdbKey}.`);
  if (s.airtableKey && s.airtableBase) lines.push(`Airtable connected — apps may read/write base ${s.airtableBase} table "${s.airtableTable}" with Bearer ${s.airtableKey}.`);
  if (s.notionKey) lines.push(`Notion key stored — NOTE: Notion's API blocks browser calls (CORS); only use it via a Supabase Edge Function proxy, never fetch api.notion.com directly from the app.`);
  if (s.newsapiKey) lines.push(`NewsAPI key stored — NOTE: NewsAPI blocks browser calls on public sites; use it only via an edge-function proxy or suggest the free rss2json alternative.`);
  if (lines.length === 0) return "";
  return `CONNECTED SERVICES the user has set up — use them when the requested app genuinely benefits:\n${lines.map((l) => `- ${l}`).join("\n")}`;
}
