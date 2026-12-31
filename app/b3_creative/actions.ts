"use server";
import { revalidatePath } from "next/cache";
import { addAngle } from "@/builds/b3_creative/angles";
import { openBriefs, planBatch, saveResults, simulateWeek, type Wish } from "@/builds/b3_creative/batch";
import { editCaption } from "@/builds/b3_creative/caption";
import { listCampaigns } from "@/builds/b3_creative/config";
import { missingFiles, saveAds, type Row } from "@/builds/b3_creative/folder";
import { hideAd } from "@/builds/b3_creative/gallery";
import { requireStaff } from "@/shared/require-staff";

// Next.js hides thrown messages in production, so expected failures come back as text.
type Result<T> = { value: T; error?: undefined } | { error: string; value?: undefined };
async function attempt<T>(action: string, work: () => Promise<T>): Promise<Result<T>> {
  await requireStaff(`creative.${action}`);
  try {
    return { value: await work() };
  } catch (error) {
    console.error("creative action failed", error);
    return { error: error instanceof Error ? error.message : "Something went wrong" };
  } finally {
    revalidatePath("/b3_creative", "layout");
  }
}

export const plan = async (campaignId: string, types: Wish[]) => attempt("plan", async () => (await planBatch(campaignId, types)).briefs);
export const unfinished = async (campaignId: string) => attempt("unfinished", () => openBriefs(campaignId));
export const simulate = async (campaignId: string) => attempt("simulate", () => simulateWeek(campaignId));
export const importResults = async (campaignId: string, csv: string) => attempt("importResults", () => saveResults(campaignId, csv));
export const newAngle = async (angle: { label: string; idea: string; look: string; layout: string }) => attempt("newAngle", () => addAngle(angle));

export const saveCaption = async (key: string, text: string, headline: string) => attempt("saveCaption", () => editCaption(key, text, headline));
export const deleteAd = async (key: string) => attempt("deleteAd", () => hideAd(key, true));
export const restoreAd = async (key: string) => attempt("restoreAd", () => hideAd(key, false));

async function city(campaignId: string) {
  const campaign = (await listCampaigns()).find((c) => c.id === campaignId);
  if (!campaign) throw new Error("This city does not exist");
  return campaign;
}
export const filesToLoad = async (campaignId: string, rows: Row[]) => attempt("filesToLoad", async () => missingFiles(await city(campaignId), rows));
export const loadAdsFrom = async (campaignId: string, rows: Row[]) => attempt("loadAdsFrom", async () => saveAds(await city(campaignId), rows));
