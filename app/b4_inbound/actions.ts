"use server";
import { headers } from "next/headers";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { sendProposal } from "@/builds/b4_inbound/followup";
import { submit } from "@/builds/b4_inbound/submit";
import { UUID } from "@/builds/b4_inbound/validate";
import { requireStaff } from "@/shared/require-staff";

/** Public. Everything in the argument is checked in validate.ts. */
export async function submitForm(raw: unknown) {
  const ip = (await headers()).get("x-real-ip") ?? "local"; // Vercel sets this header itself
  const result = await submit(raw, ip);
  if ("id" in result) after(() => sendProposal(result.id));
  return result;
}

/** Staff only: send a follow-up email that failed, or that waited for the mail login. */
export async function resendEmail(form: FormData) {
  await requireStaff();
  const id = String(form.get("id"));
  if (UUID.test(id)) await sendProposal(id);
  revalidatePath("/b4_inbound/inbox");
}
