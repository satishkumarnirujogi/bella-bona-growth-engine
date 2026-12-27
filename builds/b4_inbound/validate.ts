// Turns whatever arrived from the browser into a clean submission, or says which field is wrong.
import type { Inputs } from "./calc";
import { LUNCH_NOW, type FieldError, type Lang } from "./texts";

export type Submission = {
  requestId: string;
  campaign: string;
  lang: Lang;
  inputs: Inputs;
  name: string;
  company: string;
  email: string;
  /** null for addresses like gmail.com, which say nothing about the company */
  domain: string | null;
  role: string | null;
  phone: string | null;
  lunchNow: (typeof LUNCH_NOW)[number] | null;
  emailConsent: boolean;
  callConsent: boolean;
  utm: Record<string, string>;
  isTest: boolean;
};

const FREEMAIL = new Set(
  `gmail.com googlemail.com gmx.de gmx.net gmx.at gmx.ch web.de t-online.de freenet.de arcor.de online.de 1und1.de
   outlook.com outlook.de hotmail.com hotmail.de live.com live.de msn.com yahoo.com yahoo.de ymail.com aol.com aol.de
   icloud.com me.com mac.com proton.me protonmail.com pm.me posteo.de mailbox.org tutanota.com tutanota.de tuta.io
   mail.de mail.com email.de vodafone.de kabelmail.de magenta.de zoho.com fastmail.com yandex.com hey.com`.split(/\s+/),
);
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

/** Names end up in an email, so links and line breaks are refused: nobody can use the form to send spam. */
function plainText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text.length < 2 || text.length > 100) return null;
  return /[<>\p{C}\u2028\u2029]|:\/\/|www\.|\.(com|net|org|info|io|ru|cn|xyz|top)\b/iu.test(text) ? null : text;
}
const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function validate(raw: unknown): { ok: Submission } | { error: FieldError } {
  if (typeof raw !== "object" || raw === null) return { error: "failed" };
  const r = raw as Record<string, unknown>;
  // "website" is hidden from people. Only bots fill it in.
  if (r.website || typeof r.requestId !== "string" || !UUID.test(r.requestId) || typeof r.campaign !== "string") {
    return { error: "failed" };
  }
  const i = (r.inputs ?? {}) as Record<string, unknown>;
  if (!inRange(i.headcount, 1, 100_000) || !Number.isInteger(i.headcount)) return { error: "headcount" };
  if (!inRange(i.days, 1, 5) || !inRange(i.participation, 0.05, 1) || !inRange(i.price, 3, 30) || !inRange(i.subsidy, 0.1, 30)) {
    return { error: "input" };
  }
  const name = plainText(r.name);
  if (!name) return { error: "name" };
  const company = plainText(r.company);
  if (!company) return { error: "company" };
  const email = typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
  if (email.length > 200 || !/^[a-z0-9._%+-]+@([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(email)) return { error: "email" };
  const typed = typeof r.phone === "string" && r.phone.trim() ? r.phone.trim() : null;
  const callConsent = r.callConsent === true;
  if (callConsent && !(typed && /^\+?[\d\s()/.-]{6,30}$/.test(typed) && /(\d\D*){6}/.test(typed))) return { error: "phone" };
  const phone = callConsent ? typed : null; // a number is only needed, and only kept, for a call the person agreed to

  const domain = email.split("@")[1];
  const utm: Record<string, string> = {};
  for (const key of UTM) {
    const value = (r.utm as Record<string, unknown> | undefined)?.[key];
    if (typeof value === "string" && /^[\w .+-]{1,100}$/.test(value)) utm[key] = value;
  }
  return {
    ok: {
      requestId: r.requestId,
      campaign: r.campaign,
      lang: r.lang === "en" ? "en" : "de",
      inputs: { headcount: i.headcount, days: Math.round(i.days), participation: i.participation, price: i.price, subsidy: i.subsidy },
      name,
      company,
      email,
      domain: FREEMAIL.has(domain) ? null : domain,
      role: typeof r.role === "string" && r.role ? r.role : null,
      phone,
      lunchNow: LUNCH_NOW.find((option) => option === r.lunchNow) ?? null,
      emailConsent: r.emailConsent === true,
      callConsent,
      utm,
      isTest: r.isTest === true,
    },
  };
}
