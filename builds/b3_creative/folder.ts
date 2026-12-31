import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { files } from "@/shared/files";
import { sql, type Campaign } from "./config";
import type { Brief, Copy } from "./write";
import type { Check } from "./check";
import { MAX_FILE, PART_SIZE } from "./zip";

export type Row = Pick<Brief, "persona" | "angle" | "hook" | "format" | "platform" | "batch" | "inspired_by"> & {
  key: string; made_by: string; copy: Copy; asset_paths: string[]; qc_status: string; qc_report: Check[]; content_hash: string | null; cost_usd: string;
};

export const adLink = (origin: string, campaignKey: string, ad: { key: string; platform: string; persona: string }) =>
  `${origin}/b4_inbound/${campaignKey}?${new URLSearchParams({ persona: ad.persona, utm_source: ad.platform, utm_medium: "paid_social", utm_campaign: campaignKey, utm_content: ad.key })}`;

export const loadAds = (campaignId: string) => sql()<Row[]>`
  select c.key, c.made_by, c.copy, c.asset_paths, c.qc_status, c.qc_report, c.content_hash, c.cost_usd,
         b.persona, b.angle, b.hook, b.format, b.platform, b.batch, b.inspired_by
    from b3_creative.creative c join b3_creative.brief b on b.id = c.brief_id
   where b.campaign_id = ${campaignId} and c.hidden_at is null -- without deleted ads and those that a newer one for the same brief has replaced
     and not exists (select 1 from b3_creative.creative n where n.brief_id = b.id and n.created_at > c.created_at and n.qc_status = 'passed')
   order by b.batch, b.format, b.angle, c.created_at`;

/** One line per ad, ready for the bulk upload of an ad platform. */
export function adsCsv(rows: Row[], campaignKey: string, origin: string): string {
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  const lines = rows.map((r) => [
    r.key, r.batch, r.format, r.platform, r.angle, r.persona, r.hook, r.copy.primary_text, r.copy.headline, r.copy.cta,
    adLink(origin, campaignKey, r), r.asset_paths.map((p) => basename(p)).join(" "), r.qc_status, r.made_by,
  ].map(cell).join(","));
  return "\uFEFF" + ["creative_key,batch,format,platform,angle,persona,hook,primary_text,headline,button,link,files,quality_check,made_by", ...lines].join("\r\n") + "\r\n";
}

export async function exportFolder(campaign: Campaign, folder: string): Promise<number> {
  const rows = (await loadAds(campaign.id)).filter((r) => r.qc_status === "passed");
  await mkdir(folder, { recursive: true });
  for (const path of rows.flatMap((r) => r.asset_paths)) await writeFile(join(folder, basename(path)), (await files("b3_creative").get(path)).bytes);
  await writeFile(join(folder, "creatives.csv"), adsCsv(rows, campaign.key, process.env.APP_URL ?? ""));
  await writeFile(join(folder, "creatives.json"), JSON.stringify(rows, null, 1));
  return rows.length;
}

const TYPES: Record<string, string> = { jpg: "image/jpeg", mp4: "video/mp4", mp3: "audio/mpeg" };

/** Moves finished ads between databases without paying for them again. Running it twice adds nothing. */
export async function importFolder(campaign: Campaign, folder: string): Promise<number> {
  const rows = JSON.parse(await readFile(join(folder, "creatives.json"), "utf8")) as Row[];
  for (const name of await missingFiles(campaign, rows)) await saveFile(campaign, name, await readFile(join(folder, name)));
  return saveAds(campaign, rows);
}

/** Names of the files that belong to ads which this database does not have yet. */
export async function missingFiles(campaign: Campaign, rows: Row[]): Promise<string[]> {
  if (!Array.isArray(rows) || rows.some((r) => !r?.key?.startsWith(`${campaign.key}_`) || !Array.isArray(r.asset_paths))) throw new Error(`This is not a folder of ads for ${campaign.city}`);
  const known = new Set((await sql()<{ key: string }[]>`select key from b3_creative.creative where key in ${sql()(rows.map((r) => r.key))}`).map((r) => r.key));
  return rows.filter((r) => !known.has(r.key)).flatMap((r) => r.asset_paths.map((p) => basename(p)));
}

function checkName(campaign: Campaign, name: string): string {
  const mimeType = TYPES[name.split(".").pop() ?? ""];
  if (!mimeType || !name.startsWith(`${campaign.key}_`)) throw new Error(`"${name}" is not a file of an ad for ${campaign.city}`);
  return mimeType;
}

export async function saveFile(campaign: Campaign, name: string, bytes: Uint8Array): Promise<string> {
  const mimeType = checkName(campaign, name);
  if (bytes.byteLength > MAX_FILE) throw new Error(`${name} is larger than 10 MB`);
  return files("b3_creative").put(campaign.key, name, { bytes, mimeType });
}

/** Takes a file in parts, sent in order. The last one puts them together. */
export async function savePart(campaign: Campaign, name: string, bytes: Uint8Array, part: number, parts: number): Promise<void> {
  if (!Number.isInteger(part) || !Number.isInteger(parts) || part < 0 || part >= parts || parts > Math.ceil(MAX_FILE / PART_SIZE)) throw new Error("This part of the file does not exist");
  if (parts === 1) return void (await saveFile(campaign, name, bytes));
  checkName(campaign, name);
  const store = files("b3_creative");
  if (part < parts - 1) return void (await store.put(campaign.key, `${name}.part${part}`, { bytes, mimeType: "application/octet-stream" }));
  const earlier = Array.from({ length: part }, (_, i) => `b3_creative/${campaign.key}/${name}.part${i}`);
  const before = await Promise.all(earlier.map(async (path) => (await store.get(path)).bytes));
  await saveFile(campaign, name, Buffer.concat([...before, bytes]));
  await Promise.all(earlier.map((path) => store.remove(path)));
}

/** Adds the ads of an exported folder. Their files must be saved first. */
export async function saveAds(campaign: Campaign, rows: Row[]): Promise<number> {
  const db = sql();
  const missing = new Set(await missingFiles(campaign, rows));
  const fresh = rows.filter((r) => r.asset_paths.some((p) => missing.has(basename(p))));
  for (const r of fresh) {
    const paths = r.asset_paths.map((p) => `b3_creative/${campaign.key}/${basename(p)}`);
    await db.begin(async (tx) => {
      // An ad for a brief that is already here replaces the older ad.
      const same = await tx<{ id: string }[]>`select id from b3_creative.brief where campaign_id = ${campaign.id} and batch = ${r.batch} and persona = ${r.persona}
        and angle = ${r.angle} and hook = ${r.hook} and format = ${r.format} and platform = ${r.platform} limit 1`;
      const [brief] = same.length ? same : await tx<{ id: string }[]>`insert into b3_creative.brief (campaign_id, batch, persona, angle, hook, format, platform, inspired_by)
        values (${campaign.id}, ${r.batch}, ${r.persona}, ${r.angle}, ${r.hook}, ${r.format}, ${r.platform}, ${r.inspired_by}) returning id`;
      const [saved] = await tx<{ id: string }[]>`insert into b3_creative.creative (key, brief_id, made_by, copy, asset_paths, qc_status, qc_report, content_hash, cost_usd)
        values (${r.key}, ${brief.id}, ${r.made_by}, ${tx.json(r.copy)}, ${paths}, ${r.qc_status}, ${tx.json(r.qc_report)}, ${r.content_hash}, ${r.cost_usd}) returning id`;
      await tx`insert into core.approval (subject_type, subject_id, content_hash, title, preview) values ('creative', ${saved.id}, ${r.content_hash}, ${`${r.angle} (${r.format}, ${r.platform})`},
        ${tx.json({ hook: r.hook, text: r.copy.primary_text, headline: r.copy.headline, open: `/b3_creative/${r.key}` })})`;
      await tx`insert into core.event (type, campaign_id, summary, data) values ('creative.ready', ${campaign.id}, ${`New ${r.format} ad: ${r.angle}`},
        ${tx.json({ creative_key: r.key, persona: r.persona, angle: r.angle, format: r.format })})`;
    });
  }
  return fresh.length;
}
