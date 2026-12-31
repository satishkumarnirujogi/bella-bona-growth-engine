import type { Rule } from "./calc";

export type Lang = "de" | "en";
export const pickLang = (wanted: unknown, campaignLanguage: string): Lang =>
  wanted === "de" || wanted === "en" ? wanted : campaignLanguage.startsWith("de") ? "de" : "en";

const locale = { de: "de-DE", en: "en-GB" };
export const euro = (lang: Lang, value: number, digits = 2) =>
  new Intl.NumberFormat(locale[lang], {
    style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value);
export const number = (lang: Lang, value: number) => new Intl.NumberFormat(locale[lang]).format(value);
export const percent = (lang: Lang, value: number) =>
  new Intl.NumberFormat(locale[lang], { style: "percent", maximumFractionDigits: 1 }).format(value);

export const LUNCH_NOW = ["nothing", "canteen", "delivery", "vouchers"] as const;
export type FieldError = "name" | "company" | "email" | "phone" | "headcount" | "input" | "rate" | "failed";

const de = {
  brandNote: "Unabhängiges Projekt, nicht von Bella&Bona betrieben",
  notice: "Unabhängiges Projekt, keine offizielle Website von Bella&Bona.",
  pictures: "Bilder: KI-generiert.",
  formNotice: "Eure Angaben gehen an ein unabhängiges Projekt, nicht an Bella&Bona. Anrufe sind nur simuliert, euer Telefon klingelt nicht.",
  values: (year: number, city: string) => `Steuerwerte ${year} · für Teams in ${city} und Umgebung`,
  headcount: "Mitarbeitende vor Ort",
  days: "Bezuschusste Mittagessen pro Person und Woche",
  participation: "Anteil, der mitisst",
  price: "Preis pro Gericht",
  priceNote: (min: string, max: string) => `Gerichte bei Bella&Bona kosten ${min} bis ${max}.`,
  subsidy: "Euer Zuschuss pro Gericht",
  taxFree: "Ohne Steuer",
  maximum: "Maximum",
  oneMeal: (price: string) => `So teilt sich ein Gericht für ${price} auf`,
  teamPays: "Team zahlt",
  companyFree: "Betrieb, steuerfrei",
  companyTaxed: "Betrieb, pauschal versteuert",
  perMonth: "pro Monat für den Betrieb",
  perYear: "pro Jahr",
  ofWhichTax: "davon Pauschalsteuer im Monat",
  meals: "Essen pro Monat",
  perPerson: "Vorteil pro Person im Jahr",
  saving: "im Jahr günstiger als eine Gehaltserhöhung mit demselben Nettoeffekt",
  handOff: "Als PDF für die Geschäftsleitung?",
  handOffNote: "Eine Seite mit euren Zahlen. Das Formular dauert etwa 30 Sekunden.",
  handOffButton: "Vorlage holen",
  noTax: (value: string) => `Keine Steuer: Das Team zahlt mindestens den amtlichen Wert von ${value} selbst.`,
  someTax: (taxable: string, tax: string) => `${taxable} pro Gericht werden pauschal versteuert. Das kostet euch ${tax} pro Gericht.`,
  info: {
    free: (r: Rule) => `Der Teil eures Zuschusses, auf den niemand Steuern zahlt, weder Betrieb noch Team. Steuerfrei bleibt der Zuschuss, soweit das Gericht mehr kostet als der amtliche Wert von ${euro("de", r.lunchValue)}.`,
    taxed: (r: Rule) => `Zahlt das Team weniger als den amtlichen Wert von ${euro("de", r.lunchValue)} selbst, ist die Differenz steuerpflichtig. Der Betrieb übernimmt die Steuer pauschal: ${percent("de", r.flatTax)}, plus ${percent("de", r.solidarity)} Solidaritätszuschlag auf diese Steuer. Das Team zahlt darauf keine Steuer.`,
    tax: "Die Steuer, die der Betrieb für den pauschal versteuerten Teil ans Finanzamt zahlt. Sie ist im Monatsbetrag oben schon enthalten.",
    saving: (r: Rule, raise: string, total: string) => `Die Gehaltserhöhung würde rund ${raise} im Jahr kosten, der Zuschuss kostet ${total}. Annahme: Von 1 € mehr Brutto bleiben ${euro("de", r.raiseNetShare)} netto, und der Betrieb zahlt ${percent("de", r.employerSocial)} Sozialabgaben dazu.`,
  },
  assumptions: "So rechnen wir",
  assumptionList: (r: Rule) => [
    `Amtlicher Wert eines Mittagessens ${r.year}: ${euro("de", r.lunchValue)}. Der Zuschuss darf ${euro("de", r.topUp)} darüber liegen, also höchstens ${euro("de", r.lunchValue + r.topUp)}.`,
    `Pauschalsteuer ${percent("de", r.flatTax)} plus ${percent("de", r.solidarity)} Solidaritätszuschlag. Pauschale Kirchensteuer kann mit wenigen Cent dazukommen.`,
    `Annahme: ${r.workWeeks} Arbeitswochen im Jahr, ohne Urlaub, Feiertage und Krankheit.`,
    `Annahme für den Gehaltsvergleich: Von 1 € mehr Brutto bleiben ${euro("de", r.raiseNetShare)} netto, und der Betrieb zahlt ${percent("de", r.employerSocial)} Sozialabgaben dazu.`,
    "Nicht enthalten: Service- und Lieferkosten des Anbieters.",
    "Das ist eine Orientierung und keine Steuerberatung.",
  ],
  formTitle: "Als Beschlussvorlage mitnehmen",
  formIntro: "Eine Seite mit euren Zahlen, den Steuerregeln und den nächsten Schritten. Sofort zum Öffnen, Weiterleiten oder Speichern als PDF.",
  name: "Name", company: "Firma", email: "Geschäftliche E-Mail", role: "Rolle", phone: "Telefon (nur für einen Anruf)",
  optional: "freiwillig", choose: "Bitte wählen", lunchNow: "Mittagessen heute",
  lunchNowOptions: { nothing: "Kein Angebot", canteen: "Eigene Kantine", delivery: "Lieferdienst oder Catering", vouchers: "Essensmarken oder Zuschuss" },
  emailConsent: "Bella&Bona darf mir per E-Mail ein Probeessen anbieten. Das kann ich jederzeit widerrufen.",
  callConsent: "Bella&Bona darf mich unter dieser Nummer durch einen KI-Assistenten wegen eines Probeessens anrufen lassen. Das kann ich jederzeit widerrufen.",
  privacy: "Was mit euren Daten passiert",
  submit: "Vorlage erstellen", sending: "Wird erstellt …",
  doneTitle: "Eure Vorlage ist fertig", open: "Vorlage öffnen",
  doneMail: "Den Link schicken wir euch auch per E-Mail.",
  doneCall: "Euer Anrufwunsch ist gespeichert. Der KI-Anruf wird derzeit nur simuliert, euer Telefon klingelt nicht.",
  callNote: "Ohne dieses Häkchen speichern wir die Telefonnummer nicht.",
  errors: {
    name: "Bitte gebt einen Namen ohne Links ein.", company: "Bitte gebt eine Firma ohne Links ein.",
    email: "Diese E-Mail-Adresse stimmt so nicht.", phone: "Für einen Anruf brauchen wir eine gültige Telefonnummer.",
    headcount: "Bitte gebt mindestens 1 Person vor Ort an.", input: "Bitte prüft die Zahlen im Rechner.",
    rate: "Zu viele Anfragen. Bitte versucht es später noch einmal.",
    failed: "Das hat nicht geklappt, und es wurde nichts gespeichert. Bitte versucht es noch einmal.",
  } satisfies Record<FieldError, string>,
  memo: {
    title: (year: number) => `Beschlussvorlage: Essenszuschuss ${year}`,
    print: "Drucken oder als PDF speichern",
    proposal: "Vorschlag",
    proposalText: (company: string, subsidy: string, days: number, total: string) =>
      `${company} bezuschusst das Mittagessen im Büro mit ${subsidy} pro Gericht, bis zu ${days}-mal pro Woche. Das kostet voraussichtlich ${total} im Monat einschließlich Steuer.`,
    basis: (headcount: string, share: string, price: string) => `Grundlage: ${headcount} Mitarbeitende vor Ort, ${share} essen mit, ${price} pro Gericht.`,
    options: "Die Varianten im Vergleich", yours: "Euer Vorschlag",
    rows: { subsidy: "Zuschuss pro Gericht", employee: "Team zahlt pro Gericht", tax: "Steuer pro Gericht", month: "Kosten pro Monat", year: "Kosten pro Jahr", person: "Vorteil pro Person im Jahr", raise: "Gleicher Nettoeffekt als Gehalt, pro Jahr" },
    rules: "Damit die Steuerregeln gelten",
    ruleList: [
      "Höchstens ein Zuschuss pro Person und tatsächlichem Arbeitstag, nicht bei Urlaub oder Krankheit.",
      "Der Zuschuss ist nie höher als der Preis der Mahlzeit.",
      "Kein Zuschuss an Tagen, für die eine steuerfreie Verpflegungspauschale gezahlt wird.",
      "Belege oder die Abrechnung des Anbieters kommen zum Lohnkonto.",
      "Der Anspruch auf den Zuschuss ist arbeitsrechtlich vereinbart, zum Beispiel im Arbeitsvertrag oder in einer Betriebsvereinbarung.",
    ],
    steps: "Nächste Schritte",
    stepList: ["Höhe des Zuschusses und Startdatum beschließen.", "Pauschalsteuer mit Lohnbüro oder Steuerberatung abstimmen.", "Falls vorhanden, den Betriebsrat früh einbeziehen.", "Mit einem Team testen und nach vier Wochen die tatsächliche Beteiligung prüfen."],
    calculation: "Rechenweg und Annahmen", sources: "Quellen", missing: "Diese Vorlage gibt es nicht oder nicht mehr.",
  },
  mail: {
    from: "Essenszuschuss-Rechner (unabhängig)",
    subject: (year: number) => `Eure Beschlussvorlage: Essenszuschuss ${year}`,
    body: (m: { name: string; link: string; subsidy: string; month: string; tax: string }) => `Hallo ${m.name},

hier ist die Beschlussvorlage aus dem Essenszuschuss-Rechner. Der Rechner ist ein unabhängiges Projekt. Diese Mail kommt nicht von Bella&Bona.

${m.link}

Zuschuss pro Gericht: ${m.subsidy}
Kosten pro Monat: ${m.month}, davon ${m.tax} Pauschalsteuer

Ihr könnt die Seite drucken, als PDF speichern oder weiterleiten. Eine kurze Antwort auf diese Mail genügt, wenn ihr Fragen habt oder eure Daten gelöscht werden sollen.

Diese Mail kommt einmalig, weil jemand mit dieser Adresse die Vorlage angefordert hat. Die Zahlen sind eine Orientierung und keine Steuerberatung.
`,
  },
  privacyPage: {
    title: "Was mit euren Daten passiert",
    paragraphs: [
      "Dieser Rechner ist ein unabhängiges Projekt und kein offizielles Angebot von Bella&Bona. Eure Daten gehen nicht an Bella&Bona. Anrufe werden nur simuliert, es klingelt kein Telefon. Bitte gebt nur eure eigenen Daten ein.",
      "Gespeichert werden Name, Firma, E-Mail, Rolle, Telefon (nur wenn ihr einem Anruf zustimmt), eure Rechnung, eure Einwilligungen im genauen Wortlaut und über welchen Link ihr gekommen seid. Damit wird die Vorlage erstellt, einmal per E-Mail verschickt und eine Aufgabe im Vertriebssystem dieses Projekts angelegt. Rechtsgrundlage ist eure Anfrage (Art. 6 Abs. 1 Buchst. b DSGVO), für weitere Kontakte nur eure Einwilligung (Buchst. a).",
      "Die Datenbank liegt bei Supabase in Irland, die Website bei Vercel, der Versand läuft über Gmail. Um Missbrauch zu verhindern, speichern wir einen Tag lang einen verschlüsselten Fingerabdruck der IP-Adresse. Es gibt keine Cookies und kein Tracking.",
      "Kennen wir eure Firma noch nicht, rufen wir ihre öffentliche Website ab und lassen sie von einem KI-Dienst (über OpenRouter, USA) auswerten, zum Teil mit Hilfe des Suchdienstes Firecrawl. Dabei übermitteln wir Firmenname und Website, nicht euren Namen, eure E-Mail oder eure Telefonnummer.",
      "Die Seite mit eurer Vorlage kann jeder öffnen, der den Link hat. Sie enthält den Firmennamen und die Zahlen, aber keine Namen oder Kontaktdaten.",
      "Auskunft, Widerruf und Löschung: Antwortet einfach auf die E-Mail, die ihr bekommen habt.",
    ],
    back: "Zurück zum Rechner",
  },
};

const en: typeof de = {
  brandNote: "Independent project, not run by Bella&Bona",
  notice: "Independent project, not an official Bella&Bona website.",
  pictures: "Pictures: AI-generated.",
  formNotice: "Your details go to an independent project, not to Bella&Bona. Calls are only simulated, your phone will not ring.",
  values: (year, city) => `${year} tax values · for teams in and around ${city}`,
  headcount: "Employees on site",
  days: "Subsidised lunches per person and week",
  participation: "Share who take part",
  price: "Price per dish",
  priceNote: (min, max) => `Bella&Bona dishes cost ${min} to ${max}.`,
  subsidy: "Your subsidy per dish",
  taxFree: "No tax",
  maximum: "Maximum",
  oneMeal: (price) => `How one dish at ${price} is split`,
  teamPays: "Team pays",
  companyFree: "Company, tax-free",
  companyTaxed: "Company, flat-taxed",
  perMonth: "per month for the company",
  perYear: "per year",
  ofWhichTax: "of which flat tax per month",
  meals: "meals per month",
  perPerson: "benefit per person per year",
  saving: "a year cheaper than a pay rise with the same net effect",
  handOff: "Want this as a PDF for your boss?",
  handOffNote: "One page with your numbers. The form takes about 30 seconds.",
  handOffButton: "Get the proposal",
  noTax: (value) => `No tax: the team pays at least the official value of ${value} themselves.`,
  someTax: (taxable, tax) => `${taxable} per dish is taxed at a flat rate. That costs you ${tax} per dish.`,
  info: {
    free: (r) => `The part of your subsidy that nobody pays tax on, neither the company nor the team. The subsidy is tax-free as far as the dish costs more than the official value of ${euro("en", r.lunchValue)}.`,
    taxed: (r) => `If the team pays less than the official value of ${euro("en", r.lunchValue)} themselves, the difference is taxable. The company covers that tax at a flat rate: ${percent("en", r.flatTax)}, plus a ${percent("en", r.solidarity)} solidarity surcharge on that tax. The team pays no tax on it.`,
    tax: "The tax the company pays to the tax office for the flat-taxed part. It is already included in the monthly total above.",
    saving: (r, raise, total) => `The pay rise would cost about ${raise} a year, the subsidy costs ${total}. Assumption: of €1 more gross pay, ${euro("en", r.raiseNetShare)} is left after deductions, and the company pays ${percent("en", r.employerSocial)} social contributions on top.`,
  },
  assumptions: "How we calculate",
  assumptionList: (r) => [
    `Official value of a lunch in ${r.year}: ${euro("en", r.lunchValue)}. The subsidy may be ${euro("en", r.topUp)} higher, so ${euro("en", r.lunchValue + r.topUp)} at most.`,
    `Flat tax of ${percent("en", r.flatTax)} plus ${percent("en", r.solidarity)} solidarity surcharge. Flat-rate church tax can add a few cents.`,
    `Assumption: ${r.workWeeks} working weeks a year, without leave, public holidays and sickness.`,
    `Assumption for the pay comparison: of €1 more gross pay, ${euro("en", r.raiseNetShare)} is left after deductions, and the company pays ${percent("en", r.employerSocial)} social contributions on top.`,
    "Not included: the provider's service and delivery fees.",
    "This is guidance, not tax advice.",
  ],
  formTitle: "Take it with you as a proposal",
  formIntro: "One page with your numbers, the tax rules and the next steps. Open it, forward it or save it as a PDF straight away.",
  name: "Name", company: "Company", email: "Work email", role: "Role", phone: "Phone (only for a call)",
  optional: "optional", choose: "Please choose", lunchNow: "Lunch today",
  lunchNowOptions: { nothing: "Nothing offered", canteen: "Own canteen", delivery: "Delivery or catering", vouchers: "Vouchers or subsidy" },
  emailConsent: "Bella&Bona may offer me a tasting by email. I can withdraw this at any time.",
  callConsent: "Bella&Bona may have an AI assistant call me on this number about a tasting. I can withdraw this at any time.",
  privacy: "What happens to your data",
  submit: "Create proposal", sending: "Creating …",
  doneTitle: "Your proposal is ready", open: "Open proposal",
  doneMail: "We are also sending you the link by email.",
  doneCall: "Your request for a call is saved. The AI call is only simulated for now, so your phone will not ring.",
  callNote: "Without this tick we do not save the phone number.",
  errors: {
    name: "Please enter a name without links.", company: "Please enter a company without links.",
    email: "This email address does not look right.", phone: "We need a valid phone number for a call.",
    headcount: "Please enter at least 1 person on site.", input: "Please check the numbers in the calculator.",
    rate: "Too many requests. Please try again later.",
    failed: "That did not work, and nothing was saved. Please try again.",
  },
  memo: {
    title: (year) => `Proposal for sign-off: lunch subsidy ${year}`,
    print: "Print or save as PDF",
    proposal: "Proposal",
    proposalText: (company, subsidy, days, total) =>
      `${company} subsidises office lunch with ${subsidy} per dish, up to ${days} times a week. The expected cost is ${total} a month including tax.`,
    basis: (headcount, share, price) => `Based on ${headcount} employees on site, ${share} taking part, ${price} per dish.`,
    options: "The options compared", yours: "Your proposal",
    rows: { subsidy: "Subsidy per dish", employee: "Team pays per dish", tax: "Tax per dish", month: "Cost per month", year: "Cost per year", person: "Benefit per person per year", raise: "Same net effect as pay, per year" },
    rules: "For the tax rules to apply",
    ruleList: [
      "At most one subsidy per person and actual working day, not during leave or sickness.",
      "The subsidy is never higher than the price of the meal.",
      "No subsidy on days for which a tax-free travel meal allowance is paid.",
      "Receipts or the provider's statement are kept with the payroll records.",
      "The entitlement is agreed under employment law, for example in the contract or a works agreement.",
    ],
    steps: "Next steps",
    stepList: ["Decide on the subsidy and the start date.", "Agree the flat tax with payroll or your tax adviser.", "If you have a works council, involve it early.", "Try it with one team and check the actual take-up after four weeks."],
    calculation: "Calculation and assumptions", sources: "Sources", missing: "This proposal does not exist or no longer exists.",
  },
  mail: {
    from: "Lunch subsidy calculator (independent)",
    subject: (year) => `Your sign-off proposal: lunch subsidy ${year}`,
    body: (m) => `Hello ${m.name},

here is the proposal from the lunch subsidy calculator. The calculator is an independent project. This email does not come from Bella&Bona.

${m.link}

Subsidy per dish: ${m.subsidy}
Cost per month: ${m.month}, of which ${m.tax} flat tax

You can print the page, save it as a PDF or forward it. Just reply to this email if you have questions or want your data deleted.

You are getting this once, because someone requested the proposal with this address. The numbers are guidance, not tax advice.
`,
  },
  privacyPage: {
    title: "What happens to your data",
    paragraphs: [
      "This calculator is an independent project and not an official Bella&Bona offer. Your details do not go to Bella&Bona. Calls are only simulated, and no phone will ring. Please enter only your own details.",
      "We store your name, company, email, role, phone (only if you agree to a call), your calculation, the exact wording of any consent, and which link brought you here. We use this to create the proposal, email it to you once and add a task to this project's sales system. The legal basis is your request (GDPR Art. 6(1)(b)); any further contact needs your consent (Art. 6(1)(a)).",
      "The database is hosted by Supabase in Ireland, the website by Vercel, and email goes through Gmail. To prevent abuse we keep a keyed fingerprint of the IP address for one day. There are no cookies and no tracking.",
      "If we do not know your company yet, we read its public website and have an AI service (through OpenRouter, USA) assess it, partly with the search service Firecrawl. We pass on the company name and website, not your name, email or phone number.",
      "Anyone with the link can open your proposal page. It shows the company name and the numbers, but no names or contact details.",
      "Access, withdrawal and deletion: just reply to the email you received.",
    ],
    back: "Back to the calculator",
  },
};

export const texts = { de, en };
