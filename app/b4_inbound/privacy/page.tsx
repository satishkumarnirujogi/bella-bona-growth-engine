import Link from "next/link";
import { chosenLang } from "@/app/language/server";
import { pickLang, texts } from "@/builds/b4_inbound/texts";
import { LanguageLinks } from "../LanguageLinks";
import styles from "../styles.module.css";

export default async function Page({ searchParams }: PageProps<"/b4_inbound/privacy">) {
  const lang = pickLang((await searchParams).lang ?? await chosenLang(), "de-DE");
  const t = texts[lang].privacyPage;
  return (
    <main className={styles.memo} lang={lang}>
      <LanguageLinks lang={lang} />
      <h1>{t.title}</h1>
      {t.paragraphs.map((text) => <p key={text}>{text}</p>)}
      <p><Link className={styles.secondary} href={`/b4_inbound?lang=${lang}`}>{t.back}</Link></p>
    </main>
  );
}
