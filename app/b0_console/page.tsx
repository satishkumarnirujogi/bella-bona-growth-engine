import Link from "next/link";
import { getT } from "@/app/language/server";
import { listPending } from "@/builds/b0_console/approvals";
import { CompanyLink } from "./company-link";
import { Copy } from "./copy";
import { Draft } from "./draft";
import { Reasons } from "./reasons";
import { Review } from "./review";
import css from "./console.module.css";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [t, { groups, hidden }] = await Promise.all([getT(), listPending()]);
  const count = groups.reduce((sum, g) => sum + g.items.length, 0);
  return (
    <main>
      <h1>{t("Approvals")}</h1>
      <p>{count === 0 ? t("Nothing is waiting for you.") : count === 1 ? t("1 draft is waiting. Approving unlocks a draft. It does not send anything.")
        : t("{n} drafts are waiting. Approving unlocks a draft. It does not send anything.", { n: count })}</p>
      <p><Link href="/b2_outreach/send">{t("Preview and send approved messages")}</Link></p>
      {hidden > 0 && <p>{t("Hidden because the company is on the do-not-contact list: {n}", { n: hidden })} <Link href="/b0_console/do-not-contact">{t("Do-not-contact list")}</Link></p>}
      {groups.map((group) => (
        <section key={group.key} id={`c${group.key}`} className={css.group}>
          <h2>{group.lead_id ? <Link href={`/b0_console/companies/${group.lead_id}`}>{group.title}</Link> : t.stored(group.title)}</h2>
          {group.lead_id && <p>{t("General email address")}: {group.email ? <Copy value={group.email} /> : t("Not found")} · <CompanyLink page={group.linkedin} name={group.title} /></p>}
          {group.items.length > 1 && <Review ids={group.items.map((i) => i.id)} label={t("Approve all {n}", { n: group.items.length })} approveOnly />}
          {group.items.map((item) => (
            <article key={item.id} className={css.card}>
              <Draft title={item.title} preview={item.preview} isMessage={item.subject_type === "message"}>
                {["message", "connection_note"].includes(item.subject_type) && <Reasons reasons={item.reasons} />}
              </Draft>
              <Review ids={[item.id]} label={t("Approve")} sendPage={item.subject_type === "message" ? `/b2_outreach/send/${item.subject_id}` : undefined} />
            </article>
          ))}
        </section>
      ))}
    </main>
  );
}
