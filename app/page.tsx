import Link from "next/link";
import { BUILDS, db, type Build } from "@/shared/db";

export const dynamic = "force-dynamic";

async function check(build: Build) {
  try {
    const [row] = await db(build)<{ login: string; label: string; leads: number }[]>`
      select current_user as login,
             (select label from core.vocab where kind = 'build' and key = ${build}) as label,
             (select count(*)::int from core.v_lead) as leads`;
    if (row.login !== build) return { build, label: row.label, status: `Wrong login: ${row.login}` };
    return { build, label: row.label, status: `Connected, sees ${row.leads} leads` };
  } catch (error) {
    console.error(`${build}: database check failed`, error);
    return { build, label: build, status: "Not connected (see the server log)" };
  }
}

export default async function Home() {
  const builds = await Promise.all(BUILDS.map(check));
  return (
    <main>
      <h1>Growth engine</h1>
      <table>
        <thead>
          <tr><th>Build</th><th>Database</th></tr>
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
