"use server";
import { revalidatePath } from "next/cache";
import { addAngle } from "@/builds/b3_creative/angles";
import { openBriefs, planBatch, saveResults, simulateWeek, type Wish } from "@/builds/b3_creative/batch";
import { listCampaigns } from "@/builds/b3_creative/config";
import { missingFiles, saveAds, type Row } from "@/builds/b3_creative/folder";
import { requireStaff } from "@/shared/require-staff";

// Next.js hides thrown messages in production, so expected failures come back as text.
type Result<T> = { value: T; error?: undefined } | { error: string; value?: undefined };
async function attempt<T>(work: () => Promise<T>): Promise<Result<T>> {
  await requireStaff();
  try {
    return { value: await work() };
  } catch (error) {
    console.error("creative action failed", error);
    return { error: error instanceof Error ? error.message : "Something went wrong" };
  } finally {
    revalidatePath("/b3_creative", "layout");
  }
}

export const plan = async (campaignId: string, types: Wish[]) => attempt(async () => (await planBatch(campaignId, types)).briefs);
export const unfinished = async (campaignId: string) => attempt(() => openBriefs(campaignId));
export const simulate = async (campaignId: string) => attempt(() => simulateWeek(campaignId));
export const importResults = async (campaignId: string, csv: string) => attempt(() => saveResults(campaignId, csv));
export const newAngle = async (angle: { label: string; idea: string; look: string; layout: string }) => attempt(() => addAngle(angle));

async function city(campaignId: string) {
  const campaign = (await listCampaigns()).find((c) => c.id === campaignId);
  if (!campaign) throw new Error("This city does not exist");
  return campaign;
}
export const filesToLoad = async (campaignId: string, rows: Row[]) => attempt(async () => missingFiles(await city(campaignId), rows));
export const loadAdsFrom = async (campaignId: string, rows: Row[]) => attempt(async () => saveAds(await city(campaignId), rows));
