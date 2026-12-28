import Link from "next/link";
import { getT } from "@/app/language/server";
import { TIME_ZONE } from "@/builds/b0_console/companies";
import { loadList, PICKABLE, reasonLabel } from "@/builds/b0_console/do-not-contact";
import { requireStaff } from "@/shared/require-staff";
import css from "../companies/companies.module.css";
import { AddEntry, RemoveEntry } from "./forms";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireStaff();
  const [t, { entries, saidNo }] = await Promise.all([getT(), loadList()]);
  const company = (c: { lead_id: string | null; company_name: string }) => (c.lead_id ? <Link href={`/b0_console/companies/${c.lead_id}`}>{c.company_name}</Link> : c.company_name);
  return (
    <main className={css.list}>
      <p><Link href="/">{t("Today")}</Link> · <Link href="/b0_console/companies">{t("Companies")}</Link></p>
      <h1>{t("Do-not-contact list")}</h1>
      <p>{t("The app writes no drafts, starts no calls and marks nothing as sent for these companies, in any city.")}</p>
      <section className={css.panel}>
        <h2>{t("Add a company")}</h2>
        <p className={css.muted}>{t("The web address is the safest match and also covers its subdomains. List companies, not people.")}</p>
        <AddEntry reasons={PICKABLE.map((key) => ({ key, label: t(reasonLabel(key)) }))} />
      </section>
      <h2>{t("On the list")}</h2>
      {entries.length === 0 ? <p>{t("No company yet.")}</p> : (
        <div className={css.scroll}><table>
          <thead><tr><th>{t("Company")}</th><th>{t("Reason")}</th><th>{t("Added")}</th><th>{t("In our data")}</th><th /></tr></thead>
          <tbody>{entries.map((e) => (
            <tr key={e.id}>
              <td>{e.name}{e.domain && <small className={css.sub}>{e.domain}</small>}</td>
              <td>{t(reasonLabel(e.reason))}</td>
              <td>{t.date(new Date(e.added_at), { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" })}</td>
              <td>{e.companies.length ? e.companies.map((c, i) => <span key={c.company_name + i}>{i > 0 && ", "}{company(c)}</span>) : <span className={css.muted}>{t("Not found yet. It is blocked as soon as it turns up.")}</span>}</td>
              <td><RemoveEntry id={e.id} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <h2>{t("Said no or not a fit")}</h2>
      <p className={css.muted}>{t("These come from the status \"Not a fit or not interested\". To allow contact again, change the status in that city.")}</p>
      {saidNo.length === 0 ? <p>{t("No company yet.")}</p> : <ul>{saidNo.map((c, i) => <li key={i}>{company(c)} ({c.city})</li>)}</ul>}
    </main>
  );
}
