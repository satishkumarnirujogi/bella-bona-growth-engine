import "server-only";
import { db } from "@/shared/db";
import type { ProviderSetting } from "./providers";

export const sql = () => db("b3_creative");

export type Format = "static" | "carousel" | "video" | "audio";
export const FORMATS: Format[] = ["static", "carousel", "video", "audio"];
export type Platform = "meta" | "linkedin";
type Words = Record<"image" | "voice" | "scene" | "spoken" | "soon" | "here", string>;

export type Kit = {
  colors: Record<"green" | "lime" | "ink" | "blush" | "white", string>;
  tone: string;
  claims: string[];
  served_cities: string[];
  allowed_numbers: string[];
  ctas: Record<string, string[]>;
  image_style: string;
  labels: Record<string, Words>;
  voices: Record<string, Record<"announcer" | "a" | "b", string>>;
  sizes: Record<Platform, Record<Format, [number, number]>>;
  mix: Record<Format, number>;
  clip_seconds: number; // 0 = no generated film clips, only moving pictures
  explore_share: number;
  batch: { max: number; limit: number; types: number }; // ads the page starts with as maximum, ads nobody can go above, types of ads per batch
  cost_usd: Record<Format, number>; // what one ad cost on average, for the estimate before a batch
};
/** Used until the kit has its own values. Costs were measured with Nano Banana 3 (2026-12-31), for audio worked out from its parts. */
const KIT_DEFAULTS: Pick<Kit, "batch" | "cost_usd"> = {
  batch: { max: 30, limit: 40, types: 10 },
  cost_usd: { static: 0.07, carousel: 0.15, video: 0.37, audio: 0.09 },
};
export type Campaign = { id: string; key: string; city: string; language: string };
export type Angle = {
  key: string; label: string; idea: string; look: string; layout: string; music: string; personas: string[]; formats: string[];
};
export type Persona = { key: string; label: string; cares_about: string[] };
export type Context = {
  campaign: Campaign; kit: Kit; brand: Record<string, unknown>; providers: ProviderSetting;
  angles: Angle[]; personas: Persona[];
  /** The kit's words for the campaign language. */
  words: Words; ctas: string[]; voices: Kit["voices"][string];
  /** "Bald in Nürnberg", or "In München" where the company already delivers. */
  place: string;
};

export async function listCampaigns(): Promise<Campaign[]> {
  return sql()<Campaign[]>`select id, key, city, language from core.campaign where active
    order by coalesce((config->>'is_sample')::boolean, false), created_at`;
}

export async function loadContext(campaignId: string): Promise<Context> {
  const db = sql();
  const [[row], angles, personas] = await Promise.all([
    db<(Campaign & { kit: Kit; brand: Record<string, unknown>; providers: ProviderSetting | null })[]>`
      select c.id, c.key, c.city, c.language, core.get_setting(c.id, 'brand') as brand, core.get_setting(c.id, 'providers') as providers,
             d.value || coalesce(o.value, '{}') as kit
        from core.campaign c
        join b3_creative.kit d on d.campaign_id is null
        left join b3_creative.kit o on o.campaign_id = c.id
       where c.id = ${campaignId}`,
    db<Angle[]>`select key, label, idea, look, layout, music, personas, formats from b3_creative.angle where active order by created_at, key`,
    db<Persona[]>`select key, label, coalesce(config->'cares_about', '[]') as cares_about from core.vocab where kind = 'persona' and active order by key`,
  ]);
  if (!row) throw new Error("This campaign does not exist");
  const { kit: saved, brand, providers, ...campaign } = row;
  const kit: Kit = { ...KIT_DEFAULTS, ...saved };
  const language = campaign.language.split("-")[0];
  const pick = <T,>(byLanguage: Record<string, T>, what: string): T => {
    const found = byLanguage[language];
    if (!found) throw new Error(`The brand kit has no ${what} for the language "${language}". Add them to b3_creative.kit.`);
    return found;
  };
  const words = pick(kit.labels, "labels");
  return {
    campaign, kit, brand, providers: providers ?? {}, angles, personas, words,
    ctas: pick(kit.ctas, "calls to action"), voices: pick(kit.voices, "voices"),
    place: (kit.served_cities.includes(campaign.city) ? words.here : words.soon).replace("{city}", campaign.city),
  };
}

/** The text that numbers in an ad are checked against. */
export const brandFacts = (ctx: Context) => JSON.stringify(ctx.brand) + ctx.kit.claims.join(" ");
