"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { decide } from "@/builds/b0_console/approvals";
import { removeDocument } from "@/builds/b0_console/documents";
import { readForm, saveSettings } from "@/builds/b0_console/settings";
import { requireStaff } from "@/shared/require-staff";

export async function review(ids: string[], approve: boolean, note: string): Promise<void> {
  await requireStaff("console.review");
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) throw new Error("Bad request");
  await decide(ids, approve === true ? "approved" : "rejected", await reviewer(), String(note ?? "").trim().slice(0, 1000) || null);
  revalidatePath("/messages");
  revalidatePath("/");
}

/** Next.js hides thrown messages in production, so a mistake in the form comes back as text. */
export async function save(_before: unknown, form: FormData): Promise<{ saved?: true; error?: string }> {
  await requireStaff("console.save");
  let settings;
  try { settings = readForm(form); } catch (error) { return { error: (error as Error).message }; }
  try {
    await saveSettings(settings);
  } catch (error) {
    console.error("settings not saved", error);
    return { error: "The settings could not be saved" };
  }
  revalidatePath("/b0_console/settings");
  return { saved: true };
}

export async function deleteDocument(id: string): Promise<void> {
  await requireStaff("console.deleteDocument");
  await removeDocument(String(id));
  revalidatePath("/b0_console/settings");
}

/** The name typed at sign-in. Everyone shares one password, so this is a label and not proof of identity. */
async function reviewer(): Promise<string> {
  const basic = (await headers()).get("authorization")?.replace(/^Basic /, "") ?? "";
  return Buffer.from(basic, "base64").toString("utf8").split(":")[0].trim().slice(0, 80) || "staff";
}
