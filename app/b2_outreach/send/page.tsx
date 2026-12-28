import Link from "next/link";
import { getT } from "@/app/language/server";
import { listReady } from "@/builds/b2_outreach/mail";
import css from "../outreach.module.css";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [t, ready] = await Promise.all([getT(), listReady()]);
  return (
    <main className={css.page}>
      <p><Link href="/b0_console">{t("Approvals")}</Link> · <Link href="/b2_outreach">{t("Outreach")}</Link></p>
      <h1>{t("Approved messages")}</h1>
      {ready.length === 0 ? <p>{t("Nothing is waiting to be sent. Messages appear here once they are approved.")}</p> : (
        <div className={css.scroll}>
          <table>
            <thead><tr><th>{t("Company")}</th><th>{t("Message")}</th><th>{t("Subject")}</th><th /></tr></thead>
            <tbody>
              {ready.map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/b2_outreach/lead/${m.lead_id}`}>{m.company_name}</Link> <small className={css.when}>{m.city}</small></td>
                  <td>{t("Step {n}: {channel}", { n: m.step, channel: t.stored(m.channel === "linkedin" ? "LinkedIn" : "Email") })}</td>
                  <td>{m.subject ?? "–"}</td>
                  <td><Link href={`/b2_outreach/send/${m.id}`}>{t("Preview and send")}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
