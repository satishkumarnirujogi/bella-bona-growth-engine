"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import type { ListFile, Source } from "@/builds/b1_leads/batches";
import { checkAgain, newBatch } from "./actions";
import { ConnectDialog } from "./connect";
import { AddList, CsvInput, ListActions } from "./lists";
import styles from "./leads.module.css";

type Props = { campaign: string; city: string; cities: string[]; sources: Source[]; terms: string[]; industries: number; perCompany: number; credits: number | null; waiting: number; onList: number };
type Term = { id: number; text: string; on: boolean };

export function NewBatch({ campaign, city, cities, sources, terms: standard, industries, perCompany, credits: left, waiting, onList }: Props) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [place, setPlace] = useState(city);
  const [sourceKey, setSource] = useState("firecrawl");
  const [adding, setAdding] = useState(false);
  const [keywords, setKeywords] = useState("");
  const [terms, setTerms] = useState<Term[]>(() => standard.map((text, id) => ({ id, text, on: true })));
  const [asking, setAsking] = useState(false);
  const [upload, setUpload] = useState(false);   // an exported list instead of the API
  const [file, setFile] = useState<ListFile | null>(null);
  const [companies, setCompanies] = useState(5);
  const [credits, setCredits] = useState(Math.max(1, Math.min(100, left ?? 100)));
  const source = sources.find((s) => s.key === sourceKey) ?? sources[0];
  const byFile = source.kind === "api" && upload;
  const choose = (key: string) => {
    setAdding(false);
    setFile(null);
    setUpload(false);
    setSource(key);
    setAsking(sources.some((s) => s.key === key && s.kind === "api" && !s.ready));
  };
  const enough = Math.floor(credits / perCompany);
  const edit = (id: number, change: Partial<Term>) => setTerms(terms.map((x) => (x.id === id ? { ...x, ...change } : x)));

  const send = (work: () => ReturnType<typeof newBatch>) => start(async () => {
    setError("");
    const reply = await work().catch(() => ({ error: "Something went wrong", campaign: undefined }));
    if (reply.error) setError(reply.error);
    else router.push(`/b1_leads?campaign=${encodeURIComponent(reply.campaign!)}&go=1`);
  });

  return (
    <form className={styles.batch} onSubmit={(e) => {
      e.preventDefault();
      send(() => newBatch(place, { source: source.key, keywords: byFile || source.kind === "file" ? "" : keywords, companies, credits,
        ...(source.kind === "web" && { terms: terms.filter((x) => x.on && x.text.trim()).map((x) => x.text) }), ...(byFile && { rows: file?.rows ?? [] }) }));
    }}>
      <div className={styles.fields}>
        <label>{t("City")}
          <input list="cities" value={place} required placeholder={city} onFocus={() => setPlace("")} onBlur={() => setPlace((now) => now || city)} onChange={(e) => setPlace(e.target.value)} />
          <datalist id="cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label>{t("Search in")}
          <select value={adding ? "+" : source.key} onChange={(e) => { if (e.target.value === "+") setAdding(true); else choose(e.target.value); }}>
            {sources.map((s) => <option key={s.key} value={s.key}>{s.label}{s.kind === "file" ? ` (${s.ready ? t("your list") : t("no file yet")})` : s.ready ? "" : ` (${t("not connected")})`}</option>)}
            <option value="+">+ {t("Upload a list")}</option>
          </select>
        </label>
        <label>{t("Companies to check")}<input type="number" min={1} max={200} required value={companies} onChange={(e) => setCompanies(e.target.valueAsNumber || 0)} /></label>
        <label>{t("Stop at this many credits")}<input type="number" min={1} max={5000} required value={credits} onChange={(e) => setCredits(e.target.valueAsNumber || 0)} /></label>
      </div>

      {adding ? (
        <AddList onSaved={choose} />
      ) : source.kind === "file" ? (
        <div className={styles.batch}>
          {source.ready && <p>{t("{n} companies from {file}, uploaded {date}. Known ones are skipped.", { n: t.number(source.companies), file: source.file_name ?? "", date: t.date(source.uploaded_at!, { timeZone: "Europe/Berlin", day: "numeric", month: "short", year: "numeric" }) })}</p>}
          <ListActions key={source.key} list={source} onRemoved={() => choose("firecrawl")} />
        </div>
      ) : byFile ? (
        <CsvInput key={source.key} label={t("CSV file exported from {source}", { source: source.label })} file={file} onFile={setFile} />
      ) : (
        <label>{t("Your own keywords, separated by commas")}
          <input value={keywords} maxLength={300} placeholder={t("For example: software, insurance, 200 employees")} onChange={(e) => setKeywords(e.target.value)} />
        </label>
      )}

      {!adding && source.kind === "api" && (
        <div className={styles.actions}>
          {source.ready ? <span className={styles.tag} data-good>{t("connected")}</span> : <button type="button" onClick={() => setAsking(true)}>{t("Connect {source}", { source: source.label })}</button>}
          <button type="button" className={styles.quiet} onClick={() => { setUpload(!upload); setFile(null); }}>{upload ? t("Use the connection instead") : t("Upload an exported list instead")}</button>
          <Link className="button" href="/b1_leads/connections">{t("Manage connections")}</Link>
        </div>
      )}
      {asking && <ConnectDialog source={source.key} label={source.label} onClose={() => setAsking(false)} onUpload={() => { setAsking(false); setUpload(true); }} />}

      {!adding && source.kind === "web" && (
        <details className={styles.terms}>
          <summary className="button small">{t("Search terms ({n} of {all} on)", { n: terms.filter((x) => x.on).length, all: terms.length })}</summary>
          <p className={styles.muted}>{t("{city} is the city and {year} this year, or last year until the end of March. {industry} searches once for each of {n} industries, {town} once for each nearby town.", { n: industries })}</p>
          <ul>{terms.map((x) => (
            <li key={x.id}>
              <input type="checkbox" checked={x.on} aria-label={t("Use this search term")} onChange={(e) => edit(x.id, { on: e.target.checked })} />
              <input value={x.text} maxLength={200} aria-label={t("Search term")} onChange={(e) => edit(x.id, { text: e.target.value })} />
            </li>
          ))}</ul>
          <button type="button" onClick={() => setTerms([...terms, { id: Math.max(0, ...terms.map((x) => x.id)) + 1, text: "{city} ", on: true }])}>+ {t("Add a search term")}</button>
        </details>
      )}

      <p className={styles.muted}>
        {t("Companies you already have are skipped.")}{" "}
        {place === city && waiting > 0 && t("{n} companies found earlier are still waiting to be checked. Your own keywords and terms always run first, then searches for news until enough new companies are found. The other standard searches only run when too few are waiting.", { n: waiting })}{" "}
        {t("Checking one company takes up to about {n} credits.", { n: perCompany })}{" "}
        {left !== null && t("Your Firecrawl account has {n} left.", { n: t.number(left) })}
      </p>
      {credits > 0 && enough < companies && <p role="status">{t("These credits are enough for about {n} companies.", { n: enough })}</p>}
      {error && <p role="alert">{t.stored(error)}</p>}
      <div className={styles.actions}>
        <button className={styles.primary} disabled={busy || adding || (byFile ? !file : !source.ready)}>{busy ? t("Working…") : t("Start batch (up to {n} credits)", { n: credits })}</button>
        {onList > 0 && place === city && <button type="button" disabled={busy} onClick={() => send(() => checkAgain(campaign, companies, credits))}>{t("Check {n} known companies again", { n: Math.min(companies, onList) })}</button>}
      </div>
    </form>
  );
}

/** Repeats the search of an earlier batch as a new one. */
export function RunAgain({ city, source, keywords, terms, companies, credits }: { city: string; source: string; keywords: string; terms: string[] | null; companies: number; credits: number }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <>
      <button disabled={busy} onClick={() => start(async () => {
        const reply = await newBatch(city, { source, keywords, companies, credits, ...(terms && { terms }) });
        if (reply.error) setError(reply.error); else router.push(`/b1_leads?campaign=${encodeURIComponent(reply.campaign!)}&go=1`);
      })}>{t("Run again (up to {n} credits)", { n: credits })}</button>
      {error && <span role="alert">{t.stored(error)}</span>}
    </>
  );
}
