/**
 * Google services connection (Phase 18) — Gmail + Google Calendar.
 *
 * 100% serverless & free: uses Google Identity Services token flow directly in the
 * browser. The user creates a free OAuth Client ID once in Google Cloud Console
 * (no billing needed), pastes it here, and clicks Connect — Google shows its own
 * consent popup and hands back a short-lived access token that never leaves the browser.
 */

const STORAGE_KEY = "aun.google.v1";

export interface GoogleSettings {
  clientId: string;
  /** Last granted access token (short-lived, ~1h) */
  accessToken: string;
  /** Epoch ms when the token expires */
  expiresAt: number;
  /** Email of the connected account (fetched after connect) */
  email: string;
}

const EMPTY: GoogleSettings = { clientId: "", accessToken: "", expiresAt: 0, email: "" };

export const GOOGLE_SCOPES =
  "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/userinfo.email";

export function loadGoogle(): GoogleSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<GoogleSettings>) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

export function saveGoogle(settings: GoogleSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error("[google] persist failed", err);
  }
}

export function googleConnected(): boolean {
  const s = loadGoogle();
  return Boolean(s.accessToken) && s.expiresAt > Date.now() + 60_000;
}

export function disconnectGoogle(): void {
  const s = loadGoogle();
  saveGoogle({ ...s, accessToken: "", expiresAt: 0, email: "" });
}

interface TokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

interface GoogleGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (resp: { access_token?: string; expires_in?: number; error?: string }) => void;
      }) => TokenClient;
    };
  };
}

let gisLoaded: Promise<void> | null = null;

function loadGisScript(): Promise<void> {
  if (gisLoaded) return gisLoaded;
  gisLoaded = new Promise((resolve, reject) => {
    if ((window as { google?: GoogleGlobal }).google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoaded = null;
      reject(new Error("Could not load Google sign-in script — check your internet"));
    };
    document.head.appendChild(script);
  });
  return gisLoaded;
}

/** Opens the Google consent popup and stores the granted token. Resolves with the account email. */
export async function connectGoogle(clientId: string): Promise<string> {
  if (!clientId.trim()) throw new Error("Paste your OAuth Client ID first");
  await loadGisScript();
  const oauth2 = (window as { google?: GoogleGlobal }).google?.accounts?.oauth2;
  if (!oauth2) throw new Error("Google sign-in library failed to initialize");

  const token = await new Promise<{ access_token: string; expires_in: number }>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: GOOGLE_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error ?? "Google sign-in was cancelled"));
        } else {
          resolve({ access_token: resp.access_token, expires_in: resp.expires_in ?? 3600 });
        }
      },
    });
    client.requestAccessToken({ prompt: "consent" });
  });

  let email = "";
  try {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    if (res.ok) email = ((await res.json()) as { email?: string }).email ?? "";
  } catch {
    // email is cosmetic — connection still works
  }

  saveGoogle({
    clientId: clientId.trim(),
    accessToken: token.access_token,
    expiresAt: Date.now() + token.expires_in * 1000,
    email,
  });
  return email;
}

function authHeaders(): Record<string, string> {
  const s = loadGoogle();
  if (!s.accessToken || s.expiresAt <= Date.now()) {
    throw new Error("Google session expired — reconnect in Settings (tokens last ~1 hour)");
  }
  return { Authorization: `Bearer ${s.accessToken}`, "Content-Type": "application/json" };
}

/** Lists upcoming calendar events (next `days` days, max 15). */
export async function calendarListEvents(days = 7): Promise<string> {
  const now = new Date();
  const max = new Date(now.getTime() + days * 86_400_000);
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(now.toISOString())}&timeMax=${encodeURIComponent(max.toISOString())}&singleEvents=true&orderBy=startTime&maxResults=15`;
  const res = await fetch(url, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Calendar error ${res.status}`);
  const data = (await res.json()) as {
    items?: { summary?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }; location?: string }[];
  };
  const items = data.items ?? [];
  if (items.length === 0) return `No events in the next ${days} days.`;
  return items
    .map((e) => `- ${e.summary ?? "(no title)"} — ${e.start?.dateTime ?? e.start?.date ?? "?"}${e.location ? ` @ ${e.location}` : ""}`)
    .join("\n");
}

/** Creates a calendar event. Times are ISO strings (e.g. 2026-07-24T15:00:00). */
export async function calendarCreateEvent(
  title: string,
  startIso: string,
  endIso: string,
  description?: string,
): Promise<string> {
  const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      summary: title,
      description: description ?? "",
      start: { dateTime: startIso },
      end: { dateTime: endIso },
    }),
  });
  if (!res.ok) throw new Error(`Event creation failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { htmlLink?: string };
  return `Event "${title}" created${data.htmlLink ? ` — ${data.htmlLink}` : ""}`;
}

/** Lists recent Gmail messages (subject + from + snippet, max 10). */
export async function gmailListRecent(query?: string): Promise<string> {
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10${query ? `&q=${encodeURIComponent(query)}` : ""}`;
  const listRes = await fetch(listUrl, { headers: authHeaders() });
  if (!listRes.ok) throw new Error(`Gmail error ${listRes.status}`);
  const list = (await listRes.json()) as { messages?: { id: string }[] };
  const ids = (list.messages ?? []).slice(0, 10);
  if (ids.length === 0) return "No messages found.";

  const details = await Promise.all(
    ids.map(async ({ id }) => {
      const res = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers: authHeaders() },
      );
      if (!res.ok) return null;
      const msg = (await res.json()) as { snippet?: string; payload?: { headers?: { name: string; value: string }[] } };
      const header = (name: string) => msg.payload?.headers?.find((h) => h.name === name)?.value ?? "";
      return `- From: ${header("From")} | ${header("Date")}\n  Subject: ${header("Subject")}\n  ${msg.snippet ?? ""}`;
    }),
  );
  return details.filter(Boolean).join("\n");
}

/** Sends an email from the connected Gmail account. */
export async function gmailSend(to: string, subject: string, body: string): Promise<string> {
  const mime = [`To: ${to}`, `Subject: ${subject}`, 'Content-Type: text/plain; charset="UTF-8"', "", body].join("\r\n");
  const raw = btoa(unescape(encodeURIComponent(mime))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ raw }),
  });
  if (!res.ok) throw new Error(`Send failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return `Email sent to ${to}.`;
}
