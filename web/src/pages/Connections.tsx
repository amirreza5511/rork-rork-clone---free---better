import { CheckCircle2, ExternalLink, Loader2, Plug, Send, ShieldAlert, Zap } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { ServiceKeys } from "@/lib/services";
import {
  FREE_TOOL_IDS,
  FREE_TOOL_LABELS,
  execServiceTool,
  loadServices,
  saveServices,
} from "@/lib/services";
import { cn } from "@/lib/utils";

const inputClass =
  "w-full rounded-xl border border-input bg-card px-3 py-2 text-[13px] outline-none focus:border-primary/50";

interface KeyField {
  key: keyof ServiceKeys;
  label: string;
  placeholder: string;
}

interface ServiceCard {
  id: string;
  name: string;
  blurb: string;
  guide: string;
  guideUrl?: string;
  fields: KeyField[];
  /** All fields filled → connected */
  isReady: (s: ServiceKeys) => boolean;
  /** Optional live test */
  test?: () => Promise<string>;
  corsBlocked?: boolean;
}

const FREE_KEY_CARDS: ServiceCard[] = [
  {
    id: "telegram",
    name: "Telegram bot",
    blurb: "Agents & builds can message you or your group — perfect for notifications and reports.",
    guide: "Message @BotFather → /newbot → copy the token. Then message your bot once and get your chat id from @userinfobot.",
    guideUrl: "https://t.me/BotFather",
    fields: [
      { key: "telegramToken", label: "Bot token", placeholder: "123456:ABC-DEF..." },
      { key: "telegramChatId", label: "Chat ID", placeholder: "123456789" },
    ],
    isReady: (s) => Boolean(s.telegramToken && s.telegramChatId),
    test: () => execServiceTool("telegram_send", { text: "✅ AUN Deep Mind connected — test message" }),
  },
  {
    id: "discord",
    name: "Discord webhook",
    blurb: "Post agent reports and build updates into any Discord channel.",
    guide: "Channel settings → Integrations → Webhooks → New Webhook → Copy URL.",
    fields: [{ key: "discordWebhook", label: "Webhook URL", placeholder: "https://discord.com/api/webhooks/..." }],
    isReady: (s) => Boolean(s.discordWebhook),
    test: () => execServiceTool("discord_send", { text: "✅ AUN Deep Mind connected — test message" }),
  },
  {
    id: "unsplash",
    name: "Unsplash photos",
    blurb: "Gorgeous free photos inside your generated apps — far nicer than placeholders.",
    guide: "unsplash.com/developers → New app → copy the Access Key (free, 50 req/h).",
    guideUrl: "https://unsplash.com/developers",
    fields: [{ key: "unsplashKey", label: "Access Key", placeholder: "abc123..." }],
    isReady: (s) => Boolean(s.unsplashKey),
    test: () => execServiceTool("unsplash_search", { query: "mountain sunrise" }),
  },
  {
    id: "tmdb",
    name: "TMDB movies & TV",
    blurb: "Real movie data (posters, ratings, overviews) for movie apps and agents.",
    guide: "themoviedb.org → Settings → API → request a free key (instant).",
    guideUrl: "https://www.themoviedb.org/settings/api",
    fields: [{ key: "tmdbKey", label: "API key (v3)", placeholder: "abc123..." }],
    isReady: (s) => Boolean(s.tmdbKey),
    test: () => execServiceTool("tmdb_search", { query: "inception" }),
  },
  {
    id: "airtable",
    name: "Airtable",
    blurb: "Read your Airtable records in agents and dashboards.",
    guide: "airtable.com/create/tokens → new token with data.records:read scope; base id starts with 'app', table is its name.",
    guideUrl: "https://airtable.com/create/tokens",
    fields: [
      { key: "airtableKey", label: "Personal access token", placeholder: "pat..." },
      { key: "airtableBase", label: "Base ID", placeholder: "appXXXXXXXX" },
      { key: "airtableTable", label: "Table name", placeholder: "Table 1" },
    ],
    isReady: (s) => Boolean(s.airtableKey && s.airtableBase && s.airtableTable),
    test: () => execServiceTool("airtable_list", { max: 3 }),
  },
];

const CORS_CARDS: ServiceCard[] = [
  {
    id: "notion",
    name: "Notion",
    blurb: "Key is stored and passed to generated apps — but Notion blocks direct browser calls.",
    guide: "notion.so/my-integrations → New integration → copy the secret. Honest note: use only via a Supabase Edge Function proxy (the AI writes it for you when a build needs Notion).",
    guideUrl: "https://www.notion.so/my-integrations",
    fields: [{ key: "notionKey", label: "Integration secret", placeholder: "secret_..." }],
    isReady: (s) => Boolean(s.notionKey),
    corsBlocked: true,
  },
  {
    id: "newsapi",
    name: "NewsAPI",
    blurb: "News headlines — free key, but browser calls only work from localhost.",
    guide: "newsapi.org → free key. Honest note: on published sites it needs an edge-function proxy; free alternative that always works: RSS via rss2json.",
    guideUrl: "https://newsapi.org",
    fields: [{ key: "newsapiKey", label: "API key", placeholder: "abc123..." }],
    isReady: (s) => Boolean(s.newsapiKey),
    corsBlocked: true,
  },
  {
    id: "twilio",
    name: "Twilio SMS (paid)",
    blurb: "Send real SMS from generated apps — via edge function only (browser calls blocked).",
    guide: "twilio.com console → Account SID + Auth Token + your Twilio number. The AI generates the Supabase Edge Function that sends the SMS.",
    guideUrl: "https://console.twilio.com",
    fields: [
      { key: "twilioSid", label: "Account SID", placeholder: "AC..." },
      { key: "twilioToken", label: "Auth token", placeholder: "..." },
      { key: "twilioFrom", label: "From number", placeholder: "+1555..." },
    ],
    isReady: (s) => Boolean(s.twilioSid && s.twilioToken && s.twilioFrom),
    corsBlocked: true,
  },
  {
    id: "sendgrid",
    name: "SendGrid email (free tier)",
    blurb: "Transactional email for generated apps — via edge function only.",
    guide: "sendgrid.com → API key (free 100 emails/day). Browser calls are blocked; the AI writes the edge function.",
    guideUrl: "https://sendgrid.com",
    fields: [{ key: "sendgridKey", label: "API key", placeholder: "SG...." }],
    isReady: (s) => Boolean(s.sendgridKey),
    corsBlocked: true,
  },
];

function Card({ card, s, onChange }: { card: ServiceCard; s: ServiceKeys; onChange: (next: ServiceKeys) => void }) {
  const [testing, setTesting] = useState<boolean>(false);
  const ready = card.isReady(s);
  return (
    <div className="panel-glass rounded-2xl border border-border p-5">
      <div className="mb-2 flex items-center gap-2">
        <span className={cn("h-2.5 w-2.5 rounded-full", ready ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-muted-foreground/30")} />
        <h3 className="text-[14px] font-semibold">{card.name}</h3>
        {card.corsBlocked && (
          <span className="flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            <ShieldAlert className="h-3 w-3" /> needs edge function
          </span>
        )}
        {ready && !card.corsBlocked && (
          <span className="flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <CheckCircle2 className="h-3 w-3" /> agent tool active
          </span>
        )}
      </div>
      <p className="mb-2 text-[12px] text-muted-foreground">{card.blurb}</p>
      <p className="mb-3 text-[11px] leading-relaxed text-muted-foreground/80">
        {card.guide}{" "}
        {card.guideUrl && (
          <a href={card.guideUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary hover:underline">
            open <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </p>
      <div className="space-y-2">
        {card.fields.map((f) => (
          <input
            key={f.key}
            type="password"
            value={String(s[f.key] ?? "")}
            onChange={(e) => onChange({ ...s, [f.key]: e.target.value })}
            placeholder={`${f.label} — ${f.placeholder}`}
            className={inputClass}
          />
        ))}
      </div>
      {card.test && ready && (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          disabled={testing}
          onClick={async () => {
            setTesting(true);
            try {
              const result = await card.test!();
              toast.success(result.slice(0, 140));
            } catch (err) {
              toast.error(`Test failed: ${(err as Error).message.slice(0, 120)}`);
            } finally {
              setTesting(false);
            }
          }}
        >
          {testing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}
          Test connection
        </Button>
      )}
    </div>
  );
}

export default function ConnectionsPage() {
  const [services, setServices] = useState<ServiceKeys>(() => loadServices());

  const update = useCallback((next: ServiceKeys) => {
    setServices(next);
    saveServices(next);
  }, []);

  return (
    <div className="relative mx-auto max-w-4xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-3">
        <h1 className="font-display text-2xl font-bold">Connections</h1>
        <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
          every connection = agent tool + app power
        </span>
      </div>
      <p className="mb-8 text-sm text-muted-foreground">
        Connect services once — agents can use them ("send this to my Telegram") and generated apps can build on them.
        Keys live only in this browser. Google (Gmail/Calendar), GitHub, Supabase and Stripe live in Settings.
      </p>

      <section className="mb-8">
        <div className="mb-3 flex items-center gap-2">
          <Zap className="h-4 w-4 text-emerald-400" />
          <h2 className="text-[15px] font-semibold">Free — no key needed</h2>
          <span className="text-[11px] text-muted-foreground">always available; toggle which ones the AI may use</span>
        </div>
        <div className="panel-glass rounded-2xl border border-border p-5">
          <div className="flex flex-wrap gap-2">
            {FREE_TOOL_IDS.map((id) => {
              const enabled = !services.disabledFree.includes(id);
              return (
                <button
                  key={id}
                  onClick={() =>
                    update({
                      ...services,
                      disabledFree: enabled
                        ? [...services.disabledFree, id]
                        : services.disabledFree.filter((d) => d !== id),
                    })
                  }
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-[12px] transition-colors",
                    enabled ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-border text-muted-foreground hover:border-emerald-500/30",
                  )}
                >
                  {FREE_TOOL_LABELS[id] ?? id}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground/80">
            Also free in generated apps with zero setup: YouTube embeds, RSS feeds (via rss2json), "Add to Calendar" .ics files, mailto: links.
          </p>
        </div>
      </section>

      <section className="mb-8">
        <div className="mb-3 flex items-center gap-2">
          <Plug className="h-4 w-4 text-cyan-400" />
          <h2 className="text-[15px] font-semibold">Free key — 2-minute signup</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {FREE_KEY_CARDS.map((card) => (
            <Card key={card.id} card={card} s={services} onChange={update} />
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          <h2 className="text-[15px] font-semibold">Stored for builds — browser calls blocked (honest)</h2>
        </div>
        <p className="mb-3 text-[12px] text-muted-foreground">
          These providers refuse direct browser requests (CORS). Your key is stored and handed to the AI, which wires it
          through a tiny copy-paste Supabase Edge Function when a build needs it — nothing is silently faked.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {CORS_CARDS.map((card) => (
            <Card key={card.id} card={card} s={services} onChange={update} />
          ))}
        </div>
      </section>
    </div>
  );
}
