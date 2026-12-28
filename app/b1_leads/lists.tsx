"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import type { ListFile, Source } from "@/builds/b1_leads/batches";
import { MAX_ROWS, parseCompanies } from "@/builds/b1_leads/upload";
import { deleteList, newList, newListFile } from "./actions";
import styles from "./leads.module.css";

/** Reads a CSV file in the browser. Only the names and websites leave it. */
export function CsvInput({ label, file, onFile }: { label: string; file: ListFile | null; onFile: (file: ListFile | null) => void }) {
  const t = useT();
  const [error, setError] = useState("");
  return (
    <label>{label}
      <input type="file" accept=".csv,text/csv,text/plain" onChange={async (e) => {
        const f = e.target.files?.[0];
        setError("");
        onFile(null);
        if (!f) return;
        if (f.size > 20_000_000) return setError("The file is too large");
        const rows = parseCompanies(await f.text());
        if (rows.length) onFile({ name: f.name, rows }); else setError("No column with company names found. Its title should be Company or Name.");
      }} />
      {error ? <span role="alert">{t.stored(error)}</span> : (
        <span className={styles.muted}>
          {file ? t("{n} companies read, {m} with a website. Known ones are skipped.", { n: file.rows.length, m: file.rows.filter((r) => r.domain).length }) : t("It needs a column with the company name, and best one with the website.")}
          {file && file.rows.length >= MAX_ROWS && ` ${t("Only the first {n} companies are used.", { n: t.number(MAX_ROWS) })}`}
        </span>
      )}
    </label>
  );
}

/** A label and its file, saved together. */
export function AddList({ onSaved }: { onSaved?: (key: string) => void }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [label, setLabel] = useState("");
  const [file, setFile] = useState<ListFile | null>(null);
  const [round, setRound] = useState(0);
  const [error, setError] = useState("");
  const save = () => start(async () => {
    setError("");
    const reply = await newList(label, file!).catch(() => ({ error: "Something went wrong", source: undefined }));
    if (reply.error) return setError(reply.error);
    setLabel(""); setFile(null); setRound(round + 1);
    router.refresh();
    onSaved?.(reply.source!);
  });
  return (
    <div className={styles.batch}>
      <div className={styles.fields}>
        <label>{t("Label")}<input value={label} maxLength={60} placeholder={t("For example: Trade fair visitors")} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} /></label>
        <CsvInput key={round} label={t("CSV file")} file={file} onFile={setFile} />
      </div>
      <p className={styles.muted}>{t("Export the companies from any tool as a CSV file. Only company names and websites are saved, nothing else from the file.")}</p>
      {error && <p role="alert">{t.stored(error)}</p>}
      <div className={styles.actions}><button type="button" className={onSaved ? undefined : styles.primary} disabled={busy || !file || label.trim().length < 2} onClick={save}>{busy ? t("Working…") : t("Save list")}</button></div>
    </div>
  );
}

/** Replace the file of a list, or remove the list. */
export function ListActions({ list, onRemoved }: { list: Source; onRemoved?: () => void }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [mode, setMode] = useState<"" | "file" | "remove">(list.ready ? "" : "file");
  const [file, setFile] = useState<ListFile | null>(null);
  const [error, setError] = useState("");
  const run = (work: () => ReturnType<typeof deleteList>, done?: () => void) => start(async () => {
    setError("");
    const reply = await work().catch(() => ({ error: "Something went wrong" }));
    if (reply.error) return setError(reply.error);
    setMode(""); setFile(null);
    done?.();
    router.refresh();
  });
  return (
    <div className={styles.batch}>
      {mode === "file" && <CsvInput label={t("CSV file")} file={file} onFile={setFile} />}
      {mode === "remove" && <p>{t("Remove \"{label}\" and its file? Companies already found with it stay on your list.", { label: list.label })}</p>}
      {error && <p role="alert">{t.stored(error)}</p>}
      <div className={styles.actions}>
        {mode === "file" && <button type="button" disabled={busy || !file} onClick={() => run(() => newListFile(list.key, file!))}>{t("Save file")}</button>}
        {mode === "" && <button type="button" onClick={() => setMode("file")}>{t("Replace file")}</button>}
        {mode === "remove"
          ? <button type="button" disabled={busy} onClick={() => run(() => deleteList(list.key), onRemoved)}>{t("Yes, remove it")}</button>
          : <button type="button" className={styles.quiet} disabled={busy} onClick={() => setMode("remove")}>{t("Remove list")}</button>}
        {(mode === "remove" || (mode === "file" && list.ready)) && <button type="button" className={styles.quiet} onClick={() => { setMode(list.ready ? "" : "file"); setFile(null); }}>{t("Cancel")}</button>}
      </div>
    </div>
  );
}
