"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { decide } from "@/builds/b0_console/approvals";
import { requireStaff } from "@/shared/require-staff";

export async function review(ids: string[], approve: boolean, note: string): Promise<void> {
  await requireStaff();
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) throw new Error("Bad request");
  await decide(ids, approve === true ? "approved" : "rejected", await reviewer(), String(note ?? "").trim().slice(0, 1000) || null);
  revalidatePath("/b0_console");
}

/** The name typed at sign-in. Everyone shares one password, so this is a label and not proof of identity. */
async function reviewer(): Promise<string> {
  const basic = (await headers()).get("authorization")?.replace(/^Basic /, "") ?? "";
  return Buffer.from(basic, "base64").toString("utf8").split(":")[0].trim().slice(0, 80) || "staff";
}
