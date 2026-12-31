"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { calculate, maxSubsidy, taxFreeSubsidy, type Rule } from "@/builds/b4_inbound/calc";
import { euro, LUNCH_NOW, number, percent, texts, type FieldError, type Lang } from "@/builds/b4_inbound/texts";
import { submitForm } from "./actions";
import grain from "./food/grain.webp";
import styles from "./styles.module.css";

type Props = {
  campaign: string; lang: Lang; rule: Rule; prices: { min: number; max: number };
  roles: { key: string; label: string }[]; role: string; utm: Record<string, string>; isTest: boolean;
};
const tenth = (value: number) => Math.round(value * 10) / 10;

export function Calculator({ campaign, lang, rule, prices, roles, role, utm, isTest }: Props) {
  const t = texts[lang];
  const [headcount, setHeadcount] = useState("120");
  const [days, setDays] = useState(3);
  const [participation, setParticipation] = useState(50);
  const [price, setPrice] = useState(tenth((prices.min + prices.max) / 2));
  const [wanted, setWanted] = useState(() => taxFreeSubsidy(tenth((prices.min + prices.max) / 2), rule));
  const [error, setError] = useState<FieldError | null>(null);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [callRequested, setCallRequested] = useState(false);
  const [pending, startTransition] = useTransition();
  const requestId = useRef<string>(undefined);
  const formSection = useRef<HTMLElement>(null);

  const free = taxFreeSubsidy(price, rule);
  const max = maxSubsidy(price, rule);
  const inputs = { headcount: Number(headcount) || 0, days, participation: participation / 100, price, subsidy: Math.min(wanted, max) };
  const r = calculate(inputs, rule);
  const money = (value: number, digits?: number) => euro(lang, value, digits);
  const parts = [
    { key: "team", label: t.teamPays, value: r.employeePays, info: "" },
    { key: "free", label: t.companyFree, value: r.subsidy - r.taxable, info: t.info.free(rule) },
    { key: "taxed", label: t.companyTaxed, value: r.taxable, info: t.info.taxed(rule) },
  ];

  function goToForm() {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    formSection.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
    formSection.current?.querySelector<HTMLInputElement>("input[name=name]")?.focus({ preventScroll: true });
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    requestId.current ??= crypto.randomUUID();
    startTransition(async () => {
      try {
        const answer = await submitForm({
          requestId: requestId.current, campaign, lang, inputs, utm, isTest,
          name: text("name"), company: text("company"), email: text("email"), role: text("role"),
          phone: text("phone"), lunchNow: text("lunchNow"), website: text("website"),
          emailConsent: form.has("emailConsent"), callConsent: form.has("callConsent"),
        });
        if ("id" in answer) {
          setError(null);
          setCallRequested(form.has("callConsent"));
          setDoneId(answer.id);
        } else setError(answer.error);
      } catch {
        setError("failed");
      }
    });
  }

  return (
    <>
      <div className={styles.calculator}>
        <div className={styles.inputs}>
          <div className={styles.slider}>
            <label htmlFor="team-size">{t.headcount}</label>
            <input className={styles.exact} id="team-size" type="number" inputMode="numeric" min={1} max={100000} value={headcount} onChange={(e) => setHeadcount(e.target.value)} />
            <input type="range" aria-label={t.headcount} min={10} max={1000} step={10} value={inputs.headcount} onChange={(e) => setHeadcount(e.target.value)} />
          </div>
          <fieldset className={styles.days}>
            <legend>{t.days}</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n}>
                <input type="radio" name="days" checked={days === n} onChange={() => setDays(n)} />
                <span>{n}</span>
              </label>
            ))}
          </fieldset>
          <Slider label={t.participation} value={participation} shown={percent(lang, participation / 100)} min={5} max={100} step={5} onChange={setParticipation} />
          <Slider label={t.price} value={price} shown={money(price)} min={5} max={16} step={0.1} onChange={setPrice}
            note={t.priceNote(money(prices.min), money(prices.max))} />
          <p className={styles.live} aria-hidden="true"><strong><Moving value={r.monthlyTotal} show={(v) => money(v, 0)} /></strong> {t.perMonth}</p>
        </div>

        <section className={styles.result} aria-label={t.perMonth}>
          <Slider label={t.subsidy} value={r.subsidy} shown={money(r.subsidy)} min={0.1} max={max} step={0.1} onChange={setWanted} large />
          <div className={styles.presets}>
            {[{ label: t.taxFree, value: free }, { label: t.maximum, value: max }].map((preset) => preset.value > 0 && (
              <button key={preset.label} type="button" aria-pressed={r.subsidy === preset.value} onClick={() => setWanted(preset.value)}>
                {preset.label} <b>{money(preset.value)}</b>
              </button>
            ))}
          </div>

          <h2 className={styles.barTitle}>{t.oneMeal(money(price))}</h2>
          <div className={styles.bar} aria-hidden="true">
            {parts.map((p) => p.value > 0.004 && <span key={p.key} data-part={p.key} style={{ flexGrow: p.value }} />)}
          </div>
          <dl className={styles.legend}>
            {parts.map((p) => (
              <div key={p.key}>
                <dt><Info text={p.info}><i data-part={p.key} />{p.label}</Info></dt>
                <dd>{money(p.value)}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.verdict} aria-live="polite">
            {r.taxable === 0 ? t.noTax(money(rule.lunchValue)) : t.someTax(money(r.taxable), money(r.taxPerMeal))}
          </p>

          <p className={styles.total}><strong><Moving value={r.monthlyTotal} show={(v) => money(v, 0)} /></strong> {t.perMonth}</p>
          <dl className={styles.figures}>
            <div><dd>{money(r.yearlyTotal, 0)}</dd><dt>{t.perYear}</dt></div>
            <div><dd>{money(r.monthlyTax, 0)}</dd><dt><Info text={t.info.tax}>{t.ofWhichTax}</Info></dt></div>
            <div><dd>{number(lang, r.mealsPerMonth)}</dd><dt>{t.meals}</dt></div>
            <div><dd>{money(r.yearlyPerPerson, 0)}</dd><dt>{t.perPerson}</dt></div>
          </dl>
          <div className={styles.saving}>
            <strong><Moving value={r.yearlyRaise - r.yearlyTotal} show={(v) => money(v, 0)} /></strong>
            <Info text={t.info.saving(rule, money(r.yearlyRaise, 0), money(r.yearlyTotal, 0))}>{t.saving}</Info>
          </div>
          {!doneId && (
            <div className={styles.handOff}>
              <p><b>{t.handOff}</b> {t.handOffNote}</p>
              <button type="button" className={styles.primary} onClick={goToForm}>{t.handOffButton}</button>
            </div>
          )}
        </section>
      </div>

      <details className={styles.assumptions}>
        <summary>{t.assumptions}</summary>
        <ul>{t.assumptionList(rule).map((line) => <li key={line}>{line}</li>)}</ul>
        <p>{rule.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.label}</a>)}</p>
      </details>

      <section ref={formSection} className={styles.formSection} aria-labelledby="form-title">
        <Image className={styles.plate} src={grain} alt="" sizes="21rem" />
        {doneId ? (
          <div role="status">
            <h2 id="form-title">{t.doneTitle}</h2>
            <p>{t.doneMail}</p>
            {callRequested && <p>{t.doneCall}</p>}
            <Link className={styles.primary} href={`/b4_inbound/memo/${doneId}`}>{t.open}</Link>
          </div>
        ) : (
          <>
            <div>
              <h2 id="form-title">{t.formTitle}</h2>
              <p>{t.formIntro}</p>
              <p className={styles.notice}>{t.formNotice} <Link href={`/b4_inbound/privacy?lang=${lang}`}>{t.privacy}</Link></p>
            </div>
            <form onSubmit={send}>
              <Field label={t.name}><input name="name" autoComplete="name" required maxLength={100} /></Field>
              <Field label={t.company}><input name="company" autoComplete="organization" required maxLength={100} /></Field>
              <Field label={t.email}><input name="email" type="email" autoComplete="email" required maxLength={200} /></Field>
              <Field label={t.headcount}>
                <input type="number" inputMode="numeric" min={1} max={100000} required value={headcount} onChange={(e) => setHeadcount(e.target.value)} />
              </Field>
              <Field label={t.role} hint={t.optional}>
                <select name="role" defaultValue={role}>
                  <option value="">{t.choose}</option>
                  {roles.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
                </select>
              </Field>
              <Field label={t.lunchNow} hint={t.optional}>
                <select name="lunchNow" defaultValue="">
                  <option value="">{t.choose}</option>
                  {LUNCH_NOW.map((option) => <option key={option} value={option}>{t.lunchNowOptions[option]}</option>)}
                </select>
              </Field>
              <Field label={t.phone} hint={t.optional}><input name="phone" type="tel" autoComplete="tel" maxLength={30} /></Field>
              <div className={styles.trap} aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div>
              <div className={styles.consents}>
                <label><input type="checkbox" name="emailConsent" /><span>{t.emailConsent} ({t.optional})</span></label>
                <label><input type="checkbox" name="callConsent" /><span>{t.callConsent} ({t.optional}) <small>{t.callNote}</small></span></label>
              </div>
              {error && <p className={styles.error} role="alert">{t.errors[error]}</p>}
              <button className={styles.primary} disabled={pending}>{pending ? t.sending : t.submit}</button>
            </form>
          </>
        )}
      </section>
    </>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className={styles.field}><span>{label}{hint && <small> {hint}</small>}</span>{children}</label>;
}

/** A number that runs to its new value instead of jumping, unless the visitor asked for less motion. */
function Moving({ value, show }: { value: number; show: (value: number) => string }) {
  const [shown, setShown] = useState(value);
  const current = useRef(value);
  useEffect(() => {
    const from = current.current;
    const time = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 350;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const part = time ? Math.min(1, Math.max(0, now - start) / time) : 1;
      current.current = from + (value - from) * (1 - (1 - part) ** 3);
      setShown(current.current);
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return show(shown);
}

/** A label that opens a short explanation. The shared name keeps only one open at a time. */
function Info({ text, children }: { text: string; children: ReactNode }) {
  if (!text) return children;
  return (
    <details className={styles.info} name="info">
      <summary>{children}<b aria-hidden="true">i</b></summary>
      <p>{text}</p>
    </details>
  );
}

function Slider(p: {
  label: string; value: number; shown: string; min: number; max: number; step: number;
  onChange: (value: number) => void; note?: string; large?: boolean;
}) {
  return (
    <label className={p.large ? styles.sliderLarge : styles.slider}>
      <span>{p.label}</span><output>{p.shown}</output>
      <input type="range" min={p.min} max={p.max} step={p.step} value={p.value} aria-valuetext={p.shown} onChange={(e) => p.onChange(Number(e.target.value))} />
      {p.note && <small>{p.note}</small>}
    </label>
  );
}
