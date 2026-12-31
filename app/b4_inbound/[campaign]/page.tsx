import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chosenLang } from "@/app/language/server";
import { Logo } from "@/app/logo";
import { getCampaign, getCopy, getPrices, getRoles, getRule } from "@/builds/b4_inbound/config";
import { pickLang, texts } from "@/builds/b4_inbound/texts";
import { LanguageLinks } from "../LanguageLinks";
import { Calculator } from "../Calculator";
import curry from "../food/curry.webp";
import pasta from "../food/pasta.webp";
import salad from "../food/salad.webp";
import styles from "../styles.module.css";

export async function generateMetadata({ searchParams }: PageProps<"/b4_inbound/[campaign]">): Promise<Metadata> {
  return ((await searchParams).lang ?? await chosenLang()) === "en" ? { title: "Lunch subsidy calculator" } : {};
}

/** Link parameters: persona=hr changes the headline, lang=en the language, test=1 marks a test submission, utm_* the source. */
export default async function Page({ params, searchParams }: PageProps<"/b4_inbound/[campaign]">) {
  const campaign = await getCampaign((await params).campaign);
  if (!campaign) notFound();
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") query[key] = value;
  }
  const lang = pickLang(query.lang ?? await chosenLang(), campaign.language);
  const t = texts[lang];
  const [rule, prices, copy, roles] = await Promise.all([
    getRule(campaign.country), getPrices(campaign.id), getCopy(lang, query.persona), getRoles(lang),
  ]);
  const isTest = query.test === "1" || campaign.key === "sample";

  return (
    <main className={styles.page} lang={lang}>
      <header className={styles.top}>
        <Logo className={styles.logo} />
        <p>{t.brandNote}</p>
        <LanguageLinks lang={lang} query={query} />
      </header>
      <div className={styles.hero}>
        <div className={styles.food} aria-hidden="true">
          {[pasta, curry, salad].map((dish) => <Image key={dish.src} src={dish} alt="" sizes="19rem" preload />)}
        </div>
        <p className={styles.eyebrow}>{t.values(rule.year, campaign.city)}</p>
        <h1>{copy.headline}</h1>
        <p className={styles.intro}>{copy.intro}</p>
      </div>
      <div className={styles.body}>
      <Calculator
        campaign={campaign.key} lang={lang} rule={rule} prices={prices} roles={roles}
        role={roles.some((r) => r.key === query.persona) ? query.persona : ""}
        utm={Object.fromEntries(Object.entries(query).filter(([key]) => key.startsWith("utm_")))}
        isTest={isTest}
      />
      <footer className={styles.foot}>
        <p>{t.notice} {t.pictures}{isTest && " · Test"}</p>
        <Link href={`/b4_inbound/privacy?lang=${lang}`}>{t.privacy}</Link>
      </footer>
      </div>
    </main>
  );
}
