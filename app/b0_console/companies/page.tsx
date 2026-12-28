import Link from "next/link";
import { getT } from "@/app/language/server";
import { listCampaigns, listStages, loadBoard, TIME_ZONE } from "@/builds/b0_console/companies";
import { requireStaff } from "@/shared/require-staff";
import { Board } from "./board";
import css from "./companies.module.css";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  await requireStaff();
  const [t, campaigns, stages, { campaign: wanted }] = await Promise.all([getT(), listCampaigns(), listStages(), searchParams]);
  const campaign = campaigns.find((c) => c.key === wanted) ?? campaigns[0];
  if (!campaign) return <main><h1>{t("Companies")}</h1><p>{t("There is no active campaign yet.")}</p></main>;
  const cards = await loadBoard(campaign.id);
  return (
    <main className={css.page}>
      <p><Link href="/b0_console">{t("Approvals")}</Link> · <Link href="/b2_outreach">{t("Outreach")}</Link> · <Link href="/b0_console/do-not-contact">{t("Do-not-contact list")}</Link></p>
      <h1>{t("Companies in {city}", { city: campaign.city })}</h1>
      <nav className={css.tabs} aria-label={t("City")}>
        {campaigns.map((c) => <Link key={c.id} href={`/b0_console/companies?campaign=${encodeURIComponent(c.key)}`} aria-current={c.id === campaign.id ? "page" : undefined}>{c.city}</Link>)}
      </nav>
      <Board key={campaign.id} stages={stages.map((s) => ({ key: s.key, label: t.stored(s.label) }))} cards={cards.map((c) => ({
        ...c, next_step: c.next_step && t.stored(c.next_step), overdue: c.next_step_at !== null && c.next_step_at < new Date(),
        when: c.next_step_at && t.date(c.next_step_at, { timeZone: TIME_ZONE, day: "numeric", month: "short" }),
      }))} />
    </main>
  );
}
