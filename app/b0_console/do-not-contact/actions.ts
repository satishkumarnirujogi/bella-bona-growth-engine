"use server";
import { revalidatePath } from "next/cache";
import type { Text } from "@/app/language";
import { addCompany, addEntry, PICKABLE, removeEntry, toDomain } from "@/builds/b0_console/do-not-contact";
import { requireStaff } from "@/shared/require-staff";

const id = (value: unknown) => {
  if (typeof value !== "string" || !/^[0-9a-f-]{36}$/i.test(value)) throw new Error("Bad request");
  return value;
};
const reason = (form: FormData) => PICKABLE.find((key) => key === form.get("reason")) ?? "other";
const refresh = () => { for (const path of ["/b0_console", "/messages", "/b2_outreach", "/"]) revalidatePath(path, "layout"); };

/** Returns what is wrong with the form, if anything. */
export async function add(form: FormData): Promise<Text | null> {
  await requireStaff("console.add");
  const name = String(form.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const site = String(form.get("site") ?? "").trim().slice(0, 300);
  const domain = site ? toDomain(site) : null;
  if (!name) return "Write the name of the company";
  if (site && !domain) return "Write a web address like company.de";
  await addEntry({ name, domain, reason: reason(form) });
  refresh();
  return null;
}

export async function addLead(leadId: string, form: FormData): Promise<void> {
  await requireStaff("console.addLead");
  await addCompany(id(leadId), reason(form));
  refresh();
}

export async function remove(entryId: string): Promise<void> {
  await requireStaff("console.remove");
  await removeEntry(id(entryId));
  refresh();
}
