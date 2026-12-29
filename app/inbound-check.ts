import "server-only";
import { checkInbound } from "@/builds/b1_leads/engine";
import { pickProviders } from "@/builds/b1_leads/providers";
import { db } from "@/shared/db";

/** Joins two builds, so it lies outside both: the lead engine looks up the companies that the lead magnet announced as `inbound.submitted`. */
export async function checkInboundCompanies(): Promise<void> {
  try {
    await checkInbound(db("b1_leads"), pickProviders);
  } catch (error) {
    console.error("inbound company check failed", error instanceof Error ? error.message : "unknown"); // the event stays open and is tried again
  }
}
