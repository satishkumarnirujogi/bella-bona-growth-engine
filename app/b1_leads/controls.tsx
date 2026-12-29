"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/app/language/client";
import { endBatch } from "./actions";
import styles from "./leads.module.css";

type Reply = { done?: boolean; message?: string; error?: string };

/** Works through the open run step by step while the page is open. `go` starts at once, after a batch was made. */
export function Controls({ campaign, running, go }: { campaign: string; running: boolean; go: boolean }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const stop = useRef(false), started = useRef(false);
  const say = (line: string) => setLog((lines) => [line, ...lines].slice(0, 200));
  const call = async (query = ""): Promise<Reply> =>
    (await fetch(`/b1_leads/run?campaign=${encodeURIComponent(campaign)}${query}`, { method: "POST" })).json();

  async function run() {
    setBusy(true);
    stop.current = false;
    try {
      for (let failures = 0; !stop.current; ) {
        const reply = await call().catch((e): Reply => ({ error: String(e) }));
        say(reply.error ? `Problem: ${reply.error}` : (reply.message ?? ""));
        failures = reply.error ? failures + 1 : 0;
        if (reply.done || failures === 3) break;
        router.refresh();
      }
    } finally {
      setBusy(false);
      router.refresh();
    }
  }
  async function once(work: () => Promise<Reply>) {
    setBusy(true);
    const reply = await work().catch((e): Reply => ({ error: String(e) }));
    if (reply.error || reply.message) say(reply.error ? `Problem: ${reply.error}` : reply.message!);
    setBusy(false);
    router.refresh();
  }
  useEffect(() => {
    if (!go || !running || started.current) return;
    started.current = true;
    router.replace(`/b1_leads?campaign=${encodeURIComponent(campaign)}`, { scroll: false });
    void run();
  });

  return (
    <section>
      <div className={styles.actions}>
        {(running || busy) && <button className={styles.primary} onClick={run} disabled={busy}>{busy ? t("Working…") : t("Continue the run")}</button>}
        {busy && <button onClick={() => { stop.current = true; }}>{t("Pause")}</button>}
        {running && !busy && <button onClick={() => once(() => endBatch(campaign))}>{t("End it here")}</button>}
        <button onClick={() => once(() => call("&action=rescore"))} disabled={busy}>{t("Score again")}</button>
        <a className="button" href={`/b1_leads/csv?campaign=${encodeURIComponent(campaign)}`} download>{t("Download CSV")}</a>
      </div>
      {log.length > 0 && <ol className={styles.log} aria-live="polite">{log.map((line, i) => <li key={log.length - i}>{line.split(" · ").map(t.stored).join(" · ")}</li>)}</ol>}
    </section>
  );
}
