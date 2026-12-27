import { listPending } from "@/builds/b0_console/approvals";
import { Review } from "./review";
import css from "./console.module.css";

export const dynamic = "force-dynamic";

export default async function Page() {
  const groups = await listPending();
  const count = groups.reduce((sum, g) => sum + g.items.length, 0);
  return (
    <main>
      <h1>Approvals</h1>
      <p>{count === 0 ? "Nothing is waiting for you." : `${count} ${count === 1 ? "draft is" : "drafts are"} waiting. Approving unlocks a draft. It does not send anything.`}</p>
      {groups.map((group) => (
        <section key={group.key} className={css.group}>
          <h2>{group.title}</h2>
          {group.items.length > 1 && <Review ids={group.items.map((i) => i.id)} label={`Approve all ${group.items.length}`} approveOnly />}
          {group.items.map((item) => (
            <article key={item.id} className={css.card}>
              <h3>{item.title}</h3>
              <dl>
                {Object.entries(item.preview).sort((a, b) => String(a[1]).length - String(b[1]).length).map(([key, value]) => value === null || value === "" ? null : (
                  <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{typeof value === "string" ? value : Array.isArray(value) ? value.join(", ") : JSON.stringify(value)}</dd></div>
                ))}
              </dl>
              <Review ids={[item.id]} label="Approve" />
            </article>
          ))}
        </section>
      ))}
    </main>
  );
}
