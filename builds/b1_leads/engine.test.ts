// Needs the scratch database from `npm run db:local`. All companies here are fictional and no network is used.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import postgres from "postgres";
import { leadsCsv } from "./csv";
import { campaignOf, cityConfig, cityLabels, listBatches, addList, listSources, removeList, replaceList } from "./batches";
import { connect, disconnect, seal, unseal } from "./connections";
import { newsYear, checkInbound, endRun, INBOUND, rescore, startCheckAgain, startRun, step } from "./engine";
import { companyKey, findAddress, generalEmail, htmlToPage, linkedinPage, names, numbersIn, quoted } from "./evidence";
import { disallowed, isPrivate, LimitReached, Meter, ProviderError, type Providers } from "./providers";
import { score } from "./scoring";
import { parseCompanies } from "./upload";
import { applyView, parseView } from "./view";

const base = "localhost:5432/bb_scratch";
process.env.DATABASE_URL_B1_LEADS ??= `postgresql://b1_leads:local@${base}`;
const sql = postgres(process.env.DATABASE_URL_B1_LEADS ?? `postgresql://b1_leads:local@${base}`, { max: 3 });
const consoleSql = postgres(process.env.DATABASE_URL_B0_CONSOLE ?? `postgresql://b0_console:local@${base}`, { max: 1 });
// Pages and searches are kept for a week, which would hide what a second test run does.
beforeEach(async () => { await sql`delete from b1_leads.page_cache where url like '%.example/%'`; await sql`delete from b1_leads.search_hit where query like '%Teststadt%'`; });
const formSql = postgres(process.env.DATABASE_URL_B4_INBOUND ?? `postgresql://b4_inbound:local@${base}`, { max: 1 });
after(async () => { await formSql.end(); await sql.end(); await consoleSql.end(); });

test("evidence helpers", () => {
  assert.deepEqual(numbersIn("rund 1.200 Mitarbeiter, 8,500 worldwide, seit 1966"), [1200, 8500, 1966]);
  assert.equal(companyKey("Muster & Söhne GmbH & Co. KG"), companyKey("Muster & Söhne"));
  assert.equal(companyKey("DATEV e.G."), "datev");
  assert.ok(quoted("320 Mitarbeiter", "Wir sind  320\nMitarbeiter."));
  assert.ok(!quoted("20 Mitarbeiter", "Wir sind 320 Mitarbeiter."));
  assert.ok(!names("Alpha GmbH", "Alphabet Inc"));
  assert.deepEqual({ ...findAddress("Muster SE\nAm Weg 12a\nD-90000 Teststadt", ["Teststadt"]), quote: "" }, { street: "Am Weg 12a", postal_code: "90000", city: "Teststadt", quote: "" });
  assert.equal(findAddress("Weg 1, 90000 Teststadtberg", ["Teststadt"]), null);
  const page = htmlToPage('<p>Hallo&nbsp;Welt</p><script>x()</script><a href="/impressum">Impressum</a>', "https://a.example/");
  assert.match(page.text, /Hallo Welt/);
  assert.doesNotMatch(page.text, /x\(\)/);
  assert.equal(page.links[0].url, "https://a.example/impressum");
});

test("the general address comes from the company's own pages, never a person or another firm", () => {
  const page = (url: string, text: string) => ({ url, text, links: [] });
  const imprint = page("https://www.muster-gmbh.info/impressum", "E-Mail:\ninfo (at) muster.de, Datenschutz: datenschutz@muster.de, Umsetzung: info@agentur.de");
  assert.deepEqual(generalEmail("Muster GmbH", "muster-gmbh.info", [page("https://muster-gmbh.info/", "sales@muster.de"), imprint]), { email: "info@muster.de", url: imprint.url });
  assert.equal(generalEmail("Müller AG", "mueller.de", [page("https://mueller.de/", "kontakt.deutschland@mueller.de")])?.email, "kontakt.deutschland@mueller.de");
  assert.equal(generalEmail("Muster GmbH", "muster.de", [page("https://muster.de/team", "e.muster@muster.de bewerbung@muster.de info@example.com")]), null);
});

test("the LinkedIn page comes from the company's own links", () => {
  const page = (...urls: string[]) => ({ url: "https://ziehm.example/", text: "", links: urls.map((url) => ({ url, text: "" })) });
  const li = "https://www.linkedin.com/";
  assert.equal(linkedinPage("Ziehm Imaging GmbH", [page(`${li}company/ziehm-americas/`, `${li}company/ziehm-americas/`, "https://de.linkedin.com/company/ziehm-imaging?trk=x")])?.url, `${li}company/ziehm-imaging`);
  assert.equal(linkedinPage("Alpha", [page(`${li}company/one`, `${li}showcase/two`, `${li}showcase/two/`)])?.url, `${li}showcase/two`);
  assert.equal(linkedinPage("Alpha", [page(`${li}in/a-person`, `${li}shareArticle?url=x`, "https://evil.example/linkedin.com/company/x")]), null);
});

test("robots.txt rules", () => {
  const rules = disallowed("User-agent: Bad\nDisallow: /\n\nUser-agent: *\nDisallow: /intern\nDisallow: /*.pdf$\nDisallow:");
  const blocked = (path: string) => rules.some((r) => r.test(path));
  assert.ok(blocked("/intern/x") && blocked("/a/b.pdf"));
  assert.ok(!blocked("/") && !blocked("/karriere"));
});

const icp = { headcount_min: 50, headcount_max: null, industries: ["tech"] };
const weights = { size_fit: 25, industry_fit: 15, canteen_fit: 20, signals: 30, decision_maker: 10 };
test("a canteen, a stale signal and an estimate each cost points", () => {
  const signal = { type: "office_move", label: "Move", points: 10, ageDays: 5, undated: false };
  const good = { industry: "tech", headcount: { value: 300, isEstimate: false }, hasCanteen: false, lunchSolution: null, signals: [signal], contact: { role: "HR", persona: "hr" } };
  assert.equal(score(good, weights, icp).total, 25 + 15 + 20 + 10 + 10);
  assert.equal(score({ ...good, hasCanteen: true }, weights, icp).total, 60);
  assert.equal(score({ ...good, signals: [{ ...signal, ageDays: 200 }, { ...signal, ageDays: 9999 }] }, weights, icp).total, 75);
  assert.equal(score({ ...good, headcount: { value: 300, isEstimate: true } }, weights, icp).total, 75);
  assert.equal(score({ ...good, contact: { role: "Ansprechpartner", persona: "hr" } }, weights, icp).total, 75);
});

test("the list sorts and filters, with unknown numbers last", () => {
  const row = (rank: number, company_name: string, onsite: number | null, canteen: boolean | null) =>
    ({ rank, score: 100 - rank, company_name, facts: { headcount_onsite: { value: onsite }, has_canteen: { value: canteen } } });
  const rows = [row(1, "Zeta", 60, null), row(2, "alpha", null, true), row(3, "Österreich", 1200, false), row(4, "Paul", 999, null)];
  const show = (query: Record<string, string>) => applyView([...rows], parseView(query)).map((r) => r.rank).join("");
  assert.equal(show({}), "1234");
  assert.equal(show({ sort: "score", dir: "asc" }), "4321");
  assert.equal(show({ sort: "company" }), "2341");
  assert.equal(show({ sort: "company", dir: "desc" }), "1432");
  assert.equal(show({ sort: "onsite" }), "3412");
  assert.equal(show({ sort: "onsite", dir: "asc" }), "1432");
  assert.equal(show({ sort: "canteen" }), "3142");
  assert.equal(show({ sort: "canteen", dir: "desc" }), "2143");
  assert.equal(show({ canteen: "unknown", size: "250-999" }), "4");
  assert.equal(show({ size: "unknown" }), "2");
  assert.equal(show({ sort: "drop table", dir: "x", size: "7", canteen: "?" }), "1234");
});

// Two fictional companies; the "model" makes some claims the pages do not support.
function fakes(city: string): Providers {
  const site: Record<string, string> = {
    "https://alpha.example/": "Alpha Test GmbH. Wir sind 320 Mitarbeiter in Teststadt. Essenszuschuss für alle. ",
    "https://alpha.example/impressum": `Alpha Test GmbH, Weg 1, 90000 ${city}. Personalleitung: Erika Muster. `,
    "https://alpha.example/karriere": "Alpha Test GmbH sucht: Office Manager (m/w/d). Ansprechpartner HR: Erika Muster. ",
    "https://www.kununu.com/de/alpha": "Alpha Test GmbH hat eine eigene Kantine. ",
    "https://beta.example/": `Beta Test GmbH, Weg 2, 90001 ${city}. Wir sind 12 Mitarbeiter. `,
  };
  const news = { url: "https://news.example/alpha", title: "Alpha Test GmbH zieht um", snippet: "Alpha Test GmbH bezieht im Januar 2026 ein neues Büro." };
  return {
    pages: { read: async (url) => (assert.ok(!url.includes("kununu"), "a blocked site is never read"), site[url] ? { url, text: site[url].repeat(2), links: url === "https://alpha.example/" ? [{ url: "https://alpha.example/impressum", text: "Impressum" }, { url: "https://alpha.example/karriere", text: "Karriere" }] : [] } : null) },
    search: { search: async (q) => ({ costUsd: 0, model: "fake", value: /umzug/i.test(q) && q.startsWith("Alpha") ? [news]
      : ["alpha", "beta"].filter((n) => !/^(alpha|beta) test/i.test(q) || q.toLowerCase().startsWith(n)).map((n) => ({ url: `https://${n}.example/`, title: `${n} Test GmbH`, snippet: "" })).concat({ url: "https://www.kununu.com/de/alpha", title: "Alpha Test GmbH", snippet: "eigene Kantine" }) }) },
    text: { complete: async (messages, schema) => {
      const keys = Object.keys((schema as any).properties), content = messages[1].content, alpha = messages[0].content.includes('"Alpha');
      const answer = messages[0].content.startsWith("Sort") ? { companies: [] } : keys[0] === "companies" ? { companies: [{ name: "Alpha Test GmbH", source: 0 }, { name: "Beta Test GmbH", source: 1 }, { name: "Erfunden AG", source: 0 }] }
        : keys[0] === "verdicts" ? { verdicts: [0, 1, 2].map((number) => ({ number, reason: "", proven: true })) }
        : keys[0] === "openings" ? { openings: [{ title: "Office Manager (m/w/d)", source: 0 }, { title: "Facility Manager", source: 0 }] }
        : keys[0] === "source" ? { source: 0 }
        : keys[0] === "signals" ? { site_headcount: null, signals: [
            { type: "office_move", title: "Moves to a new office", date: "2026-01-01", source: (content.match(/<source /g) ?? []).length - 1, quote: "bezieht im Januar 2026 ein neues Büro" },
            { type: "funding", title: "Invented", date: null, source: 0, quote: "erhält 5 Millionen Euro" }] }
        : { several_sites: false, kind: "company", industry: "tech", lunch_solution: alpha ? { description: "Meal subsidy", source: 0, quote: "Essenszuschuss für alle" } : null, benefits: null,
            address: { street: "Weg", postal_code: alpha ? "90000" : "90001", city, source: alpha ? 1 : 0, quote: `${alpha ? "90000" : "90001"} ${city}` },
            headcounts: alpha ? [{ number: 320, scope: "site", source: 0, quote: "320 Mitarbeiter in Teststadt" }, { number: 9000, scope: "site", source: 0, quote: "320 Mitarbeiter" }] : [{ number: 12, scope: "total", source: 0, quote: "12 Mitarbeiter" }],
            canteen: { has_canteen: true, source: 0, quote: "eigene Kantine" },
            people: alpha ? [{ name: "Max Erfunden", role: "Office Manager", persona: "office_manager", source: 0, quote: "Max Erfunden" }, { name: "Erika Muster", role: "Personalleitung", persona: "hr", source: 1, quote: "Personalleitung: Erika Muster" }] : [] };
      return { value: JSON.stringify(answer), costUsd: 0.001, model: "fake" };
    } },
  };
}

test("a new city runs from its campaign row alone, and unsupported claims are dropped", async () => {
  const city = "Teststadt", key = `t-${Date.now()}`;
  await consoleSql`insert into core.campaign (key, city, config) values (${key}, ${city}, '{"radius_km":10}')`;
  const go = async () => {
    const run = await startRun(sql, key);
    assert.equal(await startRun(sql, key), run, "an open run is continued, not doubled");
    for (let i = 0; i < 100; i++) if ((await step(sql, run, () => fakes(city))).done) return run;
    assert.fail("run did not finish");
  };

  const broken = await startRun(sql, key);
  await assert.rejects(step(sql, broken, () => ({ ...fakes(city), search: { search: async () => { throw new ProviderError("down"); } } })));
  const run = await go();
  assert.equal(run, broken, "a run goes on after a service was down");

  const leads = await sql`select * from core.v_lead where campaign_key = ${key}`;
  assert.deepEqual(leads.map((l) => l.company_name), ["Alpha Test GmbH"]);
  const [lead] = leads;
  assert.equal(lead.facts.headcount_onsite.value, 320);
  assert.equal(lead.facts.has_canteen.value, null, "a canteen without proof stays unknown");
  assert.deepEqual(lead.signals.map((s: any) => s.type).sort(), ["hiring_office_hr", "office_move"]);
  assert.equal(lead.signals.find((s: any) => s.type === "hiring_office_hr").source_url, "https://alpha.example/karriere");
  const contacts = await sql`select full_name from core.contact where company_id = ${lead.company_id}`;
  assert.deepEqual(contacts.map((c) => c.full_name), ["Erika Muster"]);
  const turnedDown = await sql`select name, reason from b1_leads.candidate c join core.campaign k on k.id = c.campaign_id where k.key = ${key} and status = 'rejected'`;
  assert.match(turnedDown.find((c) => c.name.startsWith("Beta"))!.reason, /Too small/);
  assert.ok(!turnedDown.some((c) => c.name.startsWith("Erfunden")));
  const [{ cost_usd, stats }] = await sql`select cost_usd::float, stats from core.run where id = ${run}`;
  assert.ok(cost_usd > 0 && stats.searches > 0 && stats.leads === 1);

  // A new batch does not check known companies again: no company search, no page, no model call about them.
  const second = await go();
  const [{ stats: later }] = await sql`select stats from core.run where id = ${second}`;
  assert.equal(later.known, 2);
  const batches = await listBatches(sql, (await sql`select id from core.campaign where key = ${key}`)[0].id);
  assert.deepEqual(batches.map((b) => [b.number, b.found, b.kept, b.rejected]), [[2, 0, 0, 0], [1, 2, 1, 1]]);
  assert.equal(lead.origin?.batch ?? (await sql`select origin from core.lead where id = ${lead.lead_id}`)[0].origin.batch, 1);

  const again = async () => {
    const run = await startCheckAgain(sql, key);
    for (let i = 0; i < 20; i++) if ((await step(sql, run, () => fakes(city))).done) return;
    assert.fail("check did not finish");
  };
  await again(); // no duplicates, no second event while the score is the same
  assert.equal((await sql`select count(*)::int as n from core.v_lead where campaign_key = ${key}`)[0].n, 1);
  assert.equal((await sql`select count(*)::int as n from core.event where lead_id = ${lead.lead_id} and type = 'lead.scored'`)[0].n, 1);

  await consoleSql`insert into core.setting (campaign_id, key, value) select id, 'scoring', '{"industry_fit":0}' from core.campaign where key = ${key}`;
  assert.equal(await rescore(sql, key), 1);
  const [rescored] = await sql`select score::float from core.v_lead where campaign_key = ${key}`;
  assert.equal(rescored.score, Number(lead.score) - 15);
  assert.match(await leadsCsv(sql, key), /Alpha Test GmbH/);

  // Same town name, wrong postcode: a lead saved earlier leaves the list.
  await consoleSql`update core.campaign set config = config || '{"postcode_prefixes":["12"]}' where key = ${key}`;
  await again();
  assert.equal((await sql`select score from core.v_lead where campaign_key = ${key}`)[0].score, null);
  assert.equal(await leadsCsv(sql, key), "");
});

test("credits: a batch never goes over its limit and leaves the rest waiting", async () => {
  const key = `credits-${Date.now()}`, city = "Teststadt";
  await consoleSql`insert into core.campaign (key, city) values (${key}, ${city})`;
  let spent = 0;
  const priced = (meter: Meter): Providers => {
    const f = fakes(city);
    const pay = <T>(n: number, call: () => Promise<T>) => meter.use(n, async () => { spent += n; return { value: await call(), credits: n }; });
    return { ...f, search: { search: (q, l) => pay(2, () => f.search.search(q, l)) }, pages: { read: (u) => pay(1, () => f.pages.read(u)) } };
  };
  const run = await startRun(sql, key, { companies: 5, credits: 24, keywords: "software, insurance", terms: [] });
  let last = "";
  for (let i = 0; i < 50; i++) { const p = await step(sql, run, (_s, _c, meter) => priced(meter)); last = p.message; if (p.done) break; }
  const [{ status, stats, cursor }] = await sql`select status, stats, cursor from core.run where id = ${run}`;
  assert.equal(status, "done", last);
  assert.ok(spent > 0 && spent <= 24, `spent ${spent}`);
  assert.equal(stats.credits, spent, "what the batch reports is what was spent");
  const booked = await sql`select kind, credits::float, found from b1_leads.cost_entry where run_id = ${run}`;
  assert.equal(booked.reduce((sum, e) => sum + e.credits, 0), spent, "every credit belongs to a search or a company");
  assert.ok(booked.some((e) => e.kind === "company" && e.credits > 0) && booked.some((e) => e.kind === "search" && e.found > 0));
  assert.deepEqual(cursor.tasks.map((t: any) => t.query)[0], "Teststadt Unternehmen software Mitarbeiter");
  const [{ n }] = await sql`select count(*)::int as n from b1_leads.candidate c join core.campaign k on k.id = c.campaign_id where k.key = ${key} and status = 'working'`;
  assert.equal(n, 0);
});

test("searches for news run first, and the next batch takes the ones not used yet", async () => {
  assert.deepEqual([newsYear("2027-01-01"), newsYear("2027-03-31"), newsYear("2027-04-01")], ["2026", "2026", "2027"]);
  const key = `order-${Date.now()}`, city = "Teststadt";
  await consoleSql`insert into core.campaign (key, city) values (${key}, ${city})`;
  const start = async () => {
    const id = await startRun(sql, key, { companies: 1, credits: 100, keywords: "software" });
    return { id, tasks: (await sql`select cursor from core.run where id = ${id}`)[0].cursor.tasks as { query: string; own?: boolean; first?: boolean }[] };
  };
  const one = await start();
  const groups = one.tasks.filter((t: any) => t.kind === "web").map((t) => (t.own ? 0 : t.first ? 1 : 2));
  assert.deepEqual(groups, [...groups].sort());
  assert.ok(groups.filter((g) => g === 1).length >= 8 && one.tasks[0].query.includes("software"));
  // Pretend that the keyword and the first two news searches were sent.
  await sql`update core.run set status = 'done', cursor = jsonb_set(cursor, '{next}', '3') where id = ${one.id}`;
  const two = await start();
  assert.equal(two.tasks[1].query, one.tasks[3].query);
  const news = two.tasks.filter((t) => t.first).map((t) => t.query);
  assert.deepEqual(news.slice(-2), one.tasks.slice(1, 3).map((t) => t.query));
  await endRun(sql, key);

  // Enough companies wait already, so only the news searches run, and they stop once there are enough new names.
  const [{ id: campaign }] = await sql`select id from core.campaign where key = ${key}`;
  for (const n of [1, 2, 3, 4]) await sql`insert into b1_leads.candidate (campaign_id, key, name, found_at, priority) values (${campaign}, ${`waiting ${n}`}, ${`Waiting ${n}`}, 'test', 1)`;
  const three = await start();
  for (let i = 0; i < 40; i++) if ((await step(sql, three.id, () => fakes(city))).phase !== "find") break;
  const [{ cursor }] = await sql`select cursor from core.run where id = ${three.id}`;
  assert.ok(cursor.tasks.length > 1 && cursor.tasks.every((t: any) => t.own || t.first), JSON.stringify(cursor.tasks));
  await endRun(sql, key);
});

test("a file and a database add only new companies, matched by website first", async () => {
  const key = `sources-${Date.now()}`, city = "Teststadt";
  await consoleSql`insert into core.campaign (key, city) values (${key}, ${city})`;
  const label = `Tool ${Date.now()}`;
  await assert.rejects(addList(sql, label, { name: "empty.csv", rows: [] }), /names no companies/);
  const source = await addList(sql, label, { name: "first.csv", rows: [{ name: "Old AG", domain: null }] });
  await assert.rejects(addList(sql, label, { name: "x.csv", rows: [{ name: "X AG", domain: null }] }), /already on the list/);
  await assert.rejects(removeList(sql, "firecrawl"), /Unknown source/);
  await replaceList(sql, source, { name: "tool.csv", rows: parseCompanies("Firma;Webseite\n\"Alpha; Test GmbH\";https://www.alpha.example/de\nAlpha Holding;alpha.example\nBeta Test GmbH;\n") });
  await startRun(sql, key, { source, companies: 1, credits: 50 });
  const names = async () => (await sql`select name, domain, status from b1_leads.candidate c join core.campaign k on k.id = c.campaign_id where k.key = ${key} order by name`).map((c) => [c.name, c.domain, c.status]);
  assert.deepEqual(await names(), [["Alpha; Test GmbH", "alpha.example", "new"], ["Beta Test GmbH", null, "new"]]);
  await endRun(sql, key);

  const listed = async () => (await listSources(sql)).find((s) => s.key === source);
  assert.deepEqual([(await listed())?.file_name, (await listed())?.companies, (await listed())?.ready], ["tool.csv", 3, true]);
  await removeList(sql, source);
  assert.equal(await listed(), undefined);
  await assert.rejects(startRun(sql, key, { source }), /Unknown source/);
  assert.equal((await names()).length, 2);
  const [{ id }] = await sql`select id from core.campaign where key = ${key}`;
  assert.equal((await listBatches(sql, id))[0].label, label);
  assert.equal((await sql`select companies from b1_leads.source where key = ${source}`)[0].companies, null);
  assert.equal(await addList(sql, label, { name: "again.csv", rows: [{ name: "New AG", domain: null }] }), source);
  const unused = await addList(sql, `${label} b`, { name: "b.csv", rows: [{ name: "B AG", domain: null }] });
  await removeList(sql, unused);
  assert.equal((await sql`select 1 from b1_leads.source where key = ${unused}`).length, 0);

  await disconnect(sql, "dealfront");
  await assert.rejects(startRun(sql, key, { source: "dealfront" }), /not connected/);
  const seen: any[] = [];
  const database = () => ({
    check: async () => ({ api_key: "secret-1234", account_id: "7" }),
    companies: async (q: any) => { seen.push(q); return q.cursor ? { companies: [{ name: "Delta AG", domain: "delta.example", employees: "501-1.000" }] } : { next: "p2", companies: [{ name: "Alpha renamed", domain: "alpha.example", employees: "101-500" }, { name: "Tiny GmbH", domain: null, employees: "1-10" }] }; },
  });
  await connect(sql, "dealfront", { api_key: "secret-1234" }, database);
  const [{ secret, hint }] = await sql`select secret, hint from b1_leads.connection where source = 'dealfront'`;
  assert.equal(hint, "1234");
  assert.ok(!Buffer.from(secret, "base64").toString("latin1").includes("secret"));
  const run = await startRun(sql, key, { source: "dealfront", companies: 1, credits: 50, keywords: "it" });
  await step(sql, run, () => ({ ...fakes(city), companies: database }));
  assert.deepEqual((await names()).map((n) => n[0]), ["Alpha; Test GmbH", "Beta Test GmbH", "Delta AG"]);
  assert.deepEqual([seen.length, seen[0].keywords, seen[0].known], [2, ["it"], ["alpha.example"]]);
  await endRun(sql, key);
  await disconnect(sql, "dealfront");
});

test("a company from the form is looked up once, within its credits, and what was found stays even if it does not fit", async () => {
  const key = `inbound-${Date.now()}`, city = "Teststadt";
  await consoleSql`insert into core.campaign (key, city) values (${key}, ${city})`;
  const [{ id: campaign }] = await sql`select id from core.campaign where key = ${key}`;
  const submit = async (name: string, domain: string | null, headcount: number, test = false) => {
    const [{ company }] = await formSql`select core.ensure_company(${name}, ${domain}) as company`;
    await formSql`insert into core.fact (company_id, key, value, confidence, note) values (${company}, 'headcount_onsite', ${headcount}, 0.8, 'Stated in the lead magnet form')`;
    const [{ lead }] = await formSql`select core.ensure_lead(${campaign}, ${company}) as lead`;
    await formSql`insert into core.event (type, campaign_id, lead_id, data, is_simulated) values ('inbound.submitted', ${campaign}, ${lead}, ${formSql.json({ submission_id: crypto.randomUUID(), contact_id: crypto.randomUUID(), call_consent: false })}, ${test})`;
    return { lead, company };
  };
  const calls = { search: 0, page: 0 };
  let limit = 0;
  const pick = (_s: any, _c: string, meter: Meter): Providers => {
    limit = Math.max(limit, meter.remaining);
    const f = fakes(city);
    return { ...f, search: { search: (q, l) => { calls.search++; return meter.use(2, async () => ({ value: await f.search.search(q, l), credits: 2 })); } },
      pages: { read: async (u) => { calls.page++; if (u.includes("karriere")) throw new LimitReached(); return f.pages.read(u); } } };
  };
  await checkInbound(sql, pick); // whatever earlier tests left behind
  // Domains are unique in the whole database and other tests use the same fictional sites.
  await sql`update core.company set domain = null where domain in ('alpha.example', 'beta.example')`;
  calls.search = calls.page = 0;

  const tested = await submit("Gamma Test GmbH", "gamma.example", 80, true);
  const alpha = await submit("Alpha Test GmbH", "alpha.example", 140);
  const beta = await submit("Beta Test GmbH", null, 30);
  while (await checkInbound(sql, pick));
  assert.ok(limit <= INBOUND.credits);
  assert.equal(calls.search, 1, "only the company without a website is searched, once");
  const view = async (id: string) => (await sql`select * from core.v_lead where lead_id = ${id}`)[0];
  const a = await view(alpha.lead), b = await view(beta.lead);
  assert.equal(a.website, "https://alpha.example");
  assert.equal(a.facts.headcount_onsite.value, 140, "the person's own number stays");
  assert.ok(Number(a.score) > 0);
  assert.equal(b.domain, "beta.example");
  assert.equal(b.score, null);
  assert.equal((await view(tested.lead)).website, null);
  const runs = await sql`select cursor->>'lead_id' as lead, stats->>'result' as result from core.run where campaign_id = ${campaign} and kind = 'check_inbound' order by started_at`;
  assert.deepEqual(runs.map((r) => [r.lead, r.result]), [[alpha.lead, "qualified"], [beta.lead, "Too small: about 30 people on site"]]);
  assert.equal((await sql`select count(*)::int as n from core.lead where campaign_id = ${campaign}`)[0].n, 3, "no second row for a company");

  const before = calls.page;
  await submit("Alpha Test GmbH", "alpha.example", 150);
  assert.equal(await checkInbound(sql, pick), 0, "a company on the list is not looked up again");
  assert.equal(calls.page, before);
});

test("no page is read inside a private network", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.0.1", "::1", "fd00::1", "::ffff:127.0.0.1"]) assert.ok(isPrivate(ip), ip);
  for (const ip of ["93.184.216.34", "2606:4700::1111"]) assert.ok(!isPrivate(ip), ip);
});

test("stored keys open only for their own source", () => {
  const sealed = seal({ api_key: "abc" }, "dealfront");
  assert.deepEqual(unseal(sealed, "dealfront"), { api_key: "abc" });
  assert.throws(() => unseal(sealed, "cognism"));
});

test("exported lists: titles, separators and quotes", () => {
  assert.deepEqual(parseCompanies('\ufeffRank,Company Name,Website\r\n1,"Muster, Söhne ""M""",http://www.muster.example/x\r\n2,,\r\n'), [{ name: 'Muster, Söhne "M"', domain: "muster.example" }]);
  assert.deepEqual(parseCompanies("a\tb\n1\t2"), []);
});

test("any German city can be chosen, and Nuremberg is not added twice", async () => {
  assert.ok(cityLabels.length > 2000 && cityLabels.includes("Nürnberg") && new Set(cityLabels).size === cityLabels.length);
  const nuremberg = cityConfig("Nürnberg")!;
  assert.ok(["Fürth", "Erlangen", "Schwabach"].every((t) => nuremberg.config.nearby_towns.includes(t)) && nuremberg.config.postcode_prefixes.includes("90"));
  assert.equal(cityConfig("Atlantis"), null);
  await assert.rejects(campaignOf(sql, "Atlantis"), /from the list/);
  const key = await campaignOf(sql, "Würzburg");
  assert.equal(await campaignOf(sql, "Würzburg"), key);
  assert.equal(key, "wuerzburg");
});
