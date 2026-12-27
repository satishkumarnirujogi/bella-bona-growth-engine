"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import styles from "./leads.module.css";

type Reply = { done?: boolean; message?: string; error?: string };

export function Controls({ campaign, running }: { campaign: string; running: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const stop = useRef(false);
  const say = (line: string) => setLog((lines) => [line, ...lines].slice(0, 200));
  const call = async (query: string): Promise<Reply> =>
    (await fetch(`/b1_leads/run?campaign=${encodeURIComponent(campaign)}&${query}`, { method: "POST" })).json();

  async function run() {
    setBusy(true);
    stop.current = false;
    try {
      for (let failures = 0; !stop.current; ) {
        const reply = await call("start=1").catch((e): Reply => ({ error: String(e) }));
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
  async function rescore() {
    setBusy(true);
    const reply = await call("action=rescore").catch((e): Reply => ({ error: String(e) }));
    say(reply.error ? `Problem: ${reply.error}` : (reply.message ?? ""));
    setBusy(false);
    router.refresh();
  }

  return (
    <section>
      <div className={styles.actions}>
        <button onClick={run} disabled={busy}>{busy ? "Working…" : running ? "Continue the run" : "Find and rank companies"}</button>
        {busy && <button onClick={() => { stop.current = true; }}>Pause</button>}
        <button onClick={rescore} disabled={busy}>Score again</button>
        <a href={`/b1_leads/csv?campaign=${encodeURIComponent(campaign)}`} download>Download CSV</a>
      </div>
      {log.length > 0 && <ol className={styles.log} aria-live="polite">{log.map((line, i) => <li key={log.length - i}>{line}</li>)}</ol>}
    </section>
  );
}
