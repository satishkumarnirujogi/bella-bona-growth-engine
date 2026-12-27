import { db } from "@/shared/db";
import type { Inputs } from "@/builds/b4_inbound/calc";
import type { Saved } from "@/builds/b4_inbound/submit";
import { euro, number, percent, pickLang, texts, type Lang } from "@/builds/b4_inbound/texts";
import { UUID } from "@/builds/b4_inbound/validate";
import styles from "../../styles.module.css";
import { LanguageLinks } from "../../LanguageLinks";
import { PrintButton } from "./PrintButton";

/** Public to anyone with the link, so it shows the company and the numbers but nobody's name or contact details. */
export default async function Page({ params, searchParams }: PageProps<"/b4_inbound/memo/[id]">) {
  const { id } = await params;
  const [row] = UUID.test(id)
    ? await db("b4_inbound")<{ inputs: Inputs; result: Saved; language: Lang; company: string; created_at: Date }[]>`
        select s.inputs, s.result, s.language, s.created_at, co.name as company
          from b4_inbound.submission s join core.lead l on l.id = s.lead_id join core.company co on co.id = l.company_id
         where s.id = ${id}`
    : [];
  if (!row) return <main className={styles.memo}><p>{texts.de.memo.missing}</p><p lang="en">{texts.en.memo.missing}</p></main>;

  const { inputs, result: { rule, chosen, taxFree, max } } = row;
  const lang = pickLang((await searchParams).lang, row.language); // the language of the request, until the reader picks another
  const t = texts[lang];
  const m = t.memo;
  const money = (value: number, digits?: number) => euro(lang, value, digits);
  const options = [
    { label: m.yours, r: chosen },
    ...(taxFree.subsidy > 0 && taxFree.subsidy !== chosen.subsidy ? [{ label: t.taxFree, r: taxFree }] : []),
    ...(max.subsidy !== chosen.subsidy && max.subsidy !== taxFree.subsidy ? [{ label: t.maximum, r: max }] : []),
  ];
  const rows = [
    [m.rows.subsidy, (r: typeof chosen) => money(r.subsidy)],
    [m.rows.employee, (r: typeof chosen) => money(r.employeePays)],
    [m.rows.tax, (r: typeof chosen) => money(r.taxPerMeal)],
    [m.rows.month, (r: typeof chosen) => money(r.monthlyTotal, 0)],
    [m.rows.year, (r: typeof chosen) => money(r.yearlyTotal, 0)],
    [m.rows.person, (r: typeof chosen) => money(r.yearlyPerPerson, 0)],
    [m.rows.raise, (r: typeof chosen) => money(r.yearlyRaise, 0)],
  ] as const;

  return (
    <main className={styles.memo} lang={lang}>
      <LanguageLinks lang={lang} />
      <PrintButton label={m.print} />
      <p>{row.company} · {row.created_at.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "long", timeZone: "Europe/Berlin" })}</p>
      <h1>{m.title(rule.year)}</h1>
      <h2>{m.proposal}</h2>
      <p className={styles.lead}>{m.proposalText(row.company, money(chosen.subsidy), inputs.days, money(chosen.monthlyTotal, 0))}</p>
      <p>{m.basis(number(lang, inputs.headcount), percent(lang, inputs.participation), money(inputs.price))}</p>
      <h2>{m.options}</h2>
      <div className={styles.scroll}>
        <table>
          <thead><tr><td />{options.map((o) => <th key={o.label} scope="col">{o.label}</th>)}</tr></thead>
          <tbody>
            {rows.map(([label, show]) => (
              <tr key={label}><th scope="row">{label}</th>{options.map((o) => <td key={o.label}>{show(o.r)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.columns}>
        <section><h2>{m.rules}</h2><ul>{m.ruleList.map((line) => <li key={line}>{line}</li>)}</ul></section>
        <section><h2>{m.steps}</h2><ol>{m.stepList.map((line) => <li key={line}>{line}</li>)}</ol></section>
      </div>
      <section className={styles.small}>
        <h2>{m.calculation}</h2>
        <ul>{t.assumptionList(rule).map((line) => <li key={line}>{line}</li>)}</ul>
        <p>{m.sources}: {rule.sources.map((s, i) => <span key={s.url}>{i > 0 && "; "}<a href={s.url}>{s.label}</a></span>)}</p>
        <p>{t.prototype}</p>
      </section>
    </main>
  );
}
