"use server";
import { revalidatePath } from "next/cache";
import { addBooking, cancelBooking, book, type BookingForm } from "@/builds/b2_outreach/booking";
import { startCall } from "@/builds/b2_outreach/call";
import { loadSettings } from "@/builds/b2_outreach/context";
import { draftSequence, type DraftOptions } from "@/builds/b2_outreach/draft";
import { handleEvents, leadsToDraft } from "@/builds/b2_outreach/events";
import { disconnect, saveClient } from "@/builds/b2_outreach/google";
import { sendEmail, sendTestToOurselves } from "@/builds/b2_outreach/mail";
import { editNote, markNote, writeNotes } from "@/builds/b2_outreach/notes";
import { editMessage, simulateSend } from "@/builds/b2_outreach/sequence";
import { atLocal } from "@/builds/b2_outreach/slots";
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

export async function listLeadsToDraft(campaignId: string, missingSteps: boolean): Promise<string[]> {
  await requireStaff();
  const { outreach } = await loadSettings(campaignId);
  return leadsToDraft(campaignId, outreach.top_n, missingSteps ? outreach.steps : undefined);
}

export async function draft(leadId: string, options: DraftOptions): Promise<Result> {
  await requireStaff("outreach.draft");
  return attempt(() => draftSequence(leadId, options));
}

export async function edit(messageId: string, subject: string | null, body: string): Promise<Result> {
  await requireStaff("outreach.edit");
  return attempt(() => editMessage(messageId, subject, body));
}

export async function send(leadId: string, messageId?: string): Promise<Result> {
  await requireStaff("outreach.send");
  return attempt(() => simulateSend(leadId, messageId));
}

async function readAppointment(form: FormData, campaignId: string): Promise<BookingForm & { starts_at: Date }> {
  const text = (name: string) => String(form.get(name) ?? "").trim().slice(0, 1000) || null;
  const [, day, hour] = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/.exec(text("starts_at") ?? "") ?? [];
  if (!day) throw new Error("Choose a date and time first");
  const people = text("people") ? Number(text("people")) : null;
  if (people !== null && !(Number.isInteger(people) && people > 0 && people < 100_000)) throw new Error("The number of people is not valid");
  const { timeZone } = await loadSettings(campaignId);
  return { kind: form.get("kind") === "demo" ? "demo" : "tasting", starts_at: new Date(atLocal(day, hour, timeZone)), people, food_wishes: text("food_wishes"), notes: text("notes") };
}

export async function saveAppointment(bookingId: string, campaignId: string, form: FormData): Promise<Result> {
  await requireStaff("outreach.saveAppointment");
  return attempt(async () => book(bookingId, await readAppointment(form, campaignId)));
}

/** An appointment that a colleague adds on the Calendar page, without a call. */
export async function addAppointment(campaignId: string, form: FormData): Promise<Result> {
  await requireStaff("outreach.addAppointment");
  return attempt(async () => addBooking(String(form.get("lead") ?? ""), await readAppointment(form, campaignId)));
}

export async function cancelAppointment(bookingId: string): Promise<Result> {
  await requireStaff("outreach.cancelAppointment");
  return attempt(() => cancelBooking(bookingId));
}

export async function writeConnectionNotes(campaignId: string): Promise<Result> {
  await requireStaff("outreach.writeConnectionNotes");
  return attempt(() => writeNotes(campaignId));
}

export async function changeNote(leadId: string, body: string): Promise<Result> {
  await requireStaff("outreach.changeNote");
  return attempt(() => editNote(leadId, body));
}

export async function tickNote(leadId: string, done: boolean): Promise<Result> {
  await requireStaff("outreach.tickNote");
  return attempt(() => markNote(leadId, done));
}

export async function saveGoogleClient(id: string, secret: string): Promise<Result> {
  await requireStaff("outreach.saveGoogleClient");
  return attempt(() => saveClient(String(id).trim(), String(secret).trim()));
}

export async function disconnectGoogle(): Promise<Result> {
  await requireStaff("outreach.disconnectGoogle");
  return attempt(disconnect);
}

export async function sendMail(messageId: string, address: string): Promise<Result> {
  await requireStaff("outreach.sendMail");
  return attempt(() => sendEmail(messageId, address));
}

export async function sendTest(messageId: string): Promise<Result> {
  await requireStaff("outreach.sendTest");
  return attempt(() => sendTestToOurselves(messageId));
}

export async function call(leadId: string, options: { language: string; persona: string; voice: string; requested: boolean }): Promise<{ callId?: string; error?: string }> {
  await requireStaff("outreach.call");
  try {
    return { callId: await startCall(leadId, options) };
  } catch (error) {
    console.error("could not start the call", error);
    return { error: error instanceof Error ? error.message : "Could not start the call" };
  }
}
