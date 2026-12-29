"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import { SERVICES } from "@/builds/b1_leads/services";
import { connectSource, disconnectSource, testSource } from "./actions";
import styles from "./leads.module.css";

/** Explains what a service needs, leads to its key page and takes the key. */
export function ConnectDialog({ source, label, onClose, onUpload }: { source: string; label: string; onClose: () => void; onUpload?: () => void }) {
  const t = useT();
  const router = useRouter();
  const box = useRef<HTMLDialogElement>(null);
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [access, setAccess] = useState<Record<string, string>>({});
  const service = SERVICES[source];
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  // No form element: this window can open inside the batch form.
  const save = () => start(async () => {
    setError("");
    const reply = await connectSource(source, access).catch(() => ({ error: "Something went wrong" }));
    if (reply.error) return setError(reply.error);
    router.refresh();
    onClose();
  });
  return (
    <dialog ref={box} className={styles.dialog} onClose={onClose} aria-labelledby="connect-title">
      <h2 id="connect-title">{t("Connect {source}", { source: label })}</h2>
      <p>{t("{source} needs an account with API access.", { source: label })} {t(service.cost)}</p>
      <ol>
        <li><a className="button small" href={service.url} target="_blank" rel="noreferrer">{t("Open {source} and create a key", { source: label })}</a><div className={styles.muted}>{service.path}</div></li>
        <li>{t("Copy it and paste it here")}
          {service.fields.map((f) => (
            <label key={f.name}>{t(f.label)}<input type="password" autoComplete="off" value={access[f.name] ?? ""} onChange={(e) => setAccess({ ...access, [f.name]: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} /></label>
          ))}
        </li>
      </ol>
      <p className={styles.muted}>{t("The key is tested, then stored encrypted. Nobody can read it back here.")} {t("This connection follows the service's documentation and has not been tried with a real account yet.")}</p>
      {error && <p role="alert">{t.stored(error)}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={save} disabled={busy || service.fields.some((f) => !access[f.name]?.trim())}>{busy ? t("Checking…") : t("Connect")}</button>
        {onUpload && <button type="button" onClick={onUpload}>{t("Upload an exported list instead")}</button>}
        <button type="button" className={styles.quiet} onClick={onClose}>{t("Cancel")}</button>
      </div>
    </dialog>
  );
}

export function ConnectionButtons({ source, label, connected }: { source: string; label: string; connected: boolean }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  const run = (work: typeof testSource, good: string) => start(async () => {
    const reply = await work(source).catch(() => ({ error: "Something went wrong" }));
    setNote(reply.error ? t.stored(reply.error) : good);
    router.refresh();
  });
  return (
    <div className={styles.actions}>
      <button className={connected ? undefined : styles.primary} disabled={busy} onClick={() => { setNote(""); setOpen(true); }}>{connected ? t("Replace the key") : t("Connect")}</button>
      {connected && <button disabled={busy} onClick={() => run(testSource, t("The connection works."))}>{t("Test")}</button>}
      {connected && <button disabled={busy} onClick={() => run(disconnectSource, "")}>{t("Disconnect")}</button>}
      <span role="status">{note}</span>
      {open && <ConnectDialog source={source} label={label} onClose={() => setOpen(false)} />}
    </div>
  );
}
