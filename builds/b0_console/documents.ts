import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/shared/db";
import { MAX_FILE_BYTES, MAX_TEXT } from "./document-limits";

/** Only the text is kept, because that is all the call agent can use. The file itself stays with whoever uploaded it. */
export type CallDocument = { id: string; name: string; added: string; text: string };

export async function loadDocuments(): Promise<CallDocument[]> {
  const [row] = await db("b0_console")<{ value: CallDocument[] }[]>`
    select value from core.setting where campaign_id is null and key = 'call_documents'`;
  return row?.value ?? [];
}

/** A mistake that the person can fix. Its message is shown to them. */
export class DocumentProblem extends Error {}

/** Reads a file and stores its text. A file with the same name replaces the earlier one. */
export async function addDocument(name: string, bytes: Uint8Array): Promise<void> {
  if (bytes.byteLength > MAX_FILE_BYTES) throw new DocumentProblem("The file is larger than 4 MB");
  const text = (await readText(name, bytes)).replace(/\0/g, "").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!/\p{L}{2}/u.test(text)) throw new DocumentProblem("No text was found in this file. A scanned document has to be saved with text first");
  await change((documents) => {
    const next = [...documents.filter((d) => d.name !== name), { id: randomUUID(), name, added: new Date().toISOString(), text }];
    // Cutting a policy off would hide rules without anybody noticing, so a long one is turned down.
    if (next.reduce((sum, d) => sum + d.text.length, 0) > MAX_TEXT) throw new DocumentProblem("The documents are too long together. Upload only the pages that matter in a call, or remove a document");
    return next;
  });
}

export async function removeDocument(id: string): Promise<void> {
  await change((documents) => documents.filter((d) => d.id !== id));
}

/** The row is locked, so that two uploads at the same time both stay. */
async function change(edit: (documents: CallDocument[]) => CallDocument[]): Promise<void> {
  await db("b0_console").begin(async (tx) => {
    await tx`insert into core.setting (key, value) values ('call_documents', '[]') on conflict (campaign_id, key) do nothing`;
    const [row] = await tx<{ value: CallDocument[] }[]>`
      select value from core.setting where campaign_id is null and key = 'call_documents' for update`;
    await tx`update core.setting set value = ${tx.json(edit(row.value))} where campaign_id is null and key = 'call_documents'`;
  });
}

async function readText(name: string, bytes: Uint8Array): Promise<string> {
  const type = name.split(".").at(-1)!.toLowerCase();
  if (type === "txt" || type === "md") return new TextDecoder().decode(bytes);
  if (type !== "pdf" && type !== "docx") throw new DocumentProblem("Only PDF, Word (.docx) and text files can be read");
  try {
    if (type === "pdf") {
      const { extractText } = await import("unpdf");
      return (await extractText(bytes, { mergePages: false })).text.join("\n\n");
    }
    const { default: mammoth } = await import("mammoth");
    return (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
  } catch (error) {
    console.error("document not read", error);
    throw new DocumentProblem("This file could not be read. It may be damaged or protected with a password");
  }
}
