"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import { MAX_FILE_BYTES, MAX_TEXT } from "@/builds/b0_console/document-limits";
import type { CallDocument } from "@/builds/b0_console/documents";
import { deleteDocument } from "../actions";
import css from "./settings.module.css";

/** Works at once, without "Save settings". */
export function Documents({ documents }: { documents: CallDocument[] }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");

  const upload = (file: File) => start(async () => {
    setError("");
    if (file.size > MAX_FILE_BYTES) return setError("The file is larger than 4 MB");
    const response = await fetch(`/b0_console/settings/documents?name=${encodeURIComponent(file.name)}`, {
      method: "PUT", headers: { "content-type": "application/octet-stream" }, body: file,
    }).catch(() => null);
    const answer = await response?.json().catch(() => null);
    if (!response?.ok) return setError(answer?.error ?? "The document could not be saved");
    router.refresh();
  });
  const remove = (id: string) => start(async () => {
    setError("");
    try { await deleteDocument(id); } catch { setError("The document could not be removed"); }
  });
  const used = documents.reduce((sum, d) => sum + d.text.length, 0);

  return (
    <div className={css.documents}>
      <h3>{t("Policy documents")}</h3>
      <p>{t("The agent answers questions from these. Upload only what a customer may hear: the text goes to the AI provider with every call. No contracts, passwords or personal data.")}</p>
      {documents.map((d) => (
        <div key={d.id} className={css.document}>
          <details>
            <summary>{d.name}</summary>
            <pre>{d.text}</pre>
          </details>
          <button type="button" disabled={busy} onClick={() => remove(d.id)}>{t("Remove")}</button>
        </div>
      ))}
      <label>{t("Add a document (PDF, Word or text, up to 4 MB)")}
        <input type="file" accept=".pdf,.docx,.txt,.md" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) upload(file); }} />
      </label>
      <p role="status">{busy ? t("Working…") : error ? t.stored(error) : documents.length > 0 && t("{n}% of the space for documents is used. Open a document to check what the agent reads.", { n: Math.ceil((used / MAX_TEXT) * 100) })}</p>
    </div>
  );
}
