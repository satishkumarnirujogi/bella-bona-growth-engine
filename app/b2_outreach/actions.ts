"use server";
import { revalidatePath } from "next/cache";
import { startCall } from "@/builds/b2_outreach/call";
import { loadSettings } from "@/builds/b2_outreach/context";
import { draftSequence, type DraftOptions } from "@/builds/b2_outreach/draft";
import { handleEvents, leadsToDraft } from "@/builds/b2_outreach/events";
import { editMessage, simulateSend } from "@/builds/b2_outreach/sequence";
import { sendTestToOurselves } from "@/builds/b2_outreach/test-mail";
import { requireStaff } from "@/shared/require-staff";

// Next.js hides thrown messages in production, so expected failures come back as text.
type Result = { error?: string };
async function attempt(work: () => Promise<unknown>): Promise<Result> {
  try {
    await work();
    return {};
  } catch (error) {
    console.error("outreach action failed", error);
    return { error: error instanceof Error ? error.message : "Something went wrong" };
  } finally {
    revalidatePath("/b2_outreach", "layout");
  }
}

export async function syncEvents(): Promise<number> {
  await requireStaff();
  return handleEvents();
}

export async function listLeadsToDraft(campaignId: string): Promise<string[]> {
  await requireStaff();
  const { outreach } = await loadSettings(campaignId);
  return leadsToDraft(campaignId, outreach.top_n);
}

export async function draft(leadId: string, options: DraftOptions): Promise<Result> {
  await requireStaff();
  return attempt(() => draftSequence(leadId, options));
}

export async function edit(messageId: string, subject: string | null, body: string): Promise<Result> {
  await requireStaff();
  return attempt(() => editMessage(messageId, subject, body));
}

export async function send(leadId: string, messageId?: string): Promise<Result> {
  await requireStaff();
  return attempt(() => simulateSend(leadId, messageId));
}

export async function sendTest(messageId: string): Promise<Result> {
  await requireStaff();
  return attempt(() => sendTestToOurselves(messageId));
}

export async function call(leadId: string, options: { language: string; persona: string; voice: string; requested: boolean }): Promise<{ callId?: string; error?: string }> {
  await requireStaff();
  try {
    return { callId: await startCall(leadId, options) };
  } catch (error) {
    console.error("could not start the call", error);
    return { error: error instanceof Error ? error.message : "Could not start the call" };
  }
}
