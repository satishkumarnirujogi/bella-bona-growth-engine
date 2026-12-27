import { getT } from "@/app/language/server";
import { listPending } from "@/builds/b0_console/approvals";
import { Review } from "./review";
import css from "./console.module.css";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [t, groups] = await Promise.all([getT(), listPending()]);
  const count = groups.reduce((sum, g) => sum + g.items.length, 0);
  return (
    <main>
      <h1>{t("Approvals")}</h1>
      <p>{count === 0 ? t("Nothing is waiting for you.") : count === 1 ? t("1 draft is waiting. Approving unlocks a draft. It does not send anything.")
        : t("{n} drafts are waiting. Approving unlocks a draft. It does not send anything.", { n: count })}</p>
      {groups.map((group) => (
        <section key={group.key} className={css.group}>
          <h2>{t.stored(group.title)}</h2>
          {group.items.length > 1 && <Review ids={group.items.map((i) => i.id)} label={t("Approve all {n}", { n: group.items.length })} approveOnly />}
          {group.items.map((item) => (
            <article key={item.id} className={css.card}>
              <h3>{t.stored(item.title)}</h3>
              <dl>
                {Object.entries(item.preview).sort((a, b) => String(a[1]).length - String(b[1]).length).map(([key, value]) => value === null || value === "" ? null : (
                  <div key={key}><dt>{t.stored(key.replaceAll("_", " "))}</dt><dd>{typeof value === "string" ? (key === "reader" ? t.stored(value) : value) : Array.isArray(value) ? value.join(", ") : JSON.stringify(value)}</dd></div>
                ))}
              </dl>
              <Review ids={[item.id]} label={t("Approve")} />
            </article>
          ))}
        </section>
      ))}
    </main>
  );
}
