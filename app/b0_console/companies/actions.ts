"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { addNote, addTask, moveStage, saveNextStep, setTaskDone } from "@/builds/b0_console/companies";
import { requireStaff } from "@/shared/require-staff";

const id = (value: unknown) => {
  if (typeof value !== "string" || !/^[0-9a-f-]{36}$/i.test(value)) throw new Error("Bad request");
  return value;
};
const text = (form: FormData, key: string, max: number) => String(form.get(key) ?? "").trim().slice(0, max) || null;
const day = (form: FormData) => {
  const value = text(form, "day", 10);
  if (value && (!/^\d{4}-\d\d-\d\d$/.test(value) || Number.isNaN(Date.parse(value)))) throw new Error("Bad request");
  return value;
};
const refresh = () => { for (const path of ["/b0_console", "/messages"]) revalidatePath(path, "layout"); revalidatePath("/"); };

export async function move(leadId: string, stage: string): Promise<void> {
  await requireStaff("console.move");
  await moveStage(id(leadId), String(stage));
  refresh();
}

export async function nextStep(leadId: string, form: FormData): Promise<void> {
  await requireStaff("console.nextStep");
  await saveNextStep(id(leadId), text(form, "step", 300), day(form));
  refresh();
}

export async function task(leadId: string, form: FormData): Promise<void> {
  await requireStaff("console.task");
  const title = text(form, "title", 300);
  if (title) await addTask(id(leadId), title, day(form));
  refresh();
}

export async function finish(taskId: string, done: boolean): Promise<void> {
  await requireStaff("console.finish");
  await setTaskDone(id(taskId), done === true);
  refresh();
}

export async function note(leadId: string, form: FormData): Promise<void> {
  await requireStaff("console.note");
  const body = text(form, "body", 4000);
  if (body) await addNote(id(leadId), body, await author());
  refresh();
}

/** The name typed at sign-in. Everyone shares one password, so this is a label and not proof of identity. */
async function author(): Promise<string> {
  const basic = (await headers()).get("authorization")?.replace(/^Basic /, "") ?? "";
  return Buffer.from(basic, "base64").toString("utf8").split(":")[0].trim().slice(0, 80) || "staff";
}
