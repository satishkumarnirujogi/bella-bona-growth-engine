"use server";
import { db } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { addList, campaignOf, removeList, replaceList, type ListFile } from "@/builds/b1_leads/batches";
import { connect, disconnect, testConnection } from "@/builds/b1_leads/connections";
import { endRun, startCheckAgain, startRun, type BatchInput } from "@/builds/b1_leads/engine";
import { websiteOf } from "@/builds/b1_leads/evidence";
import { SERVICES } from "@/builds/b1_leads/services";
import { MAX_ROWS } from "@/builds/b1_leads/upload";

type Reply = { campaign?: string; source?: string; error?: string };
/** Next.js hides thrown messages in production, so a mistake comes back as text. */
async function answer(action: string, work: () => Promise<Reply>): Promise<Reply> {
  await requireStaff(`leads.${action}`);
  try { return await work(); } catch (error) {
    console.error("b1_leads: action failed", error);
    return { error: error instanceof Error ? error.message : "Something went wrong" };
  }
}
const whole = (value: unknown, min: number, max: number) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error("Check the number of companies and credits");
  return n;
};
const line = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const cleanRows = (rows: unknown) => (Array.isArray(rows) ? rows : []).slice(0, MAX_ROWS).map((r) => ({ name: line(r?.name, 200), domain: websiteOf(r?.domain) })).filter((r) => r.name);
const cleanFile = (file: ListFile): ListFile => ({ name: line(file?.name, 200), rows: cleanRows(file?.rows) });

export async function newBatch(city: string, input: BatchInput): Promise<Reply> {
  return answer("newBatch", async () => {
    const sql = db("b1_leads");
    const clean: BatchInput = {
      source: line(input.source, 40), keywords: line(input.keywords, 300), companies: whole(input.companies, 1, 200), credits: whole(input.credits, 1, 5000),
      ...(Array.isArray(input.terms) && { terms: input.terms.slice(0, 60).map((x) => line(x, 200)).filter(Boolean) }),
      ...(Array.isArray(input.rows) && { rows: cleanRows(input.rows) }),
    };
    const campaign = await campaignOf(sql, line(city, 100));
    const [open] = await sql`select 1 from core.run r join core.campaign c on c.id = r.campaign_id where c.key = ${campaign} and r.build = 'b1_leads' and r.status = 'running' and r.kind in ('find_leads','check_again')`;
    if (open) throw new Error("A batch is still open for this city. Continue it or end it first.");
    await startRun(sql, campaign, clean);
    return { campaign };
  });
}
export const checkAgain = async (campaign: string, companies: number, credits: number): Promise<Reply> => answer("checkAgain", async () => {
  await startCheckAgain(db("b1_leads"), String(campaign), { companies: whole(companies, 1, 200), credits: whole(credits, 1, 5000) });
  return { campaign };
});
export const endBatch = async (campaign: string): Promise<Reply> => answer("endBatch", async () => { await endRun(db("b1_leads"), String(campaign)); return { campaign }; });
export const newList = async (label: string, file: ListFile): Promise<Reply> => answer("newList", async () => ({ source: await addList(db("b1_leads"), line(label, 100), cleanFile(file)) }));
export const newListFile = async (source: string, file: ListFile): Promise<Reply> => answer("newListFile", async () => { await replaceList(db("b1_leads"), String(source), cleanFile(file)); return { source }; });
export const deleteList = async (source: string): Promise<Reply> => answer("deleteList", async () => { await removeList(db("b1_leads"), String(source)); return { source }; });

export const connectSource = async (source: string, access: Record<string, string>): Promise<Reply> => answer("connectSource", async () => {
  const fields = SERVICES[String(source)]?.fields;
  if (!fields) throw new Error("Unknown source");
  const clean = Object.fromEntries(fields.map((f) => [f.name, String(access?.[f.name] ?? "").trim()]));
  if (Object.values(clean).some((v) => v.length < 8 || v.length > 500)) throw new Error("Fill in every field");
  await connect(db("b1_leads"), source, clean);
  return { source };
});
export const testSource = async (source: string): Promise<Reply> => answer("testSource", async () => { await testConnection(db("b1_leads"), String(source)); return { source }; });
export const disconnectSource = async (source: string): Promise<Reply> => answer("disconnectSource", async () => { await disconnect(db("b1_leads"), String(source)); return { source }; });
