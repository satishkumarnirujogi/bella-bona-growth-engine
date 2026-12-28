import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { sql } from "./context";

const SIGN_IN = "https://accounts.google.com/o/oauth2/v2/auth";
const OAUTH = "https://oauth2.googleapis.com";
export const CALENDAR_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const CALLBACK = "/b2_outreach/google/callback";

/** What the page shows when signing in did not work. */
export const PROBLEMS = {
  denied: "Google was not given access. Try again and allow it",
  expired: "This sign-in took too long or was started elsewhere. Try again",
  scope: "Tick the calendar box on Google's page, so that the app may see and change events",
  api: "Turn on the Google Calendar API in your Google Cloud project, wait a minute and try again",
  client: "Google did not accept the client ID or the client secret. Check both and save them again",
  failed: "Google could not be reached. Please try again",
} as const;
export type Problem = keyof typeof PROBLEMS;
export class SignInError extends Error { constructor(readonly problem: Problem) { super(PROBLEMS[problem]); } }

// Secrets are stored with AES-256-GCM. The key is made from this build's database password, which only the server has.
// If that password changes, the account has to be connected again.
function secretKey(): Buffer {
  const password = process.env.DATABASE_URL_B2_OUTREACH && new URL(process.env.DATABASE_URL_B2_OUTREACH).password;
  if (!password) throw new Error("DATABASE_URL_B2_OUTREACH holds no password, so secrets cannot be stored safely");
  return Buffer.from(hkdfSync("sha256", password, "", "b2_outreach.google_account", 32));
}
function seal(text: string): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}
function unseal(sealed: string): string {
  const raw = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), raw.subarray(0, 12)).setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

type Account = { client_id: string; client_secret: string; refresh_token: string | null; calendar: string | null };
const load = async () => (await sql()<Account[]>`select client_id, client_secret, refresh_token, calendar from b2_outreach.google_account`)[0] as Account | undefined;

/** Holds no secret, so a page may show it. */
export async function googleAccount(): Promise<{ ready: boolean; connected: boolean; calendar: string | null }> {
  const account = await load();
  return { ready: !!account, connected: !!account?.refresh_token, calendar: account?.calendar ?? null };
}

export async function saveClient(id: string, secret: string): Promise<void> {
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) throw new Error("The client ID ends in .apps.googleusercontent.com");
  if (!/^\S{10,200}$/.test(secret)) throw new Error("Paste the whole client secret");
  await sql()`insert into b2_outreach.google_account (client_id, client_secret) values (${id}, ${seal(secret)})
    on conflict (id) do update set client_id = excluded.client_id, client_secret = excluded.client_secret, refresh_token = null, calendar = null, updated_at = now()`;
}

/** Google's page where the person signs in and allows the calendar. */
export async function signInUrl(origin: string, state: string): Promise<string> {
  const account = await load();
  if (!account) throw new SignInError("client");
  return `${SIGN_IN}?${new URLSearchParams({
    client_id: account.client_id, redirect_uri: origin + CALLBACK, response_type: "code", scope: SCOPE, state,
    access_type: "offline", prompt: "consent", // both are needed to get lasting access
    ...(process.env.SMTP_USER && { login_hint: process.env.SMTP_USER }),
  })}`;
}

/** Exchanges the code from Google and keeps the access, but only after the calendar has answered. */
export async function finishSignIn(origin: string, code: string): Promise<void> {
  const account = await load();
  if (!account) throw new SignInError("client");
  const response = await askForToken(account, { grant_type: "authorization_code", code, redirect_uri: origin + CALLBACK });
  if (response.status === 401) throw new SignInError("client");
  if (!response.ok) throw new SignInError("failed");
  const { access_token, refresh_token, scope } = (await response.json()) as { access_token: string; refresh_token?: string; scope: string };
  if (!scope.split(" ").includes(SCOPE)) throw new SignInError("scope");
  if (!refresh_token) throw new SignInError("failed");
  const check = await fetch(`${CALENDAR_API}?maxResults=1`, { headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(8_000) });
  if (!check.ok) throw new SignInError(check.status === 403 ? "api" : "failed");
  const { summary } = (await check.json()) as { summary?: string };
  await sql()`update b2_outreach.google_account set refresh_token = ${seal(refresh_token)}, calendar = ${summary ?? null}, updated_at = now()`;
}

/** Forgets the access here and at Google. The client stays, so that connecting again is one click. */
export async function disconnect(): Promise<void> {
  const account = await load();
  await sql()`update b2_outreach.google_account set refresh_token = null, calendar = null, updated_at = now()`;
  if (account?.refresh_token) {
    await fetch(`${OAUTH}/revoke`, { method: "POST", body: new URLSearchParams({ token: unseal(account.refresh_token) }), signal: AbortSignal.timeout(8_000) })
      .catch((error) => console.error("Google access forgotten here, but not withdrawn at Google", error));
  }
}

let cached: { from: string; value: string; until: number } | null = null;

export async function accessToken(): Promise<string> {
  const account = await load();
  if (!account?.refresh_token) throw new Error("Google Calendar is not connected");
  if (cached?.from === account.refresh_token && cached.until > Date.now()) return cached.value;
  const response = await askForToken(account, { grant_type: "refresh_token", refresh_token: unseal(account.refresh_token) });
  if (!response.ok) {
    const { error } = (await response.json().catch(() => ({}))) as { error?: string };
    if (error !== "invalid_grant") throw new Error(`Google refused the sign-in (${response.status})`);
    // Withdrawn, or older than seven days while the Google project is in testing. The page then offers to connect again.
    await sql()`update b2_outreach.google_account set refresh_token = null, updated_at = now() where refresh_token = ${account.refresh_token}`;
    throw new Error("The access to Google Calendar has ended. Connect the account again on the Outreach page");
  }
  const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number };
  cached = { from: account.refresh_token, value: access_token, until: Date.now() + (expires_in - 60) * 1000 };
  return access_token;
}

const askForToken = (account: Account, body: Record<string, string>) => fetch(`${OAUTH}/token`, {
  method: "POST", signal: AbortSignal.timeout(8_000),
  body: new URLSearchParams({ ...body, client_id: account.client_id, client_secret: unseal(account.client_secret) }),
});
