"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import styles from "./leads.module.css";

type Choice = { name: string; label: string; value: string; options: { value: string; label: string }[] };

/** Each choice is written to the page address and the server sends the matching rows. */
export function Filters({ choices, reset }: { choices: Choice[]; reset: string }) {
  const router = useRouter(), path = usePathname(), query = useSearchParams();
  const [pending, start] = useTransition();
  const go = (changes: Record<string, string>) => {
    const next = new URLSearchParams(query);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    start(() => router.replace(`${path}?${next}`, { scroll: false }));
  };
  return (
    <div className={styles.actions} aria-busy={pending}>
      {choices.map((c) => (
        <label key={c.name}>{c.label}{" "}
          <select value={c.value} onChange={(e) => go({ [c.name]: e.target.value })}>
            {c.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      ))}
      {choices.some((c) => c.value) && <button onClick={() => go(Object.fromEntries(choices.map((c) => [c.name, ""])))}>{reset}</button>}
    </div>
  );
}
