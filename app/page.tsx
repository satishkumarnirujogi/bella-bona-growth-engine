import Link from "next/link";
import { getT } from "@/app/language/server";
import { BUILDS, db, type Build } from "@/shared/db";

export const dynamic = "force-dynamic";

type T = Awaited<ReturnType<typeof getT>>;

async function check(build: Build, t: T) {
  try {
    const [row] = await db(build)<{ login: string; label: string; leads: number }[]>`
      select current_user as login,
             (select label from core.vocab where kind = 'build' and key = ${build}) as label,
             (select count(*)::int from core.v_lead) as leads`;
    if (row.login !== build) return { build, label: t.stored(row.label), status: t("Wrong login: {login}", { login: row.login }) };
    return { build, label: t.stored(row.label), status: t("Connected, sees {n} leads", { n: row.leads }) };
  } catch (error) {
    console.error(`${build}: database check failed`, error);
    return { build, label: build, status: t("Not connected (see the server log)") };
  }
}

export default async function Home() {
  const t = await getT();
  const builds = await Promise.all(BUILDS.map((build) => check(build, t)));
  return (
    <main>
      <h1>{t("Growth engine")}</h1>
      <table>
        <thead>
          <tr><th>{t("Build")}</th><th>{t("Database")}</th></tr>
        </thead>
        <tbody>
          {builds.map(({ build, label, status }) => (
            <tr key={build}>
              <td><Link href={`/${build}`}>{label}</Link></td>
              <td>{status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
