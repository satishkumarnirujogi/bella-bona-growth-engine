import Link from "next/link";
import { getT } from "@/app/language/server";
import { listSources } from "@/builds/b1_leads/batches";
import { listConnections } from "@/builds/b1_leads/connections";
import { creditsLeft } from "@/builds/b1_leads/providers";
import { db } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { ConnectionButtons } from "../connect";
import { AddList, ListActions } from "../lists";
import styles from "../leads.module.css";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireStaff();
  const sql = db("b1_leads");
  const [t, services, credits, sources] = await Promise.all([getT(), listConnections(sql), creditsLeft(), listSources(sql)]);
  const lists = sources.filter((s) => s.kind === "file");
  const own = [
    { label: "Firecrawl", use: t("Web search and page reading"), on: !!process.env.FIRECRAWL_API_KEY, note: credits === null ? "" : t("{n} credits left", { n: t.number(credits) }) },
    { label: "OpenRouter", use: t("AI texts and checks"), on: !!process.env.OPENROUTER_API_KEY, note: "" },
  ];
  const state = (on: boolean) => <span className={styles.tag} data-good={on || undefined}>{on ? t("connected") : t("not connected")}</span>;
  return (
    <main className={styles.page}>
      <p><Link className="button small back" href="/b1_leads">{t("Back to the companies")}</Link></p>
      <h1>{t("Connections")}</h1>
      <p>{t("Services the lead engine uses to find and check companies.")}</p>
      <div className={styles.scroll}>
        <table>
          <thead><tr><th>{t("Service")}</th><th>{t("Status")}</th><th></th></tr></thead>
          <tbody>
            {services.map((s) => (
              <tr key={s.key}>
                <td>{s.label}</td>
                <td>{state(s.hint !== null)}{s.hint && s.checked_at && <div className={styles.muted}>{t("Key ends in {end}, checked {when}", { end: s.hint, when: t.date(s.checked_at, { timeZone: "Europe/Berlin", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}</div>}</td>
                <td><ConnectionButtons source={s.key} label={s.label} connected={s.hint !== null} /></td>
              </tr>
            ))}
            {own.map((s) => (
              <tr key={s.label}>
                <td>{s.label}<div className={styles.muted}>{s.use}</div></td>
                <td>{state(s.on)}{s.note && <div className={styles.muted}>{s.note}</div>}</td>
                <td className={styles.muted}>{t("The key is set in Vercel, under Environment Variables.")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>{t("Uploaded lists")}</h2>
      <p>{t("Lists from any other tool. Each one shows up under Search in when you start a batch.")}</p>
      {lists.length > 0 && (
        <div className={styles.scroll}>
          <table>
            <thead><tr><th>{t("Label")}</th><th>{t("File")}</th><th>{t("Companies")}</th><th></th></tr></thead>
            <tbody>
              {lists.map((s) => (
                <tr key={s.key}>
                  <td>{s.label}</td>
                  <td>{s.file_name ?? t("no file yet")}{s.uploaded_at && <div className={styles.muted}>{t.date(s.uploaded_at, { timeZone: "Europe/Berlin", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</div>}</td>
                  <td className={styles.number}>{t.number(s.companies)}</td>
                  <td><ListActions list={s} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className={styles.panel} open={lists.length === 0}><summary className="button">{t("Upload a list")}</summary><AddList /></details>
    </main>
  );
}
