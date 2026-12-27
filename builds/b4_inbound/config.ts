import "server-only";
import { db } from "@/shared/db";
import type { Rule } from "./calc";
import type { Lang } from "./texts";

export type Campaign = { id: string; key: string; city: string; country: string; language: string };

/** The given campaign, or the first real one. A new city is a new row in core.campaign. */
export async function getCampaign(key?: string): Promise<Campaign | undefined> {
  const sql = db("b4_inbound");
  const [campaign] = await sql<Campaign[]>`
    select id, key, city, country, language from core.campaign
     where active and ${key ? sql`key = ${key}` : sql`config->>'is_sample' is distinct from 'true'`}
     order by created_at limit 1`;
  return campaign;
}

export async function getRule(country: string): Promise<Rule> {
  const [rule] = await db("b4_inbound")<Rule[]>`
    select year, lunch_value_eur::float8 as "lunchValue", top_up_eur::float8 as "topUp",
           flat_tax::float8 as "flatTax", solidarity::float8 as solidarity,
           raise_net_share::float8 as "raiseNetShare", employer_social::float8 as "employerSocial",
           work_weeks as "workWeeks", sources
      from b4_inbound.tax_rule where country = ${country} and shown_from <= current_date
     order by year desc limit 1`;
  if (!rule) throw new Error(`No tax rule for ${country}: add a row to b4_inbound.tax_rule`);
  return rule;
}

export type Prices = { min: number; max: number };
export async function getPrices(campaignId: string): Promise<Prices> {
  const [{ brand }] = await db("b4_inbound")<{ brand: { meal_price_min_eur: number; meal_price_max_eur: number } }[]>`
    select core.get_setting(${campaignId}, 'brand') as brand`;
  return { min: brand.meal_price_min_eur, max: brand.meal_price_max_eur };
}

/** Headline and intro for one persona. Unknown personas, and ones without a row, get the default. */
export async function getCopy(lang: Lang, persona = "default") {
  const [copy] = await db("b4_inbound")<{ headline: string; intro: string }[]>`
    select headline, intro from b4_inbound.persona_copy
     where language = ${lang} and persona in (${persona}, 'default')
     order by persona = 'default' limit 1`;
  return copy;
}

export async function getRoles(lang: Lang) {
  return db("b4_inbound")<{ key: string; label: string }[]>`
    select v.key, coalesce(c.label, v.label) as label from core.vocab v
      left join b4_inbound.persona_copy c on c.persona = v.key and c.language = ${lang}
     where v.kind = 'persona' and v.active order by 2`;
}
