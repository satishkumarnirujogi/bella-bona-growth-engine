import Link from "next/link";
import { getT } from "@/app/language/server";
import { BUILDS, db, type Build } from "@/shared/db";
import css from "./home.module.css";

export const dynamic = "force-dynamic";

type T = Awaited<ReturnType<typeof getT>>;

async function check(build: Build, t: T) {
  try {
    const [row] = await db(build)<{ login: string; label: string; leads: number }[]>`
      select current_user as login,
             (select label from core.vocab where kind = 'build' and key = ${build}) as label,
             (select count(*)::int from core.v_lead) as leads`;
    if (row.login !== build) return { build, ok: false, label: t.stored(row.label), status: t("Wrong login: {login}", { login: row.login }) };
    return { build, ok: true, label: t.stored(row.label), status: t("Connected, sees {n} leads", { n: row.leads }) };
  } catch (error) {
    console.error(`${build}: database check failed`, error);
    return { build, ok: false, label: build, status: t("Not connected (see the server log)") };
  }
}

export default async function Home() {
  const t = await getT();
  const builds = await Promise.all(BUILDS.map((build) => check(build, t)));
  return (
    <main className={css.page}>
      <h1>{t("Growth engine")}</h1>
      <div className={css.tools}>
        {builds.map(({ build, label, status, ok }) => (
          <Link key={build} href={`/${build}`} className={css.tool}>
            <h2>{label}</h2>
            <span className={`tag ${ok ? "good" : "bad"} ${css.status}`}>{status}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
